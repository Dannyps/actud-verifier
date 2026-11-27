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

## Scanner setup

The app reads from a serial port at 9600 baud, using the Web Serial API. This requires a supporting browser and a secure context (localhost or HTTPS).

The following sequence got a HOLYHAH 2D wireless scanner with a USB receiver working. The setup codes are in the scanner's manual and may differ between models.

1. Factory reset the scanner. This erases its settings.
2. Pair it with the receiver again.
3. Switch it to virtual serial port mode.
4. Set the terminator to CR. The app only processes a code once it receives a carriage return.

Then click **Use Serial Port** and select the scanner's port.

## Troubleshooting

The **Serial Debug** button shows the traffic received from the serial port, as text and hex, along with connection events. It keeps the latest 1000 entries.

If the port opens but no `RX` entries appear when scanning, no data is reaching the app. With the scanner above, this came with 3 beeps on every scan, and the setup sequence fixed it.