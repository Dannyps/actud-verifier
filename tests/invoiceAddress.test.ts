import { invoiceAddress, parseInvoiceAddress } from "../src/navigation/invoiceAddress";

describe("invoice addresses", () => {
    test("name the seller and the number", () => {
        expect(invoiceAddress({ sellerVatNumber: "500000000", number: "FAC 1/19" }))
            .toBe("#invoice/500000000/FAC%201%2F19");
    });

    test.each([["FAC 1/19"], ["FT A#1?x&y%z"], ["Fatura nº 2"]])("are read back, for %s", number => {
        const invoice = { sellerVatNumber: "500000000", number };

        expect(parseInvoiceAddress(invoiceAddress(invoice))).toEqual(invoice);
    });

    test.each([[""], ["#history"], ["#invoice/500000000"], ["#invoice/500000000/"], ["#invoice/500000000/%"]])
        ("are not found in %s", address => {
            expect(parseInvoiceAddress(address)).toBeNull();
        });
});
