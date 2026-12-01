import { wrapIndex } from "../qr/QrDialog";
import { drawSetupCode } from "./renderSetupCodes";
import { SetupCode, SetupGroup, setupGroups } from "./setupCodes";

type Step = { title: string, code: string, text: string };

/** Asks the scanner to report its battery level. */
export const batteryCode = '%%Batt';

/** The codes which get a scanner working with this page, in the order to scan them. */
export const quickSetupSteps: Step[] = [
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
  private steps = quickSetupSteps;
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

  /** Walks through the quick setup. */
  open() {
    this.openSteps(quickSetupSteps);
  }

  /** Shows a single code from the list. */
  openCode({ code, label, caution }: SetupCode, group: SetupGroup) {
    const text = [caution ? 'Caution: this erases something.' : '', group.note || ''].join(' ').trim();
    this.openSteps([{ title: `${group.title}: ${label}`, code, text }]);
  }

  openBattery() {
    setupGroups.forEach(group => group.codes.filter(({ code }) => code === batteryCode)
      .forEach(code => this.openCode(code, group)));
  }

  /** Closes the dialog if it is only showing this code, once the scanner has answered it. */
  answered(code: string) {
    if (this.dialog.open && this.steps.length === 1 && this.steps[0].code === code) {
      this.dialog.close();
    }
  }

  private openSteps(steps: Step[]) {
    this.steps = steps;
    byId('setupNav').hidden = steps.length < 2;
    this.show(0);
    this.dialog.showModal();
  }

  private show(index: number) {
    this.index = wrapIndex(index, this.steps.length);
    const step = this.steps[this.index];
    byId('setupTitle').textContent = step.title;
    byId('setupText').textContent = step.text;
    byId('setupPosition').textContent = `Step ${this.index + 1} of ${this.steps.length}`;
    const holder = byId('setupDialogCode');
    holder.textContent = '';
    drawSetupCode(holder.appendChild(document.createElement('canvas')), step.code, 8);
  }
}
