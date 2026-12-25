import { processScan } from "../src/scan/processScan";

const code = (buyer: string) => `A:999999990*B:${buyer}*C:PT*D:FT*E:N*F:20201123*G:FAC 1/19*H:0*I1:PT*I7:17.90*I8:4.12*N:4.12*O:22.02*Q:LJT/*R:2648`;

describe("processing a scanned code", () => {
    test("fills in a missing buyer VAT number and reports the change", () => {
        const result = processScan(code("") + "\n");

        expect(result.correctedCode).toContain("*B:999999990*");
        expect(result.corrections).toEqual([{ label: "NIF do Adquirente", before: "(empty)", after: "999999990" }]);
    });

    test("reports no changes for a complete code", () => {
        expect(processScan(code("100000061")).corrections).toEqual([]);
    });

    test("summarises the invoice", () => {
        const { invoice } = processScan(code("100000061"));

        expect(invoice.date).toBe("2020-11-23");
        expect(invoice.total).toBe("€22.02");
        expect(invoice.vatLines).toEqual([{ rate: "Normal (23%)", base: "€17.90", vat: "€4.12" }]);
    });

    test.each([["I4"], ["I6"]])("does not add 23%% VAT when there is VAT in %s", key => {
        const result = processScan(code("100000061").replace("I7:17.90*I8:4.12", `${key}:4.12`));

        expect(result.correctedCode).not.toContain("*I8:");
        expect(result.corrections).toEqual([]);
    });

    test("adds the total tax as 23% VAT when no rate has any", () => {
        const result = processScan(code("100000061").replace("*I8:4.12", ""));

        expect(result.correctedCode).toContain("*I8:4.12*");
    });

    test("keeps a tax region of 0", () => {
        const result = processScan(code("100000061").replace("I1:PT", "I1:0"));

        expect(result.correctedCode).toContain("*I1:0*");
    });

    test("replaces a foreign tax region when all VAT is at mainland rates", () => {
        const result = processScan(code("100000061").replace("I1:PT*I7:17.90*I8:4.12", "I1:GN*I5:25.40*I6:3.30*I7:3.58*I8:0.82"));

        expect(result.correctedCode).toContain("*I1:PT*");
        expect(result.corrections).toEqual([{ label: "Espaço Fiscal", before: "Guinea", after: "Portugal" }]);
    });

    test.each([["I1:FR*I7:100.00*I8:20.00"], ["I1:ES*I2:10.00"]])("keeps the foreign tax region of %s", fields => {
        const result = processScan(code("100000061").replace("I1:PT*I7:17.90*I8:4.12", fields));

        expect(result.correctedCode).toContain(`*${fields.split("*")[0]}*`);
    });

    test.each([["PT-AC"], ["PT-MA"]])("accepts the tax region %s", region => {
        const result = processScan(code("100000061").replace("I1:PT", `I1:${region}`));

        expect(result.correctedCode).toContain(`*I1:${region}*`);
    });

    test("keeps the fields of other tax regions, without adding their VAT again", () => {
        const regions = "I1:PT*I2:1.00*J1:PT-AC*J7:10.00*J8:1.60*K1:PT-MA*K2:5.00";
        const result = processScan(code("100000061").replace("I1:PT*I7:17.90*I8:4.12", regions));

        expect(result.correctedCode).toContain(`*${regions}*N:`);
    });

    test("throws on a code which is not an ACTUD", () => {
        expect(() => processScan("hello")).toThrow();
    });
});
