import bwipjs from "bwip-js";
import type { SetupCode, SetupGroup } from "./setupCodes";

function create<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

export function drawSetupCode(canvas: HTMLCanvasElement, code: string, scale: number) {
  bwipjs.toCanvas(canvas, { text: code, bcid: 'qrcode', scale });
}

function renderCode({ code, label, isDefault, forThisPage, caution }: SetupCode): HTMLElement {
  const figure = create('figure', caution ? 'setup-caution' : '');
  drawSetupCode(figure.appendChild(create('canvas')), code, 4);
  const caption = figure.appendChild(create('figcaption'));
  caption.appendChild(create('strong', '', label));
  const flags = caption.appendChild(create('span', 'setup-flags'));
  const addFlag = (shown: boolean | undefined, text: string, className = '') => {
    if (shown) {
      flags.appendChild(create('span', `setup-flag ${className}`, text));
    }
  };
  addFlag(isDefault, 'default');
  addFlag(forThisPage, 'this page', 'setup-flag-page');
  addFlag(caution, 'caution', 'setup-flag-caution');
  caption.appendChild(create('code', '', code));
  return figure;
}

/** Lists every code, grouped by the setting it changes. */
export function renderSetupCodes(wrapper: HTMLElement, groups: SetupGroup[]) {
  groups.forEach(group => {
    const section = wrapper.appendChild(create(group.collapsed ? 'details' : 'section', 'setup-group'));
    section.appendChild(create(group.collapsed ? 'summary' : 'h3', '', group.title));
    if (group.note) {
      section.appendChild(create('p', 'muted', group.note));
    }
    const grid = section.appendChild(create('div', 'setup-grid'));
    group.codes.forEach(code => grid.appendChild(renderCode(code)));
  });
}
