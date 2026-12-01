import bwipjs from "bwip-js";
import { processScan } from "../scan/processScan";
import type { MarkedInvoice } from "./markScanned";

/** The invoices which can be cycled through, as scanned. */
export type QrList = {
  codes: () => string[],
  /** Present when the list may be incomplete. */
  hasMore?: () => boolean,
  loadMore?: () => Promise<void>,
  /** When the invoice at this position was marked as scanned, if known. */
  scannedOn?: (index: number) => string | null,
  onMarked?: (index: number, scannedOn: string) => void
};

export function wrapIndex(index: number, length: number): number {
  return ((index % length) + length) % length;
}

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

/**
 * Shows the new QR code of one invoice at a time, large enough to be scanned off the screen.
 */
export class QrDialog {
  private dialog = byId<HTMLDialogElement>('qrDialog');
  private list: QrList = { codes: () => [] };
  private index = 0;
  private loading = false;
  /** The invoice on screen, unless it cannot be re-encoded. */
  private invoice: MarkedInvoice | null = null;
  private markButton = byId<HTMLButtonElement>('qrScanned');
  /** Invoices marked on this page, which lists built before then do not know about. */
  private marked: Record<string, string> = Object.create(null);

  /** @param mark saves that an invoice was scanned. Without it, invoices cannot be marked. */
  constructor(private mark: ((invoice: MarkedInvoice) => Promise<string>) | null = null) {
    this.markButton.hidden = !mark;
    this.markButton.onclick = () => this.markAndAdvance();
    byId('qrPrevious').onclick = () => this.step(-1);
    byId('qrNext').onclick = () => this.step(1);
    byId('qrClose').onclick = () => this.dialog.close();
    this.dialog.onkeydown = event => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        this.step(event.key === 'ArrowLeft' ? -1 : 1);
      }
    };
  }

  open(list: QrList, index: number) {
    if (list.codes().length === 0) {
      return;
    }
    this.list = list;
    this.index = wrapIndex(index, list.codes().length);
    this.render();
    this.dialog.showModal();
  }

  private async markAndAdvance() {
    const { invoice, list, index } = this;
    if (!this.mark || !invoice || this.loading) {
      return;
    }
    // Blocks moving to another invoice until this one is saved.
    this.loading = true;
    this.markButton.disabled = true;
    byId('qrMessage').textContent = 'Saving…';
    try {
      const known = list.scannedOn?.(index);
      const scannedOn = await this.mark(invoice);
      this.marked[JSON.stringify(invoice)] = scannedOn;
      if (!known) {
        list.onMarked?.(index, scannedOn);
      }
    } catch (error) {
      byId('qrMessage').textContent = `Not marked. ${(error as Error).message}`;
      this.markButton.disabled = false;
      return;
    } finally {
      this.loading = false;
    }
    // The dialog may have been closed, or reopened elsewhere, while saving.
    if (this.dialog.open && this.list === list && this.index === index) {
      await this.step(1);
      this.markButton.focus();
    }
  }

  private async step(delta: number) {
    if (this.loading) {
      return;
    }
    // Going past the last loaded invoice fetches the following ones, before wrapping around.
    if (delta > 0 && this.index === this.list.codes().length - 1 && this.list.hasMore?.()) {
      this.loading = true;
      try {
        await this.list.loadMore!();
      } finally {
        this.loading = false;
      }
    }
    const length = this.list.codes().length;
    if (length === 0) {
      this.dialog.close();
      return;
    }
    this.index = wrapIndex(this.index + delta, length);
    this.render();
  }

  private render() {
    const codes = this.list.codes();
    const holder = byId('qrDialogCode');
    holder.textContent = '';
    byId('qrPosition').textContent = `${this.index + 1} of ${codes.length}${this.list.hasMore?.() ? '+' : ''}`;
    byId('qrMessage').textContent = '';
    this.invoice = null;
    this.markButton.disabled = true;
    try {
      const { invoice, correctedCode } = processScan(codes[this.index]);
      byId('qrTitle').textContent = invoice.number;
      byId('qrDetails').textContent = `${invoice.date} · NIF ${invoice.sellerVatNumber} · ${invoice.total}`;
      const canvas = holder.appendChild(document.createElement('canvas'));
      bwipjs.toCanvas(canvas, { text: correctedCode, bcid: 'qrcode', scale: 8 });
      this.invoice = { sellerVatNumber: invoice.sellerVatNumber, number: invoice.number };
      this.markButton.disabled = false;
      const scannedOn = this.marked[JSON.stringify(this.invoice)] || this.list.scannedOn?.(this.index);
      if (scannedOn) {
        byId('qrMessage').textContent = `Marked as scanned on ${new Date(scannedOn).toLocaleString()}.`;
      }
    } catch (error) {
      byId('qrTitle').textContent = 'This invoice cannot be re-encoded';
      byId('qrDetails').textContent = (error as Error).message;
    }
  }
}
