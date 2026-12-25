/** What the scanner sends in answer to the battery level setup code. */
const batteryReport = /Battery Volume\s*=\s*(\d{1,3})\s*%/;

export class LineBreakTransformer {
  chunks: string | undefined = "";

  /** @param onBattery receives the percentage of each battery report, which is left out of the lines. */
  constructor(private onBattery?: (percent: number) => void) { }

  transform(chunk: string, controller: TransformStreamDefaultController) {
    // Append new chunks to existing chunks.
    this.chunks += chunk;
    // Reports are taken out as soon as they are complete, with or without a line break after them.
    let report: RegExpExecArray | null;
    while ((report = batteryReport.exec(this.chunks!))) {
      this.chunks = this.chunks!.slice(0, report.index) + this.chunks!.slice(report.index + report[0].length);
      this.onBattery?.(Number(report[1]));
    }
    // For each line breaks in chunks, send the parsed lines out.
    const lines = this.chunks!.split("\r");
    this.chunks = lines.pop();
    lines.forEach((line) => controller.enqueue(line));
  }

  flush(controller: TransformStreamDefaultController) {
    // When the stream is closed, flush any remaining chunks out.
    controller.enqueue(this.chunks);
  }
}
