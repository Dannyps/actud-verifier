import './style.css';
import bwipjs from "bwip-js";
import { ArchiveStatus, InvoiceId, ScanArchive, ScanRecord } from './archive/ScanArchive';
import { scanResultToHTML } from './ACTUD/view/ACTUD.view';
import { CameraDialog, canUseCamera } from './camera/CameraDialog';
import { SerialDebugLog } from './debug/SerialDebugLog';
import { findInvoiceCode, HistoryView } from './history/HistoryView';
import { invoiceAddress, parseInvoiceAddress } from './navigation/invoiceAddress';
import { markScanned } from './qr/markScanned';
import { QrDialog } from './qr/QrDialog';
import { flashScan } from './scan/flashScan';
import { processScan, ScanResult } from './scan/processScan';
import { SellerNames } from './sellers/SellerNames';
import { ConnectionState, SerialConnection } from './serial/SerialConnection';
import { renderSetupCodes } from './setup/renderSetupCodes';
import { setupGroups } from './setup/setupCodes';
import { batteryCode, SetupDialog } from './setup/SetupDialog';

"use strict";

/** Where scans are saved, set at build time. Empty when the build has no backend. */
declare const SCAN_API: string;
const retryMs = 30000;

const exampleCode = "A:500000000*B:*C:PT*D:FT*E:N*F:20201123*G:FAC 1/19*H:0*I1:PT*I7:17.90*I8:4.12*N:4.12*O:22.02*Q:LJT/*R:2648";

const statusTexts: Record<ConnectionState, string> = {
  disconnected: 'Not connected',
  connecting: 'Connecting…',
  connected: 'Ready to scan'
};

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

