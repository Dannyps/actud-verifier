import './style.css';
import { ACTUD } from "./ACTUD/ACTUD";
import { ACTUD2HTML } from './ACTUD/view/ACTUD.view';
import bwipjs from "bwip-js";
import 'bootstrap/dist/css/bootstrap.min.css';
import '@popperjs/core/dist/cjs/popper.js';
import 'bootstrap/dist/js/bootstrap.min.js';
import { LineBreakTransformer } from './ACTUD/LineBreakTransformer';
import { SerialDebugLog } from './debug/SerialDebugLog';

"use strict";

/**
 * A panel which can be used to show a message while the code is being read.
 */
let actudWrapper = document.getElementById('actud') as HTMLDivElement;
let newActudWrapper = document.getElementById('new-actud') as HTMLDivElement;
let newActudQRWrapper = document.getElementById('new-actud-qr') as HTMLDivElement;
let errorWrapper = document.getElementById('error-wrapper') as HTMLDivElement;
let useSerialPortButton = document.getElementById("serialPortActivator") as HTMLButtonElement;

let serialDebugLog = new SerialDebugLog(
  document.getElementById('serialDebugLog') as HTMLDivElement,
  document.getElementById('serialDebugAutoScroll') as HTMLInputElement);

window.onload = async function () {

  setupDebugScreen();

  loadSupportQrCodes([
    '%%Batt',
    '%%Restore',
    '$Set#Lang^11',
    '%%ALLTIMSET',
    '%%ALLTIM01',
    '%%ALLTIM02',
    '%%ALLTIM03',
    '%%ALLTIM04',
    '%%ALLTIM05',
    '%%ALLTIM06']);

  if ("serial" in navigator) {

    navigator.serial.addEventListener("connect", (event) => {
      serialDebugLog.event("Device connected");
      useSerialPortButton.disabled = false;
    });

    navigator.serial.addEventListener("disconnect", async (event) => {
      serialDebugLog.event("Device disconnected");
      // Release the handle so the device can be reopened once it comes back.
      if (event.target === activeSession?.port) {
        await closeActiveSession();
      }
    });

    useSerialPortButton.disabled = false;
    

  } else {
    useSerialPortButton.disabled = true;
    alert("Serial port is not supported in this browser or you're not accessing this app in a secure context (either localhost or HTTPS).");
  }


  useSerialPortButton.onclick = (async _ => {
    if ("serial" in navigator) {
      console.log("The Web Serial API is supported.");

      // Drop any previous connection first, otherwise the port stays locked.
      await closeActiveSession();

      let port: SerialPort;
      try {
        port = await navigator.serial.requestPort();
      } catch (error) {
        // The user dismissed the port picker.
        console.info(error);
        serialDebugLog.event(`No port selected (${error.name}: ${error.message})`);
        return;
      }

      try {
        await port.open({ baudRate: 9600 });
      } catch (error) {
        alert(`Could not open the selected serial port (${error.name}: ${error.message}). Maybe it is already in use by another tab or program, or the device is in keyboard (HID) mode. See the console for more information.`);
        console.error(error);
        serialDebugLog.event(`Could not open port (${error.name}: ${error.message})`);
        await port.close().catch(() => { });
        return;
      }
      try {

        serialDebugLog.resetDecoder();
        serialDebugLog.event("Port opened at 9600 baud");

        // Logs the raw bytes, before they are decoded and split into lines.
        const debugTap = new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, controller) {
            serialDebugLog.received(chunk);
            controller.enqueue(chunk);
          }
        });
        const textDecoder = new TextDecoderStream();
        const pipeClosed = Promise.all([
          port.readable.pipeTo(debugTap.writable).catch(() => { }),
          debugTap.readable.pipeTo(textDecoder.writable).catch(() => { })
        ]);
        const reader = textDecoder.readable.pipeThrough(new TransformStream(new LineBreakTransformer())).getReader();
        activeSession = { port, reader, pipeClosed };
        // Listen to data coming from the serial device.
        while (true) {
          const { value, done } = await reader.read();
          if (done) {
            break;
          }
          try {

            let actud = loadQrCode(value, Date.now());
            actudWrapper.innerHTML = ACTUD2HTML(actud);

            if (actud && actud.body.BuyerVatNumber == undefined || actud?.body.BuyerVatNumber == "") {
              actud.body.BuyerVatNumber = "999999990";
            }
            if (actud && actud.body.Vat3 == undefined || actud?.body.Vat3 == 0) {
              actud.body.Vat3 = actud.body.TaxPayable.toString();
            }

            actud!.regenerateRaw();
            newActudWrapper.innerHTML = ACTUD2HTML(actud);

            let destinationCanvasWrapper = document.createElement('div');
            let destinationCanvas = document.createElement('canvas');
            bwipjs.toCanvas(destinationCanvas, { text: actud!.regeneratedInput, bcid: 'qrcode' });
            destinationCanvasWrapper.appendChild(destinationCanvas);
            newActudQRWrapper.textContent = '';
            newActudQRWrapper.appendChild(destinationCanvasWrapper);
          } catch (error) {
            errorWrapper.appendChild(document.createElement('p')).innerText = error.message;
            errorWrapper.appendChild(document.createElement('p')).innerHTML = `<pre>${value}</pre>`;
          }
        }
      } catch (error) {
        // Typically thrown when the device is unplugged or powers off mid-read.
        console.error(error);
        serialDebugLog.event(`Read failed (${error.name}: ${error.message})`);
      } finally {
        await closeActiveSession();
      }


    } else console.warn("The Web Serial API is not supported.");
  });
};


