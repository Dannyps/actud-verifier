# ACTUD Verifier

name open for debate.

## Context

Have you ever found a Portuguese invoice that could not be loaded into the E-Fatura App? Or maybe you're curious about all the information hiding in that cute QR code? This app will help read and reencode the QR Code in Portuguese invoices.

## Contributions

This project is not currently accepting contributions.

## ADCTUD Library

It is increasingly obvious that the ACTUD files should be reusable by other projects. However, in line with this code's license, such is not foreseen.

## Startup

To start the tool, run:

```bash
npm i
npm run serve
```

Changes done to the code are reloaded live. The tool is loaded on http://localhost:8080

## Saving scans

`npm run build:altair` produces a build which saves every code received from the scanner, read by the camera or pasted by hand, to `api/scans.php`, including codes which cannot be read. The example code is not saved. Scans wait in the browser's storage until the server confirms them. Other builds save nothing.

`bash deploy/altair.sh` (or `npm run deploy:altair`) builds the app and installs it at https://altair.dannyps.net/internal/actud/, behind the `/internal` login. It creates the `actud` database on the host's PostgreSQL server if needed. It requires SSH access to `altair` as root.

Re-scans are not kept. A warning appears when an invoice, identified by its seller and number, has been scanned before. Unreadable codes are also stored only once each.

The **History** tab lists stored invoices, filtered by invoice year, by whether they were marked as scanned, and by a search in the seller or buyer tax number, document number, ATCUD or notes. Its totals subtract credit notes and leave out cancelled documents.

Each invoice has its own address, ending in `#invoice/<seller tax number>/<number>`, which the address bar shows while the invoice is open. Following it looks the invoice up in the database without saving a new scan. The other screens have addresses too, such as `#history`.

**Enlarge** on an invoice, or **Show QR codes** in the history, opens the new QR code in a dialog. The left and right arrow keys move through the invoices. **Scanned, →** marks the invoice on screen as scanned, with the date, and moves to the next one. The history shows that date and can be filtered by it.

Seller names are looked up by the server with the seller's tax number and cached in the `sellers` table. It asks the European Commission's [VIES](https://ec.europa.eu/taxation_customs/vies/) first, which needs no key but only knows sellers registered for VAT there. [NIF.pt](https://www.nif.pt/api/) is optionally asked about the rest, within its free plan's limits. To store its API key on the host, run `bash deploy/set-nifpt-key.sh`.

The scans are in the `scans` table of that database. PostgreSQL derives typed invoice columns, such as `invoice_date` and `gross_total`, from the scanned code, before any correction. They are empty for unreadable codes. To list the invoices of one year:

```sql
SELECT invoice_date, seller_nif, invoice_no, gross_total FROM scans
WHERE invoice_date >= '2026-01-01' AND invoice_date < '2027-01-01';
```

## Scanning with a phone

On phones and tablets, **Scan with camera** reads the QR code with the back camera; it is also offered where serial ports are not supported. The app must be served over HTTPS or from localhost, and allowed to use the camera. QR codes which are not from invoices are ignored. The pictures are decoded in the browser by [zxing-wasm](https://github.com/Sec-ant/zxing-wasm), served with the app, and are not sent anywhere.

## Scanner setup

The app reads from a serial port at 9600 baud, using the Web Serial API. This requires a supporting browser and a secure context (localhost or HTTPS).

The following sequence got a HOLYHAH 2D wireless scanner with a USB receiver working. The setup codes are in the scanner's manual and may differ between models.

1. Factory reset the scanner. This erases its settings.
2. Pair it with the receiver again.
3. Switch it to virtual serial port mode.
4. Set the terminator to CR. The app only processes a code once it receives a carriage return.

Then click **Connect scanner** and select the scanner's port.

While connected, select **Battery** next to the connection status and scan the code shown to update the level. The scanner's answer is not read or saved as an invoice.

**Quick setup**, on the **Scanner setup** tab, shows the code for each of these steps one at a time. The tab also lists the other setup codes; select one to show it on its own.

## Troubleshooting

The **Serial debug** tab shows the traffic received from the serial port, as text and hex, along with connection events. It keeps the latest 1000 entries.

If the port opens but no `RX` entries appear when scanning, no data is reaching the app. With the scanner above, this came with 3 beeps on every scan, and the setup sequence fixed it.