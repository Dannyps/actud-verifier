import type { InvoiceId } from '../archive/ScanArchive';
import type { QrList } from '../qr/QrDialog';

export type HistoryRow = {
  scannedAt: string,
  /** When the invoice was marked as scanned, if it was. */
  scannedOn: string | null,
  valid: boolean,
  raw: string,
  error: string | null,
  invoiceDate: string | null,
  sellerNif: string | null,
  sellerName: string | null,
  buyerNif: string | null,
  invoiceNo: string | null,
  docType: string | null,
  docStatus: string | null,
  taxTotal: string | null,
  grossTotal: string | null
};

type HistoryPage = {
  years: number[],
  totals: { count: number, gross: string, tax: string },
  rows: HistoryRow[]
};

export type HistoryFilter = { year: string, field: string, search: string, scanned: string };

export function historyUrl(base: string, filter: HistoryFilter, offset: number): string {
  const params = [['year', filter.year], ['field', filter.field], ['q', filter.search.trim()], ['scanned', filter.scanned], ['offset', offset ? String(offset) : '']]
    .filter(([, value]) => value)
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`);
  return params.length ? `${base}?${params.join('&')}` : base;
}

/** The code of the saved invoice, or null if there is none. */
export async function findInvoiceCode(base: string, invoice: InvoiceId): Promise<string | null> {
  const url = `${base}?nif=${encodeURIComponent(invoice.sellerVatNumber)}&number=${encodeURIComponent(invoice.number)}`;
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
  if (response.status === 401) {
    throw new Error('Your login has expired. Reload the page to log in again.');
  }
  if (!response.ok) {
    throw new Error(`The server answered ${response.status}.`);
  }
  const page: HistoryPage = await response.json();
  return page.rows.length ? page.rows[0].raw : null;
}

const eur = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'EUR' });
const money = (value: string | null) => value === null ? '—' : eur.format(Number(value));
const typingPauseMs = 300;

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

/**
 * The history screen: past invoices, filtered by invoice year and a search text.
 */
export class HistoryView {
  private year = byId<HTMLSelectElement>('historyYear');
  private field = byId<HTMLSelectElement>('historyField');
  private search = byId<HTMLInputElement>('historySearch');
  private scanned = byId<HTMLSelectElement>('historyScanned');
  private body = byId('historyRows');
  private more = byId<HTMLButtonElement>('historyMore');
  private status = byId('historyStatus');
  private shown = 0;
  private total = 0;
  /** The readable invoices on screen, which have a QR code. */
  private codes: string[] = [];
  /** When each of those was marked as scanned. */
  private marks: (string | null)[] = [];
  /** The scanned filter of the rows on screen. */
  private shownScanned = '';
  /** Whether invoices were marked since the rows were loaded. */
  private outdated = false;
  private qrButton = byId<HTMLButtonElement>('historyQr');
  private qrList: QrList = {
    codes: () => this.codes,
    hasMore: () => this.shown < this.total,
    loadMore: () => this.load(true),
    scannedOn: index => this.marks[index],
    onMarked: (index, scannedOn) => {
      this.marks[index] = scannedOn;
      this.outdated = true;
      // It no longer matches this filter on the server, so the following ones moved up.
      if (this.shownScanned === 'no') {
        this.shown--;
        this.total--;
      }
    }
  };
  /** Identifies the latest request, so that late answers to older ones are ignored. */
  private latest = 0;

  constructor(
    private url: string,
    private onOpen: (row: HistoryRow) => void,
    onShowQr: (list: QrList, index: number) => void,
    private onRendered: (rows: HTMLElement) => void) {
    this.showQr = index => onShowQr(this.qrList, index);
    this.qrButton.onclick = () => this.showQr(0);
    let timer: number | undefined;
    this.search.oninput = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => this.reload(), typingPauseMs);
    };
    this.year.onchange = this.field.onchange = this.scanned.onchange = () => this.reload();
    this.more.onclick = () => this.load(true);
    byId<HTMLFormElement>('historyForm').onsubmit = event => {
      event.preventDefault();
      this.reload();
    };
  }

  private showQr: (index: number) => void;

  reload() {
    return this.load(false);
  }

  /** Reloads the rows if any invoice was marked since they were loaded. */
  refreshMarked() {
    if (this.outdated) {
      this.reload();
    }
  }

  /** @param append whether to add the following rows, rather than start over. */
  private async load(append: boolean) {
    const offset = append ? this.shown : 0;
    const request = ++this.latest;
    this.more.disabled = true;
    if (!append) {
      this.qrButton.disabled = true;
    }
    this.showStatus('Loading…');

    let page: HistoryPage;
    try {
      const filter = {
        year: this.year.value, field: this.field.value, search: this.search.value, scanned: this.scanned.value
      };
      const response = await fetch(historyUrl(this.url, filter, offset), { credentials: 'same-origin', cache: 'no-store' });
      if (request !== this.latest) {
        return;
      }
      if (response.status === 401) {
        this.clear();
        this.showStatus('Your login has expired. ');
        const link = this.status.appendChild(document.createElement('a'));
        link.href = '/login.php';
        link.target = '_blank';
        link.textContent = 'Log in again';
        return;
      }
      if (!response.ok) {
        throw new Error(`The server answered ${response.status}.`);
      }
      page = await response.json();
    } catch (error) {
      if (request === this.latest) {
        // Results of an older filter must not be mistaken for those of this one.
        this.clear();
        this.showStatus(`The history could not be loaded. ${(error as Error).message}`);
      }
      return;
    }
    if (request !== this.latest) {
      return;
    }

    if (!append) {
      this.body.textContent = '';
      this.shown = 0;
      this.codes = [];
      this.marks = [];
      this.shownScanned = this.scanned.value;
      this.outdated = false;
    }
    this.total = Number(page.totals.count);
    this.showYears(page.years);
    page.rows.forEach(row => this.body.appendChild(this.renderRow(row)));
    this.shown += page.rows.length;

    byId('historyCount').textContent = String(page.totals.count);
    byId('historyGross').textContent = money(page.totals.gross);
    byId('historyTax').textContent = money(page.totals.tax);
    this.more.hidden = this.shown >= page.totals.count || page.rows.length === 0;
    this.more.disabled = false;
    this.qrButton.disabled = this.codes.length === 0;
    this.showStatus(page.totals.count === 0 ? 'Nothing matches.' : '');
    this.onRendered(this.body);
  }

  private clear() {
    this.body.textContent = '';
    this.shown = 0;
    this.total = 0;
    this.codes = [];
    this.marks = [];
    this.qrButton.disabled = true;
    this.more.hidden = true;
    ['historyCount', 'historyGross', 'historyTax'].forEach(id => byId(id).textContent = '—');
  }

  private showStatus(text: string) {
    this.status.textContent = text;
  }

  private showYears(years: number[]) {
    const selected = this.year.value;
    this.year.length = 1; // Keeps "All years".
    years.forEach(year => this.year.add(new Option(String(year))));
    this.year.value = selected;
  }

  /** Only textContent is used, since the data comes from scanned codes. */
  private renderRow(row: HistoryRow): HTMLTableRowElement {
    const line = document.createElement('tr');
    const cell = (text: string, className = '') => {
      const element = line.appendChild(document.createElement('td'));
      element.textContent = text;
      element.className = className;
      return element;
    };
    const scanned = new Date(row.scannedAt).toLocaleString();

    if (!row.valid) {
      cell(scanned);
      const detail = cell(`Unreadable: ${row.raw}`, 'history-unreadable');
      detail.colSpan = 8;
      detail.title = row.error ?? '';
      return line;
    }

    cell(row.invoiceDate ?? '—');
    const seller = cell(row.sellerNif ?? '—');
    if (row.sellerNif) {
      const name = seller.appendChild(document.createElement('div'));
      name.className = 'seller-name';
      name.setAttribute('data-seller', row.sellerNif);
      name.textContent = row.sellerName;
    }
    cell(row.buyerNif ?? '—');
    const open = cell('').appendChild(document.createElement('button'));
    open.type = 'button';
    open.className = 'link';
    open.textContent = row.invoiceNo ?? '(no number)';
    open.title = `Open this invoice. Scanned on ${scanned}.`;
    open.onclick = () => this.onOpen(row);
    cell((row.docType ?? '—') + (row.docStatus === 'A' ? ' (cancelled)' : ''));
    cell(money(row.taxTotal), 'num');
    cell(money(row.grossTotal), 'num');
    const mark = cell(row.scannedOn ? new Date(row.scannedOn).toLocaleDateString() : '—');
    mark.title = row.scannedOn ? `Marked as scanned on ${new Date(row.scannedOn).toLocaleString()}.` : 'Not scanned';

    const index = this.codes.push(row.raw) - 1;
    this.marks.push(row.scannedOn);
    const qr = cell('').appendChild(document.createElement('button'));
    qr.type = 'button';
    qr.className = 'button button-small';
    qr.textContent = 'QR';
    qr.setAttribute('aria-label', `QR code of ${row.invoiceNo}`);
    qr.onclick = () => this.showQr(index);
    return line;
  }
}
