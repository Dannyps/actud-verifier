/** What identifies a stored invoice. */
export type MarkedInvoice = { sellerVatNumber: string, number: string };

/**
 * Marks an invoice as scanned on the server.
 *
 * @returns when it was first marked.
 * @throws with a message for the user, if it could not be marked.
 */
export async function markScanned(url: string, invoice: MarkedInvoice): Promise<string> {
  const response = await fetch(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(invoice)
  });
  if (response.status === 401) {
    throw new Error('Your login has expired. Log in again in another tab.');
  }
  if (response.status === 404) {
    throw new Error('This invoice is not saved yet. Try again in a moment.');
  }
  if (!response.ok) {
    throw new Error(`The server answered ${response.status}.`);
  }
  return (await response.json()).scannedOn;
}
