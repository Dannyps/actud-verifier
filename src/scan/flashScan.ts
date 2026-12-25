/**
 * Briefly confirms a read over the whole page, so that it is noticed while looking at the scanner or the paper.
 * It also shows that something happened when the same invoice is read again.
 */
export function flashScan(title: string, detail: string, repeated = false) {
  const flash = document.getElementById('scanFlash') as HTMLElement;
  document.getElementById('scanFlashTitle')!.textContent = title;
  // Scanned data, so it must only ever be set as text.
  document.getElementById('scanFlashDetail')!.textContent = detail;
  document.getElementById('scanFlashMark')!.textContent = repeated ? '!' : '✓';
  flash.classList.toggle('scan-flash-repeated', repeated);

  // Reading the width in between makes the browser start the animation over.
  flash.classList.remove('scan-flash-show');
  void flash.offsetWidth;
  flash.classList.add('scan-flash-show');
}
