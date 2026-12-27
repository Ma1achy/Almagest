export const WORLD = 4;
export const MOST_STATE = 1 << 20, MOST_WHOLE = MOST_STATE + 65536;
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export function toText(b: Uint8Array): string { let s = ''; for (let i = 0; i < b.length; i += 3) { const v = b[i]! << 16 | (b[i + 1] ?? 0) << 8 | (b[i + 2] ?? 0), n = Math.min(3, b.length - i); for (let k = 0; k <= n; k++) s += LETTERS[v >> 18 - 6 * k & 63]; } return s; }
export function fromText(s: string, maxBytes = MOST_WHOLE): Uint8Array | null {
  if (s.length % 4 === 1 || s.length > maxBytes * 4 / 3 + 4) return null;
  const out = new Uint8Array(Math.floor(s.length * 3 / 4)); let v = 0, bits = 0, at = 0;
  for (const c of s) { const x = LETTERS.indexOf(c); if (x < 0) return null; v = (v << 6 | x) & 0xffffff; bits += 6; if (bits >= 8) { bits -= 8; out[at++] = v >> bits & 255; } }
  return v & (1 << bits) - 1 ? null : out;
}
