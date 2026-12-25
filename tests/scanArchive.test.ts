import { ArchiveStatus, ScanArchive, ScanRecord } from "../src/archive/ScanArchive";

const record = (raw: string): ScanRecord => ({ source: "scanner", raw, valid: false });

function setup(responses: (number | Error)[]) {
    const items: Record<string, string> = {};
    const storage = {
        getItem: (key: string) => items[key] ?? null,
        setItem: (key: string, value: string) => { items[key] = value; }
    };
    const sent: string[] = [];
    const statuses: ArchiveStatus[] = [];
    const send = async (_url: string, init: RequestInit) => {
        const next = responses.shift() ?? 200;
        if (next instanceof Error) {
            throw next;
        }
        if (next === 200) {
            sent.push(JSON.parse(init.body as string).raw);
        }
        return new Response(JSON.stringify({ saved: next === 200 }), { status: next });
    };
    const create = () => new ScanArchive("api", storage, send, status => statuses.push(status));
    return { create, sent, statuses };
}

describe("archiving scans", () => {
    test("removes a scan from the queue once the server confirms it", async () => {
        const { create, sent, statuses } = setup([]);
        const archive = create();

        await archive.add(record("one"));

        expect(sent).toEqual(["one"]);
        expect(archive.pending).toBe(0);
        expect(statuses[statuses.length - 1]).toEqual({ state: "saved" });
    });

    test("keeps scans through failures and a reload, then sends them in order", async () => {
        const { create, sent } = setup([new Error("offline"), 500]);
        await create().add(record("one"));
        await create().add(record("two"));
        expect(sent).toEqual([]);

        const reloaded = create();
        expect(reloaded.pending).toBe(2);
        await reloaded.flush();

        expect(sent).toEqual(["one", "two"]);
        expect(reloaded.pending).toBe(0);
    });

    test("asks for a new login when the session has expired", async () => {
        const { create, statuses } = setup([401]);
        const archive = create();

        await archive.add(record("one"));

        expect(archive.pending).toBe(1);
        expect(statuses[statuses.length - 1]).toMatchObject({ state: "login", pending: 1 });
    });

    test("sets a refused scan aside instead of blocking the queue", async () => {
        const { create, sent, statuses } = setup([400]);
        const archive = create();

        await Promise.all([archive.add(record("bad")), archive.add(record("good"))]);

        expect(sent).toEqual(["good"]);
        expect(archive.pending).toBe(0);
        expect(statuses[statuses.length - 1]).toMatchObject({ state: "rejected" });
    });

    test("reports an invoice which the server has seen before", async () => {
        const earlier = { firstScannedAt: "2026-11-27T11:00:00Z" };
        const invoice = { sellerVatNumber: "500000000", number: "FT 1/1" };
        const duplicates: unknown[] = [];
        const archive = new ScanArchive("api", { getItem: () => null, setItem: () => { throw new Error("full"); } },
            async () => new Response(JSON.stringify({ saved: true, earlier })),
            () => { }, (...found) => duplicates.push(found));

        await archive.add({ ...record("one"), invoice });

        expect(duplicates).toEqual([[invoice, earlier]]);
        expect(archive.pending).toBe(0);
    });

    test("sends scans added while another is being sent", async () => {
        const { create, sent } = setup([]);
        const archive = create();

        await Promise.all([archive.add(record("one")), archive.add(record("two"))]);

        expect(sent).toEqual(["one", "two"]);
    });
});
