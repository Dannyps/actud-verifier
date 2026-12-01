import { wrapIndex } from "../src/qr/QrDialog";

describe("cycling through QR codes", () => {
    test("wraps around at both ends", () => {
        expect(wrapIndex(-1, 3)).toBe(2);
        expect(wrapIndex(3, 3)).toBe(0);
        expect(wrapIndex(1, 3)).toBe(1);
    });
});