window.onload = function () {
  const resultWrapper = byId('result');
  const emptyState = byId('emptyState');
  const notice = byId('notice');
  const connectButton = byId<HTMLButtonElement>('serialPortActivator');
  const status = byId('connectionStatus');
  const battery = byId<HTMLButtonElement>('batteryStatus');
  const setupDialog = new SetupDialog();
  battery.onclick = () => setupDialog.openBattery();

  function showBattery(percent: number | null) {
    battery.textContent = percent === null ? 'Battery ?' : `Battery ${percent}%`;
    battery.title = (percent === null ? '' : `Reported by the scanner at ${new Date().toLocaleTimeString()}. `)
      + 'Show the code which asks for the level.';
    battery.classList.toggle('battery-low', percent !== null && percent <= 20);
  }
  const manualInput = byId<HTMLTextAreaElement>('manualInput');

  const log = new SerialDebugLog(byId('serialDebugLog'), byId<HTMLInputElement>('serialDebugAutoScroll'));
  let connectionState: ConnectionState = 'disconnected';
  const qrDialog = new QrDialog(SCAN_API
    ? invoice => markScanned(SCAN_API.replace(/[^/]*$/, 'mark.php'), invoice)
    : null);
  /** The invoices read on this page, without repetitions, for cycling through their QR codes. */
  const readCodes: string[] = [];
  let currentCode = 0;
  /** Needs the backend, so builds without one show no names. */
  const sellers = SCAN_API ? new SellerNames(SCAN_API.replace(/[^/]*$/, 'seller.php')) : null;

  const connection = new SerialConnection(log, {
    onState: state => {
      connectionState = state;
      status.setAttribute('data-state', state);
      status.textContent = statusTexts[state];
      connectButton.textContent = state === 'connected' ? 'Disconnect' : 'Connect scanner';
      connectButton.disabled = state === 'connecting';
      // A level read earlier may no longer hold, or belong to another scanner.
      battery.hidden = state !== 'connected';
      if (state !== 'connected') {
        showBattery(null);
      }
    },
    onLine: line => handleCode(line, 'scanner'),
    onBattery: percent => {
      showBattery(percent);
      setupDialog.answered(batteryCode);
    },
    onProblem: message => showNotice('Scanner problem', message)
  });

  function showNotice(title: string, message: string, detail?: string) {
    byId('noticeTitle').textContent = title;
    byId('noticeMessage').textContent = message;
    // The detail is scanned data, so it must only ever be set as text.
    const detailElement = byId('noticeDetail');
    detailElement.textContent = detail ?? '';
    detailElement.hidden = !detail;
    notice.hidden = false;
  }

  function showResult(result: ScanResult) {
    resultWrapper.innerHTML = scanResultToHTML(result);
    const canvas = document.createElement('canvas');
    bwipjs.toCanvas(canvas, { text: result.correctedCode, bcid: 'qrcode', scale: 5 });
    byId('qrCode').appendChild(canvas);
    currentCode = readCodes.map(code => processScan(code).correctedCode).indexOf(result.correctedCode);
    if (currentCode < 0) {
      currentCode = readCodes.push(result.originalCode) - 1;
    }
    resultWrapper.hidden = false;
    emptyState.hidden = true;
    sellers?.prioritise(result.invoice.sellerVatNumber);
    sellers?.fill(resultWrapper);
  }

  const archive = SCAN_API
    ? new ScanArchive(SCAN_API, localStorageOrNothing(), (url, init) => fetch(url, init), showArchiveStatus,
      (invoice, earlier) => warnDuplicate(invoice, earlier.firstScannedAt, ' This scan was not saved again.'))
    : null;

  /** When each invoice was first read on this page, to warn even without a backend. */
  const seenInvoices: Record<string, string> = Object.create(null);

  function warnDuplicate(invoice: InvoiceId, firstScannedAt: string, outcome = '') {
    flashScan('Already scanned', invoice.number, true);
    showNotice('Already scanned',
      `Invoice ${invoice.number} from seller ${invoice.sellerVatNumber} was first scanned on ${new Date(firstScannedAt).toLocaleString()}.${outcome}`);
  }

  /** The address of the invoice on screen or being looked up, or '' without one. */
  let shownInvoice = '';
  /** The codes of the invoices shown on this page, by address, which need no lookup. */
  const knownCodes: Record<string, string> = Object.create(null);
  /** Changes whenever another invoice is wanted, so that a late answer to an earlier lookup is ignored. */
  let lookup = 0;

  function replaceAddress(address: string) {
    window.history.replaceState(null, '', address || window.location.pathname + window.location.search);
  }

  /** The invoice screen's address follows the invoice on it. */
  function setShownInvoice(address: string) {
    lookup++;
    shownInvoice = address;
    if (!byId('scanScreen').hidden) {
      replaceAddress(address);
    }
  }

  function hideResult() {
    resultWrapper.hidden = true;
    resultWrapper.textContent = '';
    emptyState.hidden = false;
  }

  /** Shows the invoice named by the address, without saving it as a new scan. */
  async function openInvoice(address: string, invoice: InvoiceId) {
    if (knownCodes[address]) {
      handleCode(knownCodes[address], null);
      return;
    }
    const request = ++lookup;
    shownInvoice = address;
    // An earlier invoice must not be mistaken for the one asked for.
    hideResult();
    const name = `invoice ${invoice.number} from seller ${invoice.sellerVatNumber}`;
    showNotice('Opening invoice', `Looking for ${name}…`);
    let title = 'Invoice not found';
    let problem = `There is no saved ${name}.`;
    try {
      const code = SCAN_API ? await findInvoiceCode(SCAN_API.replace(/[^/]*$/, 'history.php'), invoice) : null;
      if (request !== lookup) {
        return;
      }
      if (code !== null) {
        handleCode(code, null);
        return;
      }
    } catch (error) {
      if (request !== lookup) {
        return;
      }
      title = 'The invoice could not be opened';
      problem = (error as Error).message;
    }
    // The address is kept, so that reloading tries again.
    shownInvoice = '';
    showNotice(title, problem);
  }

  /** @param source where the code came from, or null if it must not be saved. */
  function handleCode(code: string, source: ScanRecord['source'] | null) {
    // With a CR+LF terminator, the line feed ends up in front of the following code.
    const raw = code.replace(/^\n/, '');
    const record = (details: Omit<ScanRecord, 'source' | 'raw'>) => {
      if (source) {
        archive?.add({ source, raw, ...details });
      }
    };

    notice.hidden = true;
    try {
      const result = processScan(code);
      const invoice = { sellerVatNumber: result.invoice.sellerVatNumber, number: result.invoice.number };
      record({ valid: true, corrected: result.correctedCode, invoice });
      showResult(result);
      const address = invoiceAddress(invoice);
      knownCodes[address] = result.originalCode;
      setShownInvoice(address);
      if (source) {
        flashScan('Invoice read', invoice.number);
        const key = JSON.stringify(invoice);
        if (seenInvoices[key]) {
          warnDuplicate(invoice, seenInvoices[key]);
        } else {
          seenInvoices[key] = new Date().toISOString();
        }
      }
    } catch (error) {
      record({ valid: false, error: error.message });
      // An older invoice must not be mistaken for the one just scanned.
      hideResult();
      setShownInvoice('');
      showNotice('That code could not be read', error.message, code);
    }
  }

  const camera = canUseCamera();
  const serial = "serial" in navigator;
  /** Phones and tablets, where the camera is the usual way to scan. */
  const handheld = camera && window.matchMedia('(pointer: coarse)').matches;
  const cameraButton = byId<HTMLButtonElement>('cameraButton');
  cameraButton.hidden = !(handheld || (camera && !serial));
  if (!cameraButton.hidden) {
    const cameraDialog = new CameraDialog(code => {
      handleCode(code, 'camera');
      window.scrollTo(0, 0);
    });
    cameraButton.onclick = () => cameraDialog.open();
    byId('scannerSteps').hidden = handheld;
    byId('cameraSteps').hidden = !handheld;
  }
  // Without serial ports there is no scanner to connect to or to debug.
  if (handheld && !serial) {
    ['connectionStatus', 'serialPortActivator'].forEach(id => byId(id).hidden = true);
    document.querySelector<HTMLButtonElement>('[data-screen="debugScreen"]')!.hidden = true;
  }

  // The history needs the backend, so builds without one do not offer it.
  const history = SCAN_API
    ? new HistoryView(SCAN_API.replace(/[^/]*$/, 'history.php'), row => {
      // Shown again without being saved.
      handleCode(row.raw, null);
      document.querySelector<HTMLButtonElement>('[data-screen="scanScreen"]')!.click();
    }, (list, index) => qrDialog.open(list, index), rows => sellers?.fill(rows))
    : null;
  document.querySelector<HTMLButtonElement>('[data-screen="historyScreen"]')!.hidden = !history;
  // Builds with a backend are served from the internal area, next to its list of services.
  ['servicesLink', 'servicesSeparator', 'logoutLink'].forEach(id => byId(id).hidden = !SCAN_API);

  byId('qrDialog').addEventListener('close', () => history?.refreshMarked());

  setupTabs(() => shownInvoice, screen => {
    if (screen === 'scanScreen') {
      const invoice = parseInvoiceAddress(window.location.hash);
      if (!invoice) {
        replaceAddress(shownInvoice);
      } else if (invoiceAddress(invoice) !== shownInvoice) {
        openInvoice(invoiceAddress(invoice), invoice);
      }
    }
    log.scrollToEnd();
    if (screen === 'historyScreen') {
      history?.reload();
    }
  });
  renderSetupCodes(byId('qrHelpers'), setupGroups, (code, group) => setupDialog.openCode(code, group));
  Array.prototype.forEach.call(document.querySelectorAll('[data-setup-open]'),
    (button: HTMLButtonElement) => button.onclick = () => setupDialog.open());

  byId('noticeClose').onclick = () => notice.hidden = true;
  byId('serialDebugClear').onclick = () => log.clear();

  byId<HTMLFormElement>('manualForm').onsubmit = event => {
    event.preventDefault();
    if (manualInput.value.trim()) {
      handleCode(manualInput.value, manualInput.value === exampleCode ? null : 'paste');
    }
  };
  byId('loadExample').onclick = () => {
    manualInput.value = exampleCode;
    handleCode(exampleCode, null);
  };

  resultWrapper.onclick = async event => {
    if ((event.target as HTMLElement).closest('[data-qr-open], #qrCode')) {
      qrDialog.open({ codes: () => readCodes }, currentCode);
      return;
    }
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-copy]');
    if (!button) {
      return;
    }
    try {
      await navigator.clipboard.writeText(byId(button.getAttribute('data-copy')!).textContent ?? '');
      button.textContent = 'Copied';
    } catch (error) {
      console.warn(error);
      button.textContent = 'Copy failed';
    }
  };

  if (archive) {
    // Sends whatever is left from before, and keeps trying while the server is unreachable.
    archive.flush();
    setInterval(() => archive.flush(), retryMs);
    window.addEventListener('online', () => archive.flush());
  }

  if (serial) {
    navigator.serial.addEventListener("connect", () => log.event("Device connected"));
    navigator.serial.addEventListener("disconnect", async (event) => {
      log.event("Device disconnected");
      // Release the handle so the device can be reopened once it comes back.
      if (connection.isUsing(event.target)) {
        await connection.disconnect();
        showNotice('Scanner disconnected', 'Plug the device back in and connect again.');
      }
    });
    connectButton.onclick = () => connectionState === 'connected' ? connection.disconnect() : connection.connect();
    connectButton.disabled = false;
  } else if (!handheld) {
    status.textContent = 'Serial unavailable';
    showNotice('Scanners cannot be used here', `Serial ports are not supported in this browser, or the app is not running in a secure context (localhost or HTTPS). You can still ${camera ? 'use the camera or ' : ''}paste a code below.`);
  }
};

