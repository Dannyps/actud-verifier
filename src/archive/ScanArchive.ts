export type ScanRecord = {
  source: 'scanner' | 'camera' | 'paste',
  /** The code exactly as it arrived. */
  raw: string,
  valid: boolean,
  error?: string,
  corrected?: string,
  invoice?: InvoiceId
};

/** What identifies an invoice: numbers are only unique for each seller. */
export type InvoiceId = { sellerVatNumber: string, number: string };

/** The scan already saved for an invoice, which is why a new one was not. */
export type Earlier = { firstScannedAt: string };

type QueuedScan = ScanRecord & { id: string, scannedAt: string };

export type ArchiveStatus =
  { state: 'saving' | 'saved' } |
  { state: 'login' | 'failed' | 'rejected', pending: number, reason: string };

type Storage = {
  getItem(key: string): string | null,
  setItem(key: string, value: string): void
};

type Send = (url: string, init: RequestInit) => Promise<Response>;

const queueKey = 'actud.unsavedScans';
/** Scans which the server will never accept, kept so that they can be recovered by hand. */
const rejectedKey = 'actud.rejectedScans';
const timeoutMs = 15000;

/**
 * Sends every scan to the backend. Scans are queued in the browser until the server confirms them,
 * so none is lost when the server is unreachable or the login has expired.
 */
export class ScanArchive {
  /** Used when the browser storage cannot be. */
  private memory: QueuedScan[] = [];
  private storageFailed = false;
  private flushing: Promise<void> | null = null;

  constructor(
    private url: string,
    private storage: Storage,
    private send: Send,
    private onStatus: (status: ArchiveStatus) => void,
    private onDuplicate: (invoice: InvoiceId, earlier: Earlier) => void = () => { }) { }

  add(record: ScanRecord): Promise<void> {
    const queue = this.load();
    queue.push({ ...record, id: crypto.randomUUID(), scannedAt: new Date().toISOString() });
    this.save(queue);
    return this.flush();
  }

  get pending(): number {
    return this.load().length;
  }

  /** Tries to send everything still queued, oldest first. */
  flush(): Promise<void> {
    if (!this.flushing) {
      this.flushing = this.sendQueue().then(() => { this.flushing = null; });
    }
    return this.flushing;
  }

  private async sendQueue() {
    // Waiting a tick guarantees that this.flushing is set before the work can finish.
    await Promise.resolve();
    if (this.pending === 0) {
      return;
    }
    this.onStatus({ state: 'saving' });
    let rejected = 0;

    // The queue is read again on every turn, as scans may be added while sending.
    for (let next = this.load()[0]; next; next = this.load()[0]) {
      const abort = new AbortController();
      const timer = setTimeout(() => abort.abort(), timeoutMs);
      try {
        const response = await this.send(this.url, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(next),
          signal: abort.signal
        });
        if (response.status === 401) {
          this.onStatus({ state: 'login', pending: this.pending, reason: 'Your login has expired.' });
          return;
        }
        // Sending it again cannot succeed, and it must not hold back the scans behind it.
        if (response.status === 400 || response.status === 413) {
          this.setAside(next);
          rejected++;
        }
        // Otherwise only an explicit confirmation counts, as a misconfigured server may answer 200 with a web page.
        else {
          const answer = response.ok ? await response.json() : null;
          if (answer?.saved !== true) {
            throw new Error(`The server answered ${response.status}.`);
          }
          if (answer.earlier && next.invoice) {
            this.onDuplicate(next.invoice, answer.earlier);
          }
        }
      } catch (error) {
        this.onStatus({ state: 'failed', pending: this.pending, reason: (error as Error).message });
        return;
      } finally {
        clearTimeout(timer);
      }
      const sent = next.id;
      this.save(this.load().filter(scan => scan.id !== sent));
    }
    this.onStatus(rejected
      ? { state: 'rejected', pending: 0, reason: `The server refused ${rejected} scan(s), which remain in this browser.` }
      : { state: 'saved' });
  }

  private setAside(scan: QueuedScan) {
    try {
      const rejected = JSON.parse(this.storage.getItem(rejectedKey) ?? '[]');
      this.storage.setItem(rejectedKey, JSON.stringify(rejected.concat(scan)));
    } catch (error) {
      console.warn('A refused scan could not be kept', scan, error);
    }
  }

  private load(): QueuedScan[] {
    if (!this.storageFailed) {
      try {
        return JSON.parse(this.storage.getItem(queueKey) ?? '[]');
      } catch (error) {
        console.warn(error);
        this.storageFailed = true;
      }
    }
    return this.memory.slice();
  }

  private save(queue: QueuedScan[]) {
    this.memory = queue;
    try {
      this.storage.setItem(queueKey, JSON.stringify(queue));
      this.storageFailed = false;
    } catch (error) {
      console.warn(error);
      this.storageFailed = true;
    }
  }
}
