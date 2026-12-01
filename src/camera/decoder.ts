// Loaded only when the camera is first used, as the decoder is large.
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import wasmUrl from "zxing-wasm/reader/zxing_reader.wasm";

// The library would otherwise fetch this from a public CDN.
prepareZXingModule({
  overrides: {
    locateFile: (path: string, prefix: string) => path.slice(-5) === '.wasm' ? wasmUrl : prefix + path
  }
});

/** The text of every QR code in the image. */
export async function readQrCodes(image: ImageData): Promise<string[]> {
  // An invoice may carry other codes next to the one wanted.
  const results = await readBarcodes(image, { formats: ['QRCode'], tryHarder: true, maxNumberOfSymbols: 4 });
  return results.filter(result => result.isValid).map(result => result.text);
}