function showArchiveStatus(status: ArchiveStatus) {
  const element = byId('archiveStatus');
  element.hidden = false;
  element.classList.toggle('archive-problem', 'pending' in status);

  if (!('pending' in status)) {
    element.textContent = status.state === 'saving' ? 'Saving…' : 'All scans saved.';
    return;
  }
  if (status.state === 'rejected') {
    element.textContent = status.reason;
    return;
  }
  element.textContent = `Not saved yet (${status.pending} waiting in this browser). ${status.reason} `;
  if (status.state === 'login') {
    // Opens in a new tab, so that the scanner stays connected in this one.
    const link = element.appendChild(document.createElement('a'));
    link.href = '/login.php';
    link.target = '_blank';
    link.textContent = 'Log in again';
  }
}

/** Merely accessing localStorage throws when the browser blocks site data. */
function localStorageOrNothing(): Pick<Storage, 'getItem' | 'setItem'> {
  try {
    return window.localStorage;
  } catch (error) {
    console.warn(error);
    const unavailable = () => { throw error; };
    return { getItem: unavailable, setItem: unavailable };
  }
}

/**
 * Wires up the navigation between the screens. Each one has its own address, such as "#history", so that reloading,
 * bookmarks and the back button work. The invoice screen, which comes first, has the address of its invoice.
 */
