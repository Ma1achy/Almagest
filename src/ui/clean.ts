/** A kept picture as it may leave this device: without the name it was given and without the device's date. The picture and its place stay. */
import { PLACE_KEY } from './album';
import { sum } from './zip';

/** Where earlier versions wrote a date or a name, at any depth. The moment of the scene is no date of the device and stays. */
const LEAVES = new Set(['when', 'date', 'capturedat', 'createdat', 'exportedat', 'savedat', 'timestamp']);
function strip(x: unknown): boolean {
  if (!x || typeof x !== 'object') return false;
  let found = false;
  for (const [k, v] of Object.entries(x)) if (LEAVES.has(k.toLowerCase()) && (typeof v === 'number' || typeof v === 'string')) { Reflect.deleteProperty(x, k); found = true; } else if (strip(v)) found = true;
  return found;
}
/** `placeInside` false: the chunk with the place goes altogether. `sure`: nothing of it is left. Only the chunk with the place is written anew; all others go over byte for byte. */
export async function clean(file: Blob, placeInside = true): Promise<{ file: Blob; sure: boolean }> {
  const as = { file, sure: false };
  try {
    const b = new Uint8Array(await file.arrayBuffer()), v = new DataView(b.buffer), parts: Uint8Array<ArrayBuffer>[] = [];
    if (b.length < 20 || v.getUint32(0) !== 0x89504e47) return as;
    let from = 0, i = 8;
    while (i < b.length) {
      if (i + 12 > b.length) return as;
      const n = v.getUint32(i), next = i + 12 + n;
      if (next > b.length) return as;
      const text = i + 8 + PLACE_KEY.length + 5;
      if (v.getUint32(i + 4) === 0x69545874 && b[i + 8 + PLACE_KEY.length] === 0 && String.fromCharCode(...b.subarray(i + 8, i + 8 + PLACE_KEY.length)) === PLACE_KEY) {
        if (!placeInside) { parts.push(b.slice(from, i)); from = i = next; continue; }
        // Compressed text was never written here; what looks so is not ours to read.
        if (text > next - 4 || b[text - 4]) return as;
        const said = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(b.subarray(text, next - 4))) as { place?: { name?: unknown } };
        let changed = strip(said);
        if (said.place && 'name' in said.place) { delete said.place.name; changed = true; }
        if (changed) {
          const json = new TextEncoder().encode(JSON.stringify(said)), head = b.subarray(i + 4, text), out = new Uint8Array(4 + head.length + json.length + 4), w = new DataView(out.buffer);
          w.setUint32(0, head.length - 4 + json.length); out.set(head, 4); out.set(json, 4 + head.length); w.setUint32(out.length - 4, sum(out.subarray(4, -4)));
          parts.push(b.slice(from, i), out); from = next;
        }
      }
      i = next;
    }
    return { file: from ? new Blob([...parts, b.slice(from)], { type: file.type || 'image/png' }) : file, sure: true };
  } catch { return as; }
}
