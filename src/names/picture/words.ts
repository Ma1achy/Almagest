import { broken } from '../../core/result';
import { crc } from './bits';
import { polarDecode } from './read/polar';
import { encodeLayer, ROOM, scramble, SPACE, toBytes, type LayerName } from './tile';

export interface Layers { core: Uint8Array; view?: Uint8Array; edits?: Uint8Array }
const START = 0x526f737365n;
const CHECK = { core: 40, view: 32, edits: 32 } as const;

function withCheck(bytes: Uint8Array, layer: LayerName, start: bigint): [Uint8Array, bigint] {
  const c = crc(bytes, CHECK[layer], start), n = CHECK[layer] / 8, out = new Uint8Array(bytes.length + n);
  out.set(bytes);
  for (let i = 0; i < n; i++) out[bytes.length + i] = Number(c >> BigInt(8 * (n - 1 - i)) & 255n);
  return [out, c];
}
export const coreCheck = (core: Uint8Array) => crc(core, 40, START + BigInt(core.length));
export function codeWords(l: Layers): Record<LayerName, Uint8Array> {
  if (!(ROOM.core as readonly number[]).includes(l.core.length)) broken('Core of a wrong size', RangeError);
  const [core, c] = withCheck(l.core, 'core', START + BigInt(l.core.length)), low = c & 0xffffffffn;
  const part = (layer: 'view' | 'edits') => {
    const b = l[layer] ?? new Uint8Array(ROOM[layer][0]);
    if (b.length !== ROOM[layer][0]) broken(`${layer} of a wrong size`, RangeError);
    return encodeLayer(withCheck(b, layer, low)[0], layer);
  };
  return { core: encodeLayer(core, 'core'), view: part('view'), edits: part('edits') };
}
export function decodeLayer(llr: Float32Array, layer: LayerName, core: Uint8Array | null, list: number): Uint8Array | null {
  let any = false; for (const v of llr) if (v) { any = true; break; }
  if (!any) return null;
  for (const size of ROOM[layer]) {
    const bytes = size + CHECK[layer] / 8, start = core ? coreCheck(core) & 0xffffffffn : START + BigInt(size);
    const mix = scramble(new Uint8Array(bytes * 8), layer);
    let found: Uint8Array | null = null;
    polarDecode(llr, bytes * 8, list, bits => {
      const all = toBytes(bits.map((b, i) => b ^ mix[i]!)), body = all.slice(0, size);
      if (withCheck(body, layer, start)[0].every((b, i) => b === all[i])) found = body;
      return found !== null;
    });
    if (found) return found;
  }
  return null;
}
export { SPACE };
