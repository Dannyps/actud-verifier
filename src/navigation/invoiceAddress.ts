import type { InvoiceId } from '../archive/ScanArchive';

/** The address of an invoice, as the part of the page's address from the "#" on. */
export function invoiceAddress(invoice: InvoiceId): string {
  return `#invoice/${encodeURIComponent(invoice.sellerVatNumber)}/${encodeURIComponent(invoice.number)}`;
}

/** The invoice named by such an address, or null if it names none. */
export function parseInvoiceAddress(address: string): InvoiceId | null {
  const parts = /^#invoice\/([^\/]+)\/(.+)$/.exec(address);
  if (!parts) {
    return null;
  }
  try {
    return { sellerVatNumber: decodeURIComponent(parts[1]), number: decodeURIComponent(parts[2]) };
  } catch (error) {
    // A "%" which does not start a valid sequence.
    return null;
  }
}
