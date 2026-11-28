/** The pause between attempts to read, which leaves the preview and the buttons responsive. */
const pauseMs = 120;

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

/** Whether this browser can open a camera: it only can in a secure context (localhost or HTTPS). */
export function canUseCamera(): boolean {
  return !!navigator.mediaDevices?.getUserMedia;
}

function explain(error: Error): string {
  if (error.name === 'NotAllowedError') {
    return 'The camera was not allowed. Allow it for this site in the browser settings, then try again.';
  }
  if (error.name === 'NotFoundError') {
    return 'No camera was found.';
  }
  if (error.name === 'NotReadableError') {
    return 'The camera is in use by another app.';
  }
  return `The camera could not be used. ${error.message}`;
}

/**
 * Reads one invoice QR code with the camera, then closes.
 */
export class CameraDialog {
  private dialog = byId<HTMLDialogElement>('cameraDialog');
  private video = byId<HTMLVideoElement>('cameraVideo');
  private torch = byId<HTMLButtonElement>('cameraTorch');
  private stream: MediaStream | null = null;
  /** Changes whenever the camera is opened or closed, so that earlier work knows to stop. */
  private session = 0;

  constructor(private onCode: (code: string) => void) {
    byId('cameraClose').onclick = () => this.dialog.close();
    this.dialog.addEventListener('close', () => this.stop());
    // The camera must not stay on while another app is in front.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.dialog.open) {
        this.dialog.close();
      }
    });
  }

  async open() {
    this.stop();
    const session = this.session;
    this.show('Starting the camera…');
    this.dialog.showModal();

    try {
      const decoder = import('./decoder');
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        // Small codes need the extra detail.
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }
      });
      if (session !== this.session) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      this.stream = stream;
      this.offerTorch(stream.getVideoTracks()[0]);
      this.video.srcObject = stream;
      await this.video.play();
      const { readQrCodes } = await decoder;
      if (session === this.session) {
        this.show('Point the camera at the invoice’s QR code.');
        await this.read(session, readQrCodes);
      }
    } catch (error) {
      if (session === this.session) {
        console.warn(error);
        this.show(explain(error as Error));
      }
    }
  }

  private async read(session: number, readQrCodes: (image: ImageData) => Promise<string[]>) {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;

    while (session === this.session) {
      if (this.video.videoWidth) {
        canvas.width = this.video.videoWidth;
        canvas.height = this.video.videoHeight;
        context.drawImage(this.video, 0, 0);
        const codes = await readQrCodes(context.getImageData(0, 0, canvas.width, canvas.height));
        if (session !== this.session) {
          return;
        }
        // Every invoice code starts with the issuer's tax number. Others, such as web addresses, are not saved.
        const invoice = codes.filter(code => /^\s*A:/.test(code))[0];
        if (invoice) {
          navigator.vibrate?.(80);
          this.dialog.close();
          this.onCode(invoice);
          return;
        }
        if (codes.length) {
          this.show('That QR code is not from an invoice. Look for the one next to the ATCUD.');
        }
      }
      await new Promise(resolve => setTimeout(resolve, pauseMs));
    }
  }

  private offerTorch(track: MediaStreamTrack) {
    // Only some phones let a page switch on the light.
    const capabilities = (track.getCapabilities?.() ?? {}) as { torch?: boolean };
    this.torch.hidden = !capabilities.torch;
    let lit = false;
    this.torch.onclick = async () => {
      try {
        await track.applyConstraints({ advanced: [{ torch: !lit } as MediaTrackConstraintSet] });
        lit = !lit;
        this.torch.setAttribute('aria-pressed', String(lit));
      } catch (error) {
        console.warn(error);
      }
    };
  }

  private show(message: string) {
    byId('cameraMessage').textContent = message;
  }

  private stop() {
    this.session++;
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = null;
    this.video.srcObject = null;
    this.torch.hidden = true;
    this.torch.setAttribute('aria-pressed', 'false');
  }
}
