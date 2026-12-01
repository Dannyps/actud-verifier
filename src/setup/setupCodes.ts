export type SetupCode = {
  /** The text of the code, as in the scanner's manual. */
  code: string,
  label: string,
  /** The scanner's factory setting. */
  isDefault?: boolean,
  /** The setting this page works with. */
  forThisPage?: boolean,
  /** Erases something. */
  caution?: boolean
};

export type SetupGroup = {
  title: string,
  note?: string,
  /** Rarely needed, so it starts closed. */
  collapsed?: boolean,
  codes: SetupCode[]
};

/** Codes from the manual of the HOLYHAH C70 and similar scanners. */
export const setupGroups: SetupGroup[] = [
  {
    title: 'Interface',
    note: 'This page talks to the scanner over Web Serial, so it needs Virtual serial port. USB HID types the code like a keyboard instead.',
    codes: [
      { code: '%%USB_COM', label: 'Virtual serial port', forThisPage: true },
      { code: '%%USB_HID', label: 'USB HID (keyboard)', isDefault: true },
    ]
  },
  {
    title: 'Terminator',
    note: 'Sent after each code. This page splits on CR, so CR or CR+LF both work.',
    codes: [
      { code: '$Set#Code^51', label: 'CR', isDefault: true, forThisPage: true },
      { code: '$Set#Code^52', label: 'CR+LF' },
      { code: '$Set#Code^53', label: 'Tab' },
      { code: '$Set#Code^50', label: 'No terminator' },
    ]
  },
  {
    title: 'Output encoding',
    codes: [
      { code: '$Set#Code^09', label: 'UTF-8', isDefault: true, forThisPage: true },
      { code: '$Set#Code^0A', label: 'Unicode' },
      { code: '$Set#Code^0B', label: 'GBK' },
    ]
  },
  {
    title: 'Reading mode',
    codes: [
      { code: '$Set#Code^30', label: 'Key trigger', isDefault: true },
      { code: '$Set#Code^32', label: 'Auto-induction' },
    ]
  },
  {
    title: 'Transmission mode',
    note: 'Normal sends each scan at once. Inventory stores scans in the scanner; lossless sends when there is signal and stores when there is none.',
    codes: [
      { code: '%%ALLPT-SET', label: 'Normal (instant upload)', isDefault: true, forThisPage: true },
      { code: '%%ALLMEM-SET', label: 'Inventory (store only)' },
      { code: '%%ALLAEM-SET', label: 'Lossless (upload + store)' },
    ]
  },
  {
    title: 'Stored data',
    note: 'For inventory and lossless modes. Upload beeps twice on success, three times on failure.',
    codes: [
      { code: '%%ALLMEM-SC', label: 'Upload stored data' },
      { code: '%%ALLMEM-ZS', label: 'Count stored data' },
      { code: '%%ALLMEM-QC', label: 'Clear stored data', caution: true },
    ]
  },
  {
    title: 'Sleep time',
    note: 'Scan Set sleep time first, then the time you want.',
    codes: [
      { code: '%%ALLTIMSET', label: 'Set sleep time' },
      { code: '%%ALLTIM01', label: '30 s' },
      { code: '%%ALLTIM02', label: '60 s', isDefault: true },
      { code: '%%ALLTIM03', label: '2 min' },
      { code: '%%ALLTIM04', label: '5 min' },
      { code: '%%ALLTIM05', label: '10 min' },
      { code: '%%ALLTIM06', label: '20 min' },
      { code: '%%ALL*TIDIS', label: 'No sleep' },
    ]
  },
  {
    title: 'Pairing',
    note: 'Scan, then plug the receiver in after three beeps. Three more beeps within 30 s means paired.',
    codes: [
      { code: '%%EZPair', label: 'One-click pairing' },
    ]
  },
  {
    title: 'Barcodes and inverse reading',
    codes: [
      { code: '$Set#Bars^00', label: 'Allow all barcodes' },
      { code: '$Set#Bars^03', label: 'Allow inverse reading' },
      { code: '$Set#Bars^04', label: 'Forbid inverse reading', isDefault: true },
    ]
  },
  {
    title: 'Virtual keyboard',
    note: 'Only matters in USB HID mode.',
    codes: [
      { code: '$Set#Code^0C', label: 'Standard keyboard', isDefault: true },
      { code: '$Set#Code^0D', label: 'Virtual keyboard' },
    ]
  },
  {
    title: 'Device',
    codes: [
      { code: '%%Batt', label: 'Show battery level' },
      { code: '$Set#Code^01', label: 'Software version' },
      { code: '%%Restore', label: 'Factory reset', caution: true },
    ]
  },
  {
    title: 'Keyboard language',
    note: 'Only matters in USB HID mode.',
    collapsed: true,
    codes: [
      { code: '$Set#Lang^00', label: 'United States', isDefault: true },
      { code: '$Set#Lang^01', label: 'Belgium' },
      { code: '$Set#Lang^02', label: 'Brazil' },
      { code: '$Set#Lang^03', label: 'Canada' },
      { code: '$Set#Lang^04', label: 'Croatia' },
      { code: '$Set#Lang^05', label: 'Czech Republic' },
      { code: '$Set#Lang^06', label: 'Slovakia' },
      { code: '$Set#Lang^07', label: 'Denmark' },
      { code: '$Set#Lang^08', label: 'Finland' },
      { code: '$Set#Lang^09', label: 'France' },
      { code: '$Set#Lang^0A', label: 'Germany' },
      { code: '$Set#Lang^0B', label: 'Hungary' },
      { code: '$Set#Lang^0C', label: 'Italy' },
      { code: '$Set#Lang^0D', label: 'Latin America' },
      { code: '$Set#Lang^0E', label: 'Netherlands' },
      { code: '$Set#Lang^0F', label: 'Norway' },
      { code: '$Set#Lang^10', label: 'Poland' },
      { code: '$Set#Lang^11', label: 'Portugal' },
      { code: '$Set#Lang^12', label: 'Serbia' },
      { code: '$Set#Lang^13', label: 'Slovenia' },
      { code: '$Set#Lang^14', label: 'Spain' },
      { code: '$Set#Lang^15', label: 'Sweden' },
      { code: '$Set#Lang^16', label: 'Swiss-French' },
      { code: '$Set#Lang^17', label: 'Swiss-German' },
      { code: '$Set#Lang^18', label: 'United Kingdom' },
      { code: '$Set#Lang^19', label: 'Turkey-F' },
      { code: '$Set#Lang^1A', label: 'Turkey-Q' },
      { code: '$Set#Lang^1B', label: 'Japanese' },
      { code: '$Set#Lang^1C', label: 'Romanian' },
    ]
  },
];