type SerialSession = {
  port: SerialPort,
  reader: ReadableStreamDefaultReader<string>,
  pipeClosed: Promise<unknown>
};

let activeSession: SerialSession | null = null;

/**
 * Cancels the reader, waits for the streams to unwind and closes the port, so that it can be opened again.
 */
async function closeActiveSession() {
  const session = activeSession;
  if (!session) {
    return;
  }
  activeSession = null;

  await session.reader.cancel().catch(() => { });
  await session.pipeClosed;
  await session.port.close()
    .then(() => serialDebugLog.event("Port closed"))
    .catch(error => {
      console.warn(error);
      serialDebugLog.event(`Could not close port (${error.name}: ${error.message})`);
    });
}

/**
 * Wires up the button which switches between the main screen and the serial debug screen.
 */
function setupDebugScreen() {
  const toggle = document.getElementById('debugToggle') as HTMLButtonElement;
  const debugScreen = document.getElementById('serialDebug') as HTMLElement;
  const mainScreen = document.querySelector('main') as HTMLElement;

  toggle.onclick = () => {
    const showDebug = debugScreen.hidden;
    debugScreen.hidden = !showDebug;
    mainScreen.hidden = showDebug;
    errorWrapper.hidden = showDebug;
    toggle.textContent = showDebug ? 'Back to Verifier' : 'Serial Debug';
    toggle.setAttribute('aria-pressed', String(showDebug));
    serialDebugLog.scrollToEnd();
  };

  document.getElementById('serialDebugClear')!.onclick = () => serialDebugLog.clear();
}

function loadQrCode(input: string, start: number): ACTUD | null {
  input = input.replace("\x00", "");
  const actud = new ACTUD(input.trim(), {
    ignoreErrors: false
  });
  return actud;
};

function loadSupportQrCodes(codes: string[]) {
  let qrCodesWrapper = document.getElementById('qrHelpers')!;
  codes.forEach(code => {
    let destinationCanvasWrapper = document.createElement('div');
    let destinationCanvas = document.createElement('canvas');
    let descriptionParagraph = document.createElement('p');

    descriptionParagraph.classList.add("centered");

    descriptionParagraph.innerText = code;

    bwipjs.toCanvas(destinationCanvas, { text: code, bcid: 'pdf417compact' });

    destinationCanvasWrapper.appendChild(destinationCanvas);
    destinationCanvasWrapper.appendChild(descriptionParagraph);

    qrCodesWrapper.appendChild(destinationCanvasWrapper);
  });
}

