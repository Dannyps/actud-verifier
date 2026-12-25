import { toHex, toVisibleText } from "../src/debug/serialFormat";

describe("serial traffic formatting", () => {
    test("formats bytes as padded uppercase hex", () => {
        expect(toHex(new Uint8Array([0, 10, 65, 255]))).toBe("00 0A 41 FF");
        expect(toHex(new Uint8Array([]))).toBe("");
    });

    test("makes control characters visible", () => {
        expect(toVisibleText("A:1*B\x00\t\r\n\x7F")).toBe("A:1*B<NUL><TAB><CR><LF><DEL>");
    });
});
