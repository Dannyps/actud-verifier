const controlCharNames = [
  'NUL', 'SOH', 'STX', 'ETX', 'EOT', 'ENQ', 'ACK', 'BEL', 'BS', 'TAB', 'LF', 'VT', 'FF', 'CR', 'SO', 'SI',
  'DLE', 'DC1', 'DC2', 'DC3', 'DC4', 'NAK', 'SYN', 'ETB', 'CAN', 'EM', 'SUB', 'ESC', 'FS', 'GS', 'RS', 'US'
];

/**
 * Space separated, two digit, uppercase hexadecimal representation of the bytes.
 */
export function toHex(bytes: Uint8Array): string {
  return Array.prototype.map.call(bytes, (byte: number) => ('0' + byte.toString(16)).slice(-2).toUpperCase()).join(' ');
}

/**
 * Replaces control characters with a visible name, such as <CR>, so that nothing in the traffic goes unnoticed.
 */
export function toVisibleText(text: string): string {
  return text.replace(/[\x00-\x1F\x7F]/g, char => {
    const code = char.charCodeAt(0);
    return `<${code === 127 ? 'DEL' : controlCharNames[code]}>`;
  });
}
