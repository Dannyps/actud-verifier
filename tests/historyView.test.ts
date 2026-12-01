import { historyUrl } from "../src/history/HistoryView";

describe("history requests", () => {
    test("leaves out empty filters", () => {
        expect(historyUrl("api/history.php", { year: "", field: "", search: "  ", scanned: "" }, 0)).toBe("api/history.php");
    });

    test("encodes every filter", () => {
        expect(historyUrl("api/history.php", { year: "2026", field: "invoice_no", search: " FS 1/2&x ", scanned: "no" }, 100))
            .toBe("api/history.php?year=2026&field=invoice_no&q=FS%201%2F2%26x&scanned=no&offset=100");
    });
});