function setupTabs(invoiceScreenAddress: () => string, onChange: (screen: string) => void) {
  const tabs = Array.prototype.slice.call(document.querySelectorAll('[data-screen]')) as HTMLButtonElement[];
  const hashOf = (tab: HTMLButtonElement) =>
    tab === tabs[0] ? invoiceScreenAddress() : `#${tab.getAttribute('data-screen')!.replace(/Screen$/, '')}`;

  function showCurrent() {
    // Any other address, including that of a screen which is not offered here, leads to the invoice screen.
    const current = tabs.slice(1).filter(tab => !tab.hidden && hashOf(tab) === window.location.hash)[0] || tabs[0];
    tabs.forEach(tab => {
      const selected = tab === current;
      tab.setAttribute('aria-current', selected ? 'page' : 'false');
      byId(tab.getAttribute('data-screen')!).hidden = !selected;
    });
    onChange(current.getAttribute('data-screen')!);
  }

  tabs.forEach(tab => {
    tab.onclick = () => {
      const hash = hashOf(tab);
      if (hash !== window.location.hash) {
        window.history.pushState(null, '', hash || window.location.pathname + window.location.search);
      }
      showCurrent();
    };
  });
  // Also fires when the part after the "#" is edited by hand.
  window.addEventListener('popstate', showCurrent);
  showCurrent();
}
