import { wrapIndex } from "../qr/QrDialog";
import { drawSetupCode } from "./renderSetupCodes";

/** The codes which get a scanner working with this page, in the order to scan them. */
export const quickSetupSteps = [
  {
    title: 'Factory reset',
    code: '%%Restore',
    text: 'Start here if the scanner misbehaves: it erases the current settings. Otherwise, skip this step.'
  },
  {
    title: 'Pair with the receiver',
    code: '%%EZPair',
    text: 'Unplug the receiver and scan this. After three beeps, plug it in. Three more beeps within 30 s mean it is paired.'
  },
  {
    title: 'Virtual serial port',
    code: '%%USB_COM',
    text: 'Required: this page reads the scanner as a serial port, and a factory reset turns that off.'
  },
  {
    title: 'End each code with CR',
    code: '$Set#Code^51',
    text: 'This page needs it to tell where a code ends. Then close this and select Connect scanner.'
  }
];

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

/**
 * Shows one setup code at a time, so that the scanner cannot read a neighbouring one by mistake.
 */
export class SetupDialog {
  private dialog = byId<HTMLDialogElement>('setupDialog');
  private index = 0;

  constructor() {
    byId('setupPrevious').onclick = () => this.show(this.index - 1);
    byId('setupNext').onclick = () => this.show(this.index + 1);
    byId('setupClose').onclick = () => this.dialog.close();
    this.dialog.onkeydown = event => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        this.show(this.index + (event.key === 'ArrowLeft' ? -1 : 1));
      }
    };
  }

  open() {
    this.show(0);
    this.dialog.showModal();
  }

  private show(index: number) {
    this.index = wrapIndex(index, quickSetupSteps.length);
    const step = quickSetupSteps[this.index];
    byId('setupTitle').textContent = step.title;
    byId('setupText').textContent = step.text;
    byId('setupPosition').textContent = `Step ${this.index + 1} of ${quickSetupSteps.length}`;
    const holder = byId('setupDialogCode');
    holder.textContent = '';
    drawSetupCode(holder.appendChild(document.createElement('canvas')), step.code, 8);
  }
}
