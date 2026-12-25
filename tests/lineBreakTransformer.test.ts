import { LineBreakTransformer } from "../src/ACTUD/LineBreakTransformer";

function read(chunks: string[]) {
    const levels: number[] = [];
    const lines: string[] = [];
    const transformer = new LineBreakTransformer(percent => levels.push(percent));
    const controller = { enqueue: (line: string) => lines.push(line) } as unknown as TransformStreamDefaultController;
    chunks.forEach(chunk => transformer.transform(chunk, controller));
    return { lines, levels };
}

describe("battery reports", () => {
    test("are read without a line break, even when split", () => {
        expect(read(["Battery Vol", "ume = 30%"])).toEqual({ lines: [], levels: [30] });
    });

    test("are left out of the surrounding line", () => {
        expect(read(["A:1*G:FS 2Battery Volume = 100%\r"])).toEqual({ lines: ["A:1*G:FS 2"], levels: [100] });
    });

    test("leave a blank line behind when terminated", () => {
        expect(read(["Battery Volume = 5%\r", "A:1\r"])).toEqual({ lines: ["", "A:1"], levels: [5] });
    });
});
