import { filmDevice, layerBasis, type FilmId } from '../device';
import { clockExponent, developC, development, effectiveAge, type Defect, type FilmFrame } from '../parameters';
import type { Spread } from '../device';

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
export const instantRows = 36;
export function instantParameters(frame: FilmFrame) {
  const {stock, body, mono, reflection} = filmDevice(frame.id);
  const data = new Float32Array(4*instantRows);
  const put = (i: number, ...v: number[]) => data.set(v, 4*i);
  const k = stock.instant;
  const leak = body.leak as {family:string;strength:number;probability:number;idleS:number;kelvin:number;doseLuxS?:number;width?:number;baseSide?:number;side?:number} | undefined;
  const userLeak = frame.leak ?? (leak ? 1 : 0);
  const family = frame.leakStyle ?? leak?.family ?? 'door_seal';
  const code = leakFamilies.indexOf(family as LeakFamily);
  if (code < 0) throw Error('Unknown light-leak style');
  // Ejection fog passes the opacifier first. Unknown bodies borrow a
  // modest aged-seal strength when the user asks for a leak.
  const ageYears = k ? effectiveAge(frame,k) : 0;
  // Fog on ejection: the opacifier's mean transmission while development
  // runs (CHEMISTRY.md §4.6). It thins from od to min over about s
  // seconds; age thins it further. Unshielded light then fogs the print.
  const opacity = family === 'ejection' && k ? ejectionTransmission(frame) : 1;
  const own = leak && family === leak.family ? leak.strength : family==='ejection' || code >= 7 ? 1 : 1e-4;
  // Shielding the print as it ejects (frog tongue, dark slide) blocks the light.
  const shield = family === 'ejection' && k ? 1-.98*Math.min(1,Math.max(0,frame.shield ?? 0)) : 1;
  const strength = userLeak*own*opacity*shield;
  const spreadGain = Math.max(0, frame.spread ?? 1);
  // The camera's or processor's rollers override the stock's typical spread.
  const s: Spread = {...k?.spread, ...(body as {spread?: Spread}).spread};
  const user = (d: Defect) => Math.max(0, frame.defects?.[d] ?? 1)*spreadGain;
  // An uneven peel-apart pull (faster or slower than steady) streaks and skips.
  const pull = (s.pull ?? 0)*Math.abs(Math.log(Math.max(.05,frame.pullSpeed ?? 1)));
  const aging = k?.aging ?? {};
  const deficit = Math.min(1.6, ((s.shortfall ?? 0)*user('gaps') + (aging.shortfall ?? 0)*ageYears*spreadGain) + .5*pull*user('gaps'));
  const spreadOn = !!k && (reflection || spreadGain > 0 || ageYears > 0 || !!k.crosstalk || !!k.tone || !!k.trap);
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
  put(7, ...m[2]!, ((s.streak ?? 0)+pull)*user('streak'));
  // Fog with age adds a uniform density. Contrast and dye loss scale net density.
  const contrast = Math.max(0, 1-(aging.contrast ?? 0)*ageYears);
  // Heat fogs the receiver: chemical fog grows above about 24 °C.
  const heat = (k.heatFog ?? 0)*Math.max(0,developC(frame)-24);
  put(8, ...(k.tone ?? [1,1,1]), (aging.fog ?? 0)*ageYears+heat);
  put(9, deficit, (s.rollerMm ?? 0)*1000, Math.min(1,(s.roller ?? 0)*user('roller')), s.spots ?? 0);
  put(10, Math.round((s.bubbles ?? 0)*user('bubbles')), Math.round((s.crystals ?? 0)*user('crystals')));
  put(11, ...(s.unspread ?? [.12,.11,.1]));
  // Pressure lines across the spread, reagent bunched at the trap, and
  // mottling that grows as the pod dries with age.
  put(22, Math.min(1,(s.pressure ?? 0)*user('pressure')), Math.min(2,(s.blob ?? 0)*user('blob')),
    Math.min(.6,((s.mottle ?? 0)*spreadGain+(aging.mottle ?? 0)*ageYears)*Math.max(0,frame.defects?.mottle ?? 1)), 0);
  put(12, ...[0,1,2].map(c => contrast*Math.exp(-(aging.fade?.[c] ?? 0)*ageYears)));
  put(13, ...[0,1,2].map(c => Math.exp(-(aging.stain?.[c] ?? 0)*ageYears)));
  put(14, ...k.white, k.flare);
  // Development: transfer and veil are evaluated per pixel in spread() and
  // finish() from these terms, because they follow the reagent thickness.
  if (reflection) {
    const dev = development(developC(frame), frame.developmentMin, frame.id);
    put(15, ...dev.veil, dev.veilK);
    put(30, ...dev.tau, Number.isFinite(dev.t) ? dev.t : -1);
    put(31, dev.kd, dev.a, dev.delay, clockExponent);
    // Short-pulled B&W loses slope and Dmax, not Dmin (CHEMISTRY.md §4.4).
    put(32, ...dev.norm, +(mono && k.pullS !== undefined));
    const column = (i: number) => stock.hd.map(row => row[mono ? 1 : i+1]!);
    put(33, ...dev.yieldT, Math.max(...column(0))-Math.min(...column(0)));
    put(34, ...dev.halfS, dev.fast);
    put(35, dev.fastS);
  } else {
    put(30, 1, 1, 1, -1);
    put(31, 0, 0, 0, clockExponent);
    put(32, 1, 1, 1, 0);
    put(33, 1, 1, 1, 0);
  }
  put(16, ...(k.residual ?? [1,1,1]));
  // Untransferred minimum density; spread() applies the transfer.
  put(17, ...[0,1,2].map(i => Math.min(...stock.hd.map(row => row[mono ? 1 : i+1]!))));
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
    // Scanned sheet negatives: clear base, reagent-front fog, lift-off flecks
    // (more with an uneven pull), and edge notches on prints and negatives.
    const notches = (sheet.notches ?? []).slice(0,4);
    put(23, +!reflection, Math.round((sheet.liftoff ?? 0)*user('crystals')*(1+pull*10)), sheet.edgeFog ?? 0, notches.length);
    notches.forEach((n,i) => put(24+i, ['left','right','top','bottom'].indexOf(n.edge), n.atMm*1000, n.widthMm*1000,
      (n.shape === 'v' ? -1 : 1)*n.depthMm*1000));
    const code = sheet.codes;
    if (code) {
      put(28, ['left','right','top','bottom'].indexOf(code.edge), code.pitchMm*1000, code.diaMm*1000, code.rows);
      put(29, code.insetMm*1000, code.rowGapMm*1000, code.fill, 0);
    }
  }
  return data;
}

// Mean opacifier transmission over the development time a (the timing
// layer's time scale) for fog from light at ejection.
export function ejectionTransmission(frame: FilmFrame) {
  const k = filmDevice(frame.id).stock.instant!;
  const dev = development(developC(frame), undefined, frame.id);
  const loss = (k.aging?.opacifier ?? 0)*effectiveAge(frame,k);
  const od = Math.max(0, (k.opacifierOD ?? 7)-loss), low = Math.max(0, Math.min(od, (k.opacifierMinOD ?? od)-loss));
  const scale = k.opacifierS ?? Infinity, n = 64;
  let sum = 0;
  for (let i=0;i<n;i++) {
    const t = (i+.5)/n*dev.a;
    sum += 10**-(low+(od-low)/(1+(t/scale)**6));
  }
  return sum/n;
}
