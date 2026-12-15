import { filmDevice, layerBasis, type FilmId } from './device';
import { transfer, type FilmFrame } from './parameters';

// Leak geometry families (film/leak.wgsl). Index order is the shader code.
export const leakFamilies = ['door_seal','advance','end_of_roll','red_window','toy','bellows',
  'ejection','xray','expired'] as const;
export type LeakFamily = typeof leakFamilies[number];

// Relative layer exposure from broadband stray light at the given colour
// temperature, normalised to the stock's reference source (and to green).
export function leakColour(id: FilmId, kelvin: number) {
  const {stock} = filmDevice(id);
  const grid = Array.from({length:451},(_,i)=>(300+i)/1000);
  const a = 14387769/kelvin;
  const h = [0,1,2].map(c => layerBasis(stock,c,grid,0).weights
    .reduce((s,w,i)=>s+w*(.555/grid[i]!)**3*Math.expm1(a/555)/Math.expm1(a/(1000*grid[i]!)),0));
  return h.map(v=>v/h[1]!);
}

// Light-leak, pod-spread, aging and print parameters (vec4 rows).
// Flags in row 0 decide which passes run: a sealed body skips the leak
// dispatch entirely, so its output is unchanged bit for bit.
export function instantParameters(frame: FilmFrame) {
  const {stock, body, mono, reflection} = filmDevice(frame.id, frame.body);
  const data = new Float32Array(4*24);
  const put = (i: number, ...v: number[]) => data.set(v, 4*i);
  const k = stock.instant;
  const leak = body.leak as {family:string;strength:number;probability:number;idleS:number;kelvin:number;doseLuxS?:number;width?:number;baseSide?:number;side?:number} | undefined;
  const user = frame.leak ?? (leak ? 1 : 0);
  const family = frame.leakStyle ?? leak?.family ?? 'door_seal';
  const code = leakFamilies.indexOf(family as LeakFamily);
  if (code < 0) throw Error('Unknown light-leak style');
  // Ejection fog passes the opacifier first. Unknown bodies borrow a
  // modest aged-seal strength when the user asks for a leak.
  const opacity = family === 'ejection' ? 10**-(k?.opacifierOD ?? 7) : 1;
  const own = leak && family === leak.family ? leak.strength : family==='ejection' || code >= 7 ? 1 : 1e-4;
  const strength = user*own*opacity;
  const ageYears = Math.max(0, frame.ageYears ?? 0);
  const spreadGain = Math.max(0, frame.spread ?? 1);
  const s = k?.spread ?? {};
  const aging = k?.aging ?? {};
  const deficit = Math.min(1.6, ((s.shortfall ?? 0) + (aging.shortfall ?? 0)*ageYears)*spreadGain);
  const spreadOn = !!k && (spreadGain > 0 || ageYears > 0 || !!k.crosstalk || !!k.tone || !!k.trap);
  put(0, +(strength > 0), spreadGain, +(!!k && reflection), frame.frame);
  put(1, body.formatMm![0]!*500, body.formatMm![1]!*500, +mono, +spreadOn);
  put(2, code, strength, leak?.idleS ?? 1, leak?.probability ?? 1);
  // Light entering through the base meets the red-sensitive layer first;
  // the green layer and, behind the yellow filter, the blue layer see
  // progressively less (estimated through-pack transmissions).
  const back = mono ? 0 : leak?.baseSide ?? (['door_seal','red_window','toy','advance','end_of_roll'].includes(family) ? .6 : 0);
  const colour = strength > 0 ? leakColour(frame.id, leak?.kelvin ?? 2900).map((w,c)=>w*(1-back+back*[1,.35,.06][c]!)) : [0,0,0];
  put(3, ...colour, leak?.doseLuxS ?? .02);
  put(4, leak?.width ?? .15, leak && family === leak.family ? leak.side ?? 0 : 0);
  if (!k) return data;
  const m = k.crosstalk ?? [[1,0,0],[0,1,0],[0,0,1]];
  put(5, ...m[0]!, k.trap?.loss ?? 0);
  put(6, ...m[1]!, k.trap?.um ?? 3000);
  put(7, ...m[2]!, (s.streak ?? 0)*spreadGain);
  // Fog with age adds a uniform density. Contrast and dye loss scale net density.
  const contrast = Math.max(0, 1-(aging.contrast ?? 0)*ageYears);
  put(8, ...(k.tone ?? [1,1,1]), (aging.fog ?? 0)*ageYears);
  put(9, deficit, (s.rollerMm ?? 0)*1000, Math.min(1,(s.roller ?? 0)*spreadGain), s.spots ?? 0);
  put(10, Math.round((s.bubbles ?? 0)*spreadGain), Math.round((s.crystals ?? 0)*spreadGain));
  put(11, ...(s.unspread ?? [.12,.11,.1]));
  put(12, ...[0,1,2].map(c => contrast*Math.exp(-(aging.fade?.[c] ?? 0)*ageYears)));
  put(13, ...[0,1,2].map(c => Math.exp(-(aging.stain?.[c] ?? 0)*ageYears)));
  put(14, ...k.white, k.flare);
  const [c,mg,y,veil] = reflection ? transfer(frame.temperatureC ?? 21, frame.developmentMin ?? 15, frame.id) : [1,1,1,0];
  put(15, ...k.opacifier, veil!);
  put(16, ...(k.residual ?? [1,1,1]));
  // Transferred minimum density (positive highlights, negative toe),
  // scaled by the transfer fractions as in negative().
  put(17, ...[c!,mg!,y!].map((f,i) => f*Math.min(...stock.hd.map(row => row[mono ? 1 : i+1]!))));
  const sheet = stock.print;
  const mode = ['image','print','table'].indexOf(frame.presentation ?? 'image');
  if (sheet && mode > 0) {
    const edition = sheet.frames[frame.frameEdition ?? Object.keys(sheet.frames)[0]!];
    if (!edition) throw Error('Unknown frame edition');
    put(18, ...sheet.sizeMm.map(v=>v*500), ...sheet.offsetMm.map(v=>v*1000));
    put(19, ...edition, sheet.texture ?? .015);
    // Neutral grey card table under the same light.
    put(20, .30, .29, .27, mode);
    put(21, ...(sheet.edge ?? [.2,.18,.15]), (sheet.raggedMm ?? 0)*1000);
  }
  return data;
}
