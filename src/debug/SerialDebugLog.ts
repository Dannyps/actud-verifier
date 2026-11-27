import { toHex, toVisibleText } from './serialFormat';

/** Oldest entries are discarded past this point, to keep the page responsive. */
const maxEntries = 1000;

/**
 * Renders the serial traffic, along with connection events, into the debug screen.
 */
export class SerialDebugLog {
  private decoder = new TextDecoder();

  constructor(private container: HTMLElement, private autoScroll: HTMLInputElement) { }

  /** A chunk of bytes, exactly as it was received from the serial port. */
  received(bytes: Uint8Array) {
    // Streaming mode keeps multi-byte characters intact when they are split across chunks.
    const text = this.decoder.decode(bytes, { stream: true });
    this.append('rx', `RX ${bytes.length} B`, toVisibleText(text), toHex(bytes));
  }

  /** A connection event, such as the port being opened or an error. */
  event(message: string) {
    this.append('event', '--', message);
  }

  /** Discards any partial character left over from a previous connection. */
  resetDecoder() {
    this.decoder = new TextDecoder();
  }

  clear() {
    this.container.textContent = '';
  }

  /** Must also be called when the screen is shown, as hidden elements cannot be scrolled. */
  scrollToEnd() {
    if (this.autoScroll.checked) {
      this.container.scrollTop = this.container.scrollHeight;
    }
  }

  private append(kind: 'rx' | 'event', label: string, text: string, hex?: string) {
    const entry = document.createElement('div');
    entry.className = `serial-entry serial-entry-${kind}`;

    // Only textContent is used, since the data comes from an untrusted device.
    const addPart = (className: string, content: string) => {
      const part = document.createElement('span');
      part.className = className;
      part.textContent = content;
      entry.appendChild(part);
    };

    addPart('serial-time', new Date().toISOString().slice(11, 23));
    addPart('serial-label', label);
    addPart('serial-text', text);
    if (hex !== undefined) {
      addPart('serial-hex', hex);
    }

    this.container.appendChild(entry);
    while (this.container.childElementCount > maxEntries) {
      this.container.removeChild(this.container.firstElementChild!);
    }
    this.scrollToEnd();
  }
}
