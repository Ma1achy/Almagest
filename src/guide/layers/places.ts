/**
 * What is worth going to see on one world. Each finder looks through the maps for the best of one kind of place and gives its measure; a table
 * of what 600 other worlds have (norms.json, made by tools/guide/norms.ts) says how unusual that measure is. Few are kept, and no two of a kind.
 */
import { child, uniform, type Name } from '../../photometric/census/chance';
import { log } from '../../universe/det';
import { THEMES, SIDES } from '../text/places';
import type { World } from '../shapes';
import { fact, type Fact, type Guide, type Page, VERSION } from '../record';
import { giantOf, groundOf, latOf, lonOf, type Ground, type Spot } from '../standin/land';
import { solid, type State } from '../standin/world';
import norms from './norms.json';

export interface Found extends Spot { kind: PlaceKind; family: Family; /** What it is judged by. */ measure: number; facts: Fact[]; /** Metres. */ size: number; doing?: { doing: string; say: string } }
export type Family = 'falling water' | 'still water' | 'height' | 'depth' | 'scar' | 'fire' | 'ice' | 'shore' | 'sand' | 'rock' | 'air' | 'light' | 'warmth' | 'far off' | 'sky';
/** What each is called in a page's title; a map name goes before it. The order is stored nowhere, but names follow it: add at the end. */
export const NOUN = { fall: 'Falls', peak: 'Peak', oldcrater: 'Ring', bigcrater: 'Basin', drowned: 'Atoll', sunken: 'Deep', river: 'River', shore: 'Coast', island: 'Island', shutlake: 'Pan', icefoot: 'Ice Cliffs', dunes: 'Sands', arch: 'Arch', fire: 'Mountain', firelake: 'Cauldron', storm: 'Storm', everlit: 'Lamp', neverlit: 'Shade', noon: 'Zenith', dusk: 'Edge', wettest: 'Rains', hottest: 'Hearth', coldest: 'Ice House', meeting: 'Watersmeet', farland: 'Heartland', scarp: 'Wall', overhead: 'Watch', lake: 'Lake', half: 'Sill', lonepeak: 'Tower', neck: 'Neck', newcrater: 'Splash', nest: 'Rings', rift: 'Rift', thickice: 'Dome', thaw: 'Thaw', curtain: 'Curtain', plume: 'Fountains' } as const;
export type PlaceKind = keyof typeof NOUN;
export const WHAT: Record<PlaceKind, string> = { fall: 'waterfall', peak: 'highest peak', oldcrater: 'oldest crater', bigcrater: 'great basin', drowned: 'drowned crater', sunken: 'sunken land', river: 'longest river', shore: 'broken shore', island: 'lone island', shutlake: 'shut lake', icefoot: 'ice cliff', dunes: 'sand sea', arch: 'stone arch', fire: 'fire mountain', firelake: 'lava lake', storm: 'standing storm', everlit: 'sunlit peak', neverlit: 'dark hollow', noon: 'place of noon', dusk: 'line of dusk', wettest: 'rain slope', hottest: 'hottest ground', coldest: 'coldest ground', meeting: 'meeting of rivers', farland: 'inland heart', scarp: 'great wall', overhead: 'place under the planet', lake: 'great lake', half: 'place of the half planet', lonepeak: 'lone mountain', neck: 'neck of land', newcrater: 'youngest crater', nest: 'crater in a crater', rift: 'deepest rift', thickice: 'ice dome', thaw: 'only thawed ground', curtain: 'edge of the rain', plume: 'ice fountain' };

type Norm = { /** Share of worlds with ground that have one. */ has: number; /** Its measure at each tenth, among those. */ at: number[] };
/** 0 to 1: how far out this is among other worlds: half for having it at all, half for its measure. */
export function unusual(kind: string, measure: number): number {
  const n = (norms as Record<string, Norm>)[kind]; if (!n) return 0.5;
  let k = 0; while (k < n.at.length && measure > n.at[k]!) k++;
  const lo = n.at[k - 1] ?? 0, hi = n.at[k] ?? lo, part = k === n.at.length || k === 0 || hi === lo ? 0 : (measure - lo) / (hi - lo), rank = Math.min(1, Math.max(0, (k - 1 + part) / (n.at.length - 1)));
  // Every moon has a place under its planet, so having one is nothing; only its width counts.
  return 0.45 * (kind === 'overhead' ? 0 : 1 - n.has) + 0.55 * rank * rank;
}
export interface Sky { /** For a moon: its world, and how wide that stands in the sky, degrees. */ over?: { name: string; deg: number } }

/** Everything there is, each the best of its kind; `pick` keeps few. */
export function candidates(s: State, sky: Sky = {}, g: Ground = groundOf(s)): Found[] {
  const { w, h, height, water, flow, down, fall, warm, rain, ice } = g, N = w * h, out: Found[] = [];
  const at = (i: number): Spot => ({ lat: Math.round(10 * latOf(g, i)) / 10, lon: Math.round(10 * lonOf(g, i)) / 10 });
  const add = (kind: PlaceKind, family: Family, where: Spot, measure: number, size: number, facts: Fact[], doing?: Found['doing']) => out.push({ kind, family, ...where, measure, size, facts, ...(doing && { doing }) });
  const best = (v: (i: number) => number, from = 0) => { let k = -1, top = from; for (let i = 0; i < N; i++) { const x = v(i); if (x > top) { top = x; k = i; } } return k; };
  const wide = (i: number) => Math.max(0.05, Math.sqrt(1 - (latOf(g, i) / 90) ** 2 * 0.98)), land = (i: number) => water[i] === 0, near = (i: number) => { const x = i % w, y = Math.floor(i / w), o: number[] = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && y + dy >= 0 && y + dy < h) o.push((y + dy) * w + (x + dx + w) % w); return o; };
  const sea = s.sea > 0, mild = (i: number) => fact('there-warm', { c: warm[i]!, hours: s.day }, Math.min(1, Math.abs(warm[i]! - s.t) / 60), 'infrared');
  let k = best(i => fall[i]!, 25);
  if (k >= 0) { const m = fall[k]!, sec = Math.sqrt(2 * m / s.g); add('fall', 'falling water', at(k), m, m, [fact('fall-high', { m }, unusual('fall', m), 'plain', { key: 'steps-down', v: { step: Math.max(m, height[k]! - Math.max(0, height[down[k]!]!)) } }), fact('fall-time', { s: sec, there: Math.sqrt(2 * m / 9.81) }, 0.2 + 0.6 * Math.min(1, Math.abs(s.g - 9.81) / 6), 'motion', { key: 'pull', v: { g: s.g } }), fact('carries', { m3: flow[k]! }, 0.35, 'measure'), fact('fall-count', {}, 0.3), mild(k)]); }
  k = best(i => land(i) ? height[i]! : 0, 800);
  if (k >= 0) { const m = height[k]!; add('peak', 'height', at(k), m, m, [fact('peak-high', { m, sea: sea ? 1 : 0 }, unusual('peak', m)), fact('peak-view', { km: Math.sqrt(2 * s.radius * m / 1000) }, 0.5), fact('peak-top', { c: warm[k]!, ice: ice[k]! > 1 ? 1 : 0 }, 0.3, 'infrared'), fact('peak-pull', { g: s.g }, off(s.g), 'scale', { key: 'pull', v: { g: s.g } }), fact('fall-off', { m: m - Math.min(...near(k).map(j => height[j]!)), km: g.cell }, 0.3, 'near')]); }
  const dry = g.craters.filter(c => land(cell(g, c)));
  const old = dry.filter(c => c.size > 20).sort((a, b) => b.age - a.age)[0];
  if (old) add('oldcrater', 'scar', old, old.age, old.size * 1000, [fact('crater-old', { gyr: old.age }, unusual('oldcrater', old.age), 'plain', s.rain < 0.05 ? { key: 'no-rain', v: {} } : undefined), fact('crater-wide', { km: old.size }, 0.35, 'scale'), fact('crater-deep', { m: old.depth }, 0.3, 'near'), fact('ground-age', { gyr: s.age }, 0.2, 'measure')]);
  const big = dry.filter(c => c.size > 150 && c !== old).sort((a, b) => b.size - a.size)[0];
  if (big) add('bigcrater', 'scar', big, big.size / s.radius, big.size * 1000, [fact('basin-share', { km: big.size, times: Math.PI * 2 * s.radius / big.size }, unusual('bigcrater', big.size / s.radius)), ...(big.size / 2 > Math.sqrt(2 * s.radius * (big.depth * 0.25 + 2) / 1000) ? [fact('rim-hidden', {}, 0.25)] : []), fact('crater-deep', { m: big.depth }, 0.35, 'near'), fact('crater-age', { gyr: big.age }, 0.3, 'measure')]);
  const wet = g.craters.filter(c => c.size > 60 && water[cell(g, c)] && height[cell(g, c)]! > -2600).sort((a, b) => b.size - a.size)[0];
  if (wet) add('drowned', 'shore', wet, wet.size, wet.size * 1000, [fact('ring-drowned', { km: wet.size }, unusual('drowned', wet.size)), fact('crater-age', { gyr: wet.age }, 0.35, 'measure'), fact('water-deep', { m: -height[cell(g, wet)]! }, 0.3, 'sound')]);
  if (s.sea > 0.03) { k = best(i => land(i) ? 1e4 - height[i]! : 0, 1e4 + 120); if (k >= 0) { const m = -height[k]!; add('sunken', 'depth', at(k), m, g.cell * 1000, [fact('below-sea', { m }, unusual('sunken', m)), mild(k), fact('rain-there', { mm: rain[k]! * 1000 }, 0.3, 'measure')]); } }
  if (sea && s.rain > 0) {
    // Longest way down to the sea, from the mouths with most water.
    const up = new Float64Array(N), order = Array.from({ length: N }, (_, i) => i).filter(i => land(i) && flow[i]! > 20).sort((a, b) => flow[a]! - flow[b]!); let mouth = -1;
    for (const i of order) { const l = up[i]! + g.cell * (0.4 + 0.6 * wide(i)), d = down[i]!; if (d < 0) continue; if (water[d]) { if (mouth < 0 || l > up[mouth]!) { up[i] = l; mouth = i; } } else if (l > up[d]!) up[d] = l; }
    if (mouth >= 0 && up[mouth]! > 1.5 * g.cell) { const km = up[mouth]! * 1.35; add('river', 'falling water', at(mouth), km, 2000, [fact('river-long', { km }, unusual('river', km)), fact('carries', { m3: flow[mouth]! }, 0.45, 'measure'), fact('river-ends', { sea: water[down[mouth]!] === 1 ? 1 : 0 }, 0.2, 'near')]); }
    k = best(i => { if (!land(i)) return 0; const a = near(i).filter(j => down[j] === i && land(j)).map(j => flow[j]!).sort((x, y) => y - x); return a[1] ?? 0; }, 200);
    if (k >= 0) { const a = near(k).filter(j => down[j] === k && land(j)).map(j => flow[j]!).sort((x, y) => y - x); add('meeting', 'falling water', at(k), a[1]!, 4000, [fact('rivers-meet', { a: a[0]!, b: a[1]! }, unusual('meeting', a[1]!)), fact('meet-share', { share: a[1]! / (a[0]! + a[1]!) }, 0.35, 'measure'), mild(k)]); }
    k = best(i => land(i) && down[i] === -1 && height[i]! > 0 ? flow[i]! : 0, 5);
    if (k >= 0) add('shutlake', 'still water', at(k), flow[k]!, 6000, [fact('no-way-out', {}, unusual('shutlake', flow[k]!)), fact('carries-in', { m3: flow[k]! }, 0.3, 'measure'), mild(k)]);
    let run = 0, top = 0, mid = -1; const done = new Uint8Array(N);
    for (let i = 0; i < N; i++) if (water[i] === 2 && !done[i]) { const q = [i]; done[i] = 1; run = 0; for (let a = 0; a < q.length; a++) { run += g.cell * g.cell * wide(q[a]!); for (const j of near(q[a]!)) if (water[j] === 2 && !done[j]) { done[j] = 1; q.push(j); } } if (run > top) { top = run; mid = q[q.length >> 1]!; } }
    if (mid >= 0) add('lake', 'still water', at(mid), top, Math.sqrt(top) * 1000, [fact('lake-wide', { km2: top }, unusual('lake', top)), fact('lake-high', { m: height[mid]! }, 0.3, 'measure'), mild(mid)]);
  }
  if (sea && s.sea < 0.95) {
    k = best(i => { if (!land(i)) return 0; const x = i % w, y = Math.floor(i / w); let n = 0; for (let dy = -3; dy <= 3; dy++) for (let dx = -4; dx <= 4; dx++) { const Y = y + dy; if (Y < 1 || Y >= h - 1) return 0; const j = Y * w + (x + dx + w) % w; if (land(j) && (water[Y * w + (x + dx + 1 + w) % w] === 1 || water[(Y + 1) * w + (x + dx + w) % w] === 1)) n++; } return n; }, 11);
    if (k >= 0) { const x = k % w, y = Math.floor(k / w); let n = 0, l = 0; for (let dy = -3; dy <= 3; dy++) for (let dx = -4; dx <= 4; dx++) { const j = (y + dy) * w + (x + dx + w) % w; if (land(j)) { l++; if (water[(y + dy) * w + (x + dx + 1 + w) % w] === 1 || water[(y + dy + 1) * w + (x + dx + w) % w] === 1) n++; } } add('shore', 'shore', at(k), n, 7 * g.cell * 1000, [fact('shore-broken', { km: 7 * g.cell, share: l / 63 }, unusual('shore', n)), mild(k), ...(s.locked && !s.moons ? [] : [fact('shore-moons', { n: s.moons }, 0.2, 'motion')])]); }
    // Islands of a few cells and their distance to other land.
    const mark = new Int32Array(N).fill(-1), sizes: number[][] = [];
    for (let i = 0; i < N; i++) if (land(i) && mark[i] === -1 && Math.abs(latOf(g, i)) < 75) { const q = [i]; mark[i] = sizes.length; for (let a = 0; a < q.length; a++) for (const j of near(q[a]!)) if (land(j) && mark[j] === -1) { mark[j] = sizes.length; q.push(j); } sizes.push(q); }
    let lone = -1, far = 0;
    sizes.forEach((q, id) => { if (q.length > 4) return; const i = q[0]!, x = i % w, y = Math.floor(i / w); let r = 1; ring: for (; r < 24; r++) for (let d = -r; d <= r; d++) for (const [dx, dy] of [[d, -r], [d, r], [-r, d], [r, d]] as const) { const Y = y + dy; if (Y < 0 || Y >= h) continue; const j = Y * w + (x + Math.round(dx / Math.max(0.3, wide(i))) + 4 * w) % w; if (land(j) && mark[j] !== id) break ring; } if (r > far) { far = r; lone = i; } });
    if (lone >= 0 && far > 2) { const km = far * g.cell; add('island', 'far off', at(lone), km, g.cell * 600, [fact('island-lone', { km }, unusual('island', km)), fact('island-high', { m: height[lone]! }, 0.25, 'scale'), mild(lone)]); }
    // Middle of the land: rings outward from the shore.
    const dist = new Int32Array(N).fill(-1), q: number[] = []; for (let i = 0; i < N; i++) if (water[i] === 1) { dist[i] = 0; q.push(i); } for (let a = 0; a < q.length; a++) for (const j of near(q[a]!)) if (dist[j] === -1) { dist[j] = dist[q[a]!]! + 1; q.push(j); }
    k = best(i => Math.abs(latOf(g, i)) < 65 ? dist[i]! : 0, 5); if (k >= 0) { const km = dist[k]! * g.cell; add('farland', 'far off', at(k), km, 30000, [fact('sea-far', { km }, unusual('farland', km)), fact('rain-there', { mm: rain[k]! * 1000 }, 0.3, 'measure'), mild(k)]); }
    k = best(i => ice[i]! > 60 && land(i) && near(i).some(j => water[j] === 1 && ice[j]! < 25) ? ice[i]! : 0, 60);
    if (k >= 0) { const m = Math.min(260, ice[k]! * 0.12); add('icefoot', 'ice', at(k), m, m, [fact('ice-ends', { m }, unusual('icefoot', m)), fact('ice-thick', { m: ice[k]! }, 0.35, 'radio'), fact('ice-falls', {}, 0.3, 'motion')]); }
  }
  k = best(i => ice[i]! > 0 && land(i) ? 0 : land(i) && s.p > 0.02 && s.wind > 3 && rain[i]! < 0.09 && height[i]! < 1500 ? near(i).filter(j => land(j) && rain[j]! < 0.09 && height[j]! < 1500 && ice[j]! <= 0).length + 1 - Math.abs(height[i]!) / 1e5 : 0, 8);
  if (k >= 0 && s.t < 350) { let n = 0; for (let i = 0; i < N; i++) if (land(i) && rain[i]! < 0.09 && height[i]! < 1500 && ice[i]! <= 0) n += wide(i); const km2 = n * g.cell * g.cell * 0.35, tall = Math.min(420, 28 * s.wind * 9.81 / s.g / 2); add('dunes', 'sand', at(k), tall, tall, [fact('dunes-high', { m: tall }, unusual('dunes', tall), 'plain', { key: 'wind', v: { ms: s.wind } }), fact('dunes-wide', { km2 }, 0.3, 'near'), fact('dunes-walk', { m: Math.max(0.2, 60 * s.wind / Math.max(8, tall)) }, 0.45, 'motion'), mild(k)]); }
  const a = [...g.arches].sort((x, y) => y.span - x.span)[0];
  if (a) add('arch', 'rock', a, a.span, a.span, [fact('arch-span', { m: a.span, high: a.high }, unusual('arch', a.span), 'plain', { key: `cut-${a.by}`, v: {} }), fact('arch-light', {}, 0.25, 'near'), fact('arch-pull', { g: s.g }, off(s.g), 'measure')]);
  const v = [...g.vents].filter(x => land(cell(g, x))).sort((x, y) => y.rise - x.rise), hot = v.find(x => x.lava && x.every === 0), cone = v.find(x => x !== hot);
  if (hot && s.t >= -60) add('firelake', 'fire', hot, hot.rise, 700, [fact('lava-open', {}, unusual('firelake', hot.rise)), fact('lava-glow', {}, 0.5, 'night'), fact('fire-high', { m: hot.rise }, 0.3, 'scale'), fact('lava-crust', {}, 0.35, 'infrared')], { doing: 'fountain', say: 'throwing up fire' });
  if (cone && cone.rise > 600 && s.t < -60) add('plume', 'fire', cone, cone.rise, cone.rise, [fact('ice-fountain', {}, unusual('plume', cone.rise)), fact('plume-warm', { c: s.t }, 0.5, 'infrared'), fact('fire-high', { m: cone.rise }, 0.3, 'scale')], { doing: 'fountain', say: 'throwing up vapour' });
  else if (cone && cone.rise > 600) add('fire', 'fire', cone, cone.rise, cone.rise, [fact('fire-high', { m: cone.rise }, unusual('fire', cone.rise)), cone.every ? fact('fire-every', { years: cone.every }, 0.4, 'measure') : fact('fire-always', {}, 0.7, 'motion'), fact('fire-many', { n: v.length }, v.length > 12 ? 0.6 : 0.25, 'infrared')], { doing: 'eruption', say: 'breaking out' });
  const st = [...g.storms].sort((x, y) => y.years - x.years)[0]; if (st) out.push(stormOf(st, s));
  if (solid(s) && !s.locked && s.tilt < 6 && s.p < 0.05) {
    k = best(i => Math.abs(latOf(g, i)) > 84 ? height[i]! + 1e5 : 0); if (k >= 0) add('everlit', 'light', at(k), 90 - s.tilt, 3000, [fact('always-lit', { tilt: s.tilt }, unusual('everlit', 90 - s.tilt), 'motion', { key: 'upright', v: { tilt: s.tilt } }), fact('pole-near', {}, 0.3), fact('peak-high', { m: Math.max(100, height[k]!), sea: 0 }, 0.2, 'scale')]);
    k = best(i => Math.abs(latOf(g, i)) > 80 ? 1e5 - height[i]! : 0); if (k >= 0) add('neverlit', 'light', at(k), 90 - s.tilt, 20000, [fact('never-lit', {}, unusual('neverlit', 90 - s.tilt), 'plain', { key: 'upright', v: { tilt: s.tilt } }), fact('cold-trap', { c: -248 + 0.12 * (s.t + 273) }, 0.7, 'infrared')]);
  }
  if (s.locked) {
    const o = Math.floor(h / 2) * w + w / 2; add('noon', 'light', { lat: 0, lon: 0 }, 1, 50000, [fact('sun-stands', {}, unusual('noon', 1), 'motion', { key: 'one-face', v: {} }), fact('no-shadow', {}, 0.5), mild(o)]);
    k = best(i => land(i) && Math.abs(Math.abs(lonOf(g, i)) - 90) < 4 && Math.abs(latOf(g, i)) < 55 ? height[i]! + 1e5 : 0); if (k >= 0) add('dusk', 'sky', at(k), 1, 20000, [fact('sun-sets-never', {}, unusual('dusk', 1), 'plain', { key: 'one-face', v: {} }), fact('two-sides', { hot: Math.max(...warm), cold: Math.min(...warm) }, 0.5, 'infrared'), fact('long-shadows', {}, 0.3, 'near')]);
  }
  if (s.rain > 0) { k = best(i => land(i) && warm[i]! > 2 ? rain[i]! : 0, 1.5); if (k >= 0) add('wettest', 'air', at(k), rain[k]!, 20000, [fact('rain-much', { m: rain[k]!, times: rain[k]! / s.rain }, unusual('wettest', rain[k]!), 'plain', near(k).some(j => height[k]! - height[j]! > 500) ? { key: 'slope-lifts', v: {} } : undefined), fact('rain-smooth', {}, 0.25, 'radio'), mild(k)]); }
  if (solid(s) && s.p > 0.02) { k = best(i => land(i) ? warm[i]! + 500 : 0); const c = best(i => land(i) ? 500 - warm[i]! : 0); if (k >= 0) add('hottest', 'warmth', at(k), warm[k]! - s.t, 20000, [fact('hot-there', { c: warm[k]!, over: warm[k]! - s.t }, unusual('hottest', warm[k]! - s.t), 'infrared'), fact('hot-look', { m: height[k]! }, 0.2), fact('hot-hand', { c: warm[k]! }, 0.35), fact('rain-there', { mm: rain[k]! * 1000 }, 0.2, 'measure')]); if (c >= 0) add('coldest', 'warmth', at(c), s.t - warm[c]!, 20000, [fact('cold-there', { c: warm[c]!, under: s.t - warm[c]! }, unusual('coldest', s.t - warm[c]!), 'infrared'), fact('cold-look', { c: warm[c]!, m: Math.max(0, height[c]!), ice: ice[c]! > 1 ? ice[c]! : 0 }, 0.25), ...(warm[c]! < -38 ? [fact('cold-frost', { c: warm[c]! }, 0.45)] : [])]); }
  k = best(i => land(i) ? Math.max(...near(i).filter(land).map(j => height[i]! - height[j]!), 0) : 0, 1800);
  if (k >= 0) { const m = Math.max(...near(k).filter(land).map(j => height[k]! - height[j]!)); add('scarp', 'height', at(k), m, m, [fact('wall-drop', { m }, unusual('scarp', m)), ...(s.p < 0.02 ? [fact('wall-fall', { s: Math.sqrt(2 * m / s.g), g: s.g }, 0.3)] : []), fact('wall-warm', { c: m * 6.5e-3 * s.g / 9.81 * Math.min(1, s.p + 0.3) }, 0.3, 'infrared'), fact('wall-layers', {}, 0.2, 'near')]); }
  // Things of the lie of the land that a map shows at a glance.
  if (solid(s)) {
    const ring = (i: number, r: number) => { const x = i % w, y = Math.floor(i / w), o: number[] = []; if (y < r || y >= h - r) return o; for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, r], [r, -r], [-r, -r]] as const) o.push((y + dy) * w + (x + dx + w) % w); return o; };
    k = best(i => { if (!land(i)) return 0; const o = ring(i, 3).map(j => height[j]!); if (!o.length) return 0; const top = Math.max(...o), low = Math.min(...o); return top - low < 0.3 * (height[i]! - top) ? height[i]! - top : 0; }, 1200);
    if (k >= 0) { const m = height[k]! - Math.max(...ring(k, 3).map(j => height[j]!)); add('lonepeak', 'height', at(k), m, m, [fact('stands-alone', { m, km: 3 * g.cell }, unusual('lonepeak', m)), fact('peak-view', { km: Math.sqrt(2 * s.radius * m / 1000) }, 0.45), mild(k)]); }
    k = best(i => { const x = i % w, y = Math.floor(i / w); if (!land(i) || y < 6 || y >= h - 6) return 0; const e = height[i]!, d = Math.max(Math.min(height[y * w + (x + 1) % w]!, height[y * w + (x + w - 1) % w]!), Math.min(height[i - w]!, height[i + w]!)) - e; return d; }, 1500);
    if (k >= 0) { const x = k % w, y = Math.floor(k / w), m = Math.max(Math.min(height[y * w + (x + 1) % w]!, height[y * w + (x + w - 1) % w]!), Math.min(height[k - w]!, height[k + w]!)) - height[k]!; add('rift', 'height', at(k), m, m, [fact('rift-deep', { m }, unusual('rift', m)), ...(s.p < 0.02 ? [fact('wall-fall', { s: Math.sqrt(2 * m / s.g), g: s.g }, 0.3)] : []), fact('wall-layers', {}, 0.2, 'near'), mild(k)]); }
    if (sea) { k = best(i => { const x = i % w, y = Math.floor(i / w); if (!land(i) || y < 3 || y >= h - 3) return 0; const wt = (dx: number, dy: number) => water[(y + dy) * w + (x + dx + w) % w] === 1, la = (dx: number, dy: number) => land((y + dy) * w + (x + dx + w) % w); return wt(1, 0) && wt(-1, 0) && wt(2, 0) && wt(-2, 0) && la(0, 1) && la(0, -1) && la(0, 2) && la(0, -2) || wt(0, 1) && wt(0, -1) && wt(0, 2) && wt(0, -2) && la(1, 0) && la(-1, 0) && la(2, 0) && la(-2, 0) ? 1 + Math.max(0, height[i]!) / 1e5 : 0; }); if (k >= 0) add('neck', 'shore', at(k), 1, g.cell * 500, [fact('two-seas', {}, 0.55), fact('neck-high', { m: Math.max(1, height[k]!) }, 0.3, 'scale'), mild(k)]); }
    const fresh = dry.filter(c => c.size > 12 && c.age < 0.35).sort((x, y) => x.age - y.age)[0]; if (fresh) add('newcrater', 'scar', fresh, 1 / fresh.age, fresh.size * 1000, [fact('crater-new', { gyr: fresh.age, km: fresh.size }, unusual('newcrater', 1 / fresh.age)), fact('rays', {}, 0.45), fact('crater-deep', { m: fresh.depth }, 0.3, 'near')]);
    let nest: [typeof dry[number], typeof dry[number]] | null = null; for (const a of dry) for (const b of dry) if (a.size > 60 && b.size < a.size * 0.5 && b.age < a.age && b.size > 12) { const dy = (a.lat - b.lat) / 180 * Math.PI * s.radius, dx = ((a.lon - b.lon + 540) % 360 - 180) / 180 * Math.PI * s.radius * wide(cell(g, a)); if (dx * dx + dy * dy < (0.3 * a.size) ** 2 && (!nest || a.size > nest[0].size)) nest = [a, b]; }
    if (nest) add('nest', 'scar', nest[0], nest[0].size, nest[0].size * 1000, [fact('two-blows', { big: nest[0].size, small: nest[1].size }, unusual('nest', nest[0].size)), fact('blows-apart', { gyr: nest[0].age - nest[1].age }, 0.45, 'measure'), fact('crater-deep', { m: nest[1].depth }, 0.25, 'near')]);
    // A dome needs air that brings snow, and must stand out from the rest of the ice.
    let iced = 0, cells = 0; for (let i = 0; i < N; i++) if (land(i)) { iced += ice[i]!; cells++; }
    k = s.p > 0.02 && s.rain > 0 ? best(i => land(i) ? ice[i]! : 0, Math.max(600, 1.7 * iced / Math.max(1, cells))) : -1; if (k >= 0) add('thickice', 'ice', at(k), ice[k]!, 30000, [fact('ice-dome', { m: ice[k]! }, unusual('thickice', ice[k]!), 'radio'), fact('ice-plain', {}, 0.25), mild(k)]);
    if (s.p > 0.02 && s.t < 0) { let n = 0, all = 0, top = -999; k = -1; for (let i = 0; i < N; i++) if (land(i)) { all += wide(i); if (warm[i]! > 0) { n += wide(i); if (warm[i]! > top) { top = warm[i]!; k = i; } } } if (k >= 0 && n / all < 0.06) add('thaw', 'warmth', at(k), 1 - n / all, g.cell * 1000, [fact('only-thaw', { c: warm[k]!, share: n / all }, 0.85), fact('rain-there', { mm: rain[k]! * 1000 }, 0.3, 'measure'), mild(k)]); }
    if (s.rain > 0.2) { const next = (i: number) => near(i).filter(j => land(j) && rain[j]! > 0.01).map(j => rain[i]! / rain[j]!); k = best(i => land(i) && rain[i]! > 0.4 && warm[i]! > 0 ? Math.max(0, ...next(i)) : 0, 6); if (k >= 0) { const q = Math.max(...next(k)); add('curtain', 'air', at(k), q, g.cell * 1000, [fact('rain-stops', { times: q, m: rain[k]! }, unusual('curtain', q), 'measure'), fact('green-brown', {}, 0.4), mild(k)]); } }
  }
  if (sky.over && solid(s) && uniform(child(s.name, 7300), 1) < 0.5) { const e = uniform(child(s.name, 7300), 2) < 0.5 ? -90 : 90; k = best(i => Math.abs(lonOf(g, i) - e) < 3 && Math.abs(latOf(g, i)) < 40 && land(i) ? height[i]! + 1e5 : 0); if (k >= 0) add('half', 'sky', at(k), sky.over.deg, 5000, [fact('planet-half', { world: sky.over.name, times: sky.over.deg / 0.533 }, 0.3 + unusual('overhead', sky.over.deg)), fact('planet-turns', { world: sky.over.name }, 0.4, 'motion')]); }
  else if (sky.over && solid(s)) add('overhead', 'sky', { lat: 0, lon: 0 }, sky.over.deg, 5000, [fact('planet-stands', { world: sky.over.name, times: sky.over.deg / 0.533 }, unusual('overhead', sky.over.deg), 'plain', { key: 'near-tide', v: { world: sky.over.name } }), fact('planet-turns', { world: sky.over.name }, 0.4, 'motion'), fact('eclipse-noon', { world: sky.over.name }, 0.5, 'near')], { doing: 'eclipse', say: 'with the sun behind the planet' });
  return out;
}
const cell = (g: Ground, s: Spot) => Math.min(g.h - 1, Math.max(0, Math.floor((90 - s.lat) / 180 * g.h))) * g.w + (Math.floor((s.lon + 180) / 360 * g.w) % g.w + g.w) % g.w;
const off = (g: number) => Math.min(1, Math.abs(log(g / 9.81)) / log(3));
const stormOf = (st: Ground['storms'][number], s: State): Found => ({ kind: 'storm', family: 'air', lat: Math.round(st.lat), lon: Math.round(st.lon), measure: st.size / s.radius, size: st.size * 1000, facts: [fact('storm-old', { years: st.years }, unusual('storm', st.size / s.radius), 'measure'), fact('storm-wide', { km: st.size, earths: st.size / 12742 }, 0.5), fact('storm-wind', { ms: st.wind }, off(9.81 * st.wind / 60), 'motion'), ...(s.locked ? [fact('storm-noon', {}, 0.6, 'plain', { key: 'one-face', v: {} })] : [])] });

const KINDS = Object.keys(NOUN) as PlaceKind[];
/** Few and different: the most unusual first, one of a family, no closer than a tenth of the way round. Dull worlds get fewer, never padding. */
export function pick(all: readonly Found[], seed: Name, most = 7, least = 1, floor = 0.33): Found[] {
  const score = (f: Found) => Math.max(...f.facts.map(q => q.odd * (q.needs === 'plain' ? 1 : 0.8)));
  const order = all.map(f => ({ f, v: 0.75 * unusual(f.kind, f.measure) + 0.25 * score(f) + 0.09 * uniform(seed, 7350 + KINDS.indexOf(f.kind)) })).sort((a, b) => b.v - a.v || (a.f.kind < b.f.kind ? -1 : 1)), out: Found[] = [];
  for (const { f, v } of order) {
    if (out.length >= most || v < floor && out.length >= least) break;
    if (out.some(o => o.family === f.family || Math.abs(o.lat - f.lat) < 9 && Math.abs((o.lon - f.lon + 540) % 360 - 180) < 12)) continue;
    out.push(f);
  }
  return out;
}

/** Things of the sky and weather that happen, from the state alone. */
export function events(s: State): Omit<Page, 'id' | 'name' | 'seed' | 'layer' | 'truth'>[] {
  const E: Omit<Page, 'id' | 'name' | 'seed' | 'layer' | 'truth'>[] = [], ev = (kind: string, across: number, facts: Fact[], hints: string[], doing?: string) => E.push({ kind, group: 'Sky and weather', facts, rule: { across, ...(doing && { doing }) }, hints }), ground = solid(s);
  if (s.locked && ground) ev('long night', 0.2, [fact('night-half', {}, 0.6, 'plain', { key: 'one-face', v: {} }), fact('night-stars', { days: s.year }, 0.3, 'night'), s.p > 0.05 ? fact('night-warm', { c: Math.max(-268, s.t - 30), bar: s.p }, 0.3, 'infrared') : fact('night-bare', {}, 0.3, 'infrared')], ['Something on the night side.']);
  if (!s.locked && s.tilt > 14 && ground) ev('polar night', 0.2, [fact('dark-winter', { days: s.year / 2, lat: 90 - s.tilt }, s.tilt > 40 ? 0.7 : 0.3, 'plain', { key: 'leans', v: { tilt: s.tilt } }), fact('light-summer', {}, 0.3, 'motion')], ['Go to a pole in its winter.'], 'polar night');
  if (s.suns > 1 && ground) ev('double dusk', 0.05, [fact('two-suns-set', {}, 0.7), fact('two-shadows', {}, 0.6, 'near')], ['Stay for the evening.'], 'sunset');
  else if (s.p > 0.02 && ground && !s.locked) ev('sunset', 0.05, [fact('sunset-long', { min: s.day * 60 * 0.533 / 360 * Math.sqrt(s.flux / 1361) * (5772 / s.star) ** 2 }, 0.35, 'motion', { key: 'turns-in', v: { hours: s.day } }), fact('sunset-colour', { bar: s.p }, 0.2)], ['Stay for the evening.'], 'sunset');
  if (s.rain > 0.8 && s.t > 8) ev('thunderstorm', 0.1, [fact('thunder', {}, 0.3), fact('thunder-far', { ms: Math.sqrt(1.4 * 8.314 / 0.029 * (s.t + 273)) }, 0.4, 'sound')], ['Listen.'], 'lightning');
  if (s.rain < 0.12 && s.p > 0.05 && s.wind > 5.5 && ground) ev('dust storm', 0.15, [fact('dust-wall', { ms: s.wind * 3.2 }, 0.45, 'plain', { key: 'dry', v: {} }), fact('dust-clear', {}, 0.4, 'infrared')], ['Wait for wind.'], 'dust storm');
  if (s.rain > 0 && s.t < 8 && s.t > -40 && s.p > 0.05 && ground) ev('snowfall', 0.1, [fact('snow', { c: s.t }, 0.25), fact('snow-slow', { g: s.g }, 0.3, 'motion')], ['Go where it is colder.'], 'snow');
  if (s.rings && ground) ev('rings overhead', 0.15, [fact('rings-sky', {}, 0.8), fact('rings-shadow', {}, 0.5, 'motion')], ['Look up.']);
  return E;
}

/** Map names for places: the theme that the names branch gave this world (`Home.landmarkNames`), words its landmarks have not used first. */
export function placeWords(name: Name, used: number, air = true): (i: number) => string {
  const keys = Object.keys(THEMES), mine = Math.floor(uniform(name, 500) * keys.length), /* No Cloudburst where there is no air. */ list = THEMES[keys[!air && keys[mine] === 'weather' ? (mine + 1) % keys.length : mine]!]!, order = list.map((_, i) => i).sort((a, b) => uniform(child(name, a), 7) - uniform(child(name, b), 7));
  return i => { const n = used + i, side = n < list.length ? '' : `${SIDES[Math.floor(uniform(child(name, 600 + i), 1) * SIDES.length)]!} `; return side + list[order[n % list.length]!]!; };
}
export function worldGuide(o: { id: string; parent: Guide['parent']; title: string; world: World; state: State; sky?: Sky; own?: (i: number) => string | null }): Guide {
  const { state: s, world: w } = o, found = solid(s) ? pick(candidates(s, o.sky), w.name) : [], word = placeWords(w.name, 0, s.p > 0), pages: Page[] = [];
  if (!solid(s)) { const st = [...giantOf(s).storms].sort((a, b) => b.size - a.size)[0]; if (st) found.push(stormOf(st, s)); }
  found.forEach((f, i) => {
    const noun = NOUN[f.kind], t = word(i), name = f.kind === 'fire' ? `${t} Mountain` : f.kind === 'river' || f.kind === 'noon' || f.kind === 'overhead' || f.kind === 'dusk' || f.kind === 'half' || f.kind === 'storm' ? `The ${t} ${noun}` : `${t} ${noun}`;
    pages.push({ id: `${o.id}/w/${f.kind}`, layer: 'world', kind: WHAT[f.kind], group: 'Places', name, ...(o.own?.(40 + i) && { own: o.own(40 + i)! }), truth: 'made', facts: [...f.facts, ...(f.facts.some(q => q.needs === 'measure') || !f.lat && !f.lon ? [] : [fact('lies', { lat: f.lat, lon: f.lon }, 0.05, 'measure')])], rule: { across: 0.12 }, ...(f.doing && { moment: f.doing }), hints: [HINT[f.family], `${side(f, s)}`], size: f.size, seed: child(w.name, 9200 + i) });
  });
  const title = (k: string) => k[0]!.toUpperCase() + k.slice(1);
  // What the whole system shares (its dusks, its leaning) is told on its planets, not again on every moon.
  events(s).filter(e => !o.sky?.over || !['double dusk', 'sunset', 'polar night'].includes(e.kind)).slice(0, 3).forEach((e, i) => pages.push({ ...e, id: `${o.id}/w/${e.kind.replace(/ /g, '-')}`, layer: 'world', truth: 'made', name: title(e.kind), seed: child(w.name, 9300 + i) }));
  return { id: `${o.id}/w`, layer: 'world', title: o.title, parent: o.parent, version: VERSION, seed: child(w.name, 9199), pages };
}
const HINT: Record<Family, string> = { 'falling water': 'Follow the water.', 'still water': 'Follow the water.', height: 'Look for the high ground.', depth: 'Look for the low ground.', scar: 'Something fell here once.', fire: 'Something glows at night.', ice: 'Go where it is colder.', shore: 'Follow the shore.', sand: 'Go where nothing is wet.', rock: 'Rock, with daylight through it.', air: 'Watch the clouds.', light: 'Follow the shadows.', warmth: 'Bring the infrared.', 'far off': 'A long way from anything.', sky: 'Look up.' };
const side = (f: Spot, s: State) => s.locked ? Math.abs(f.lon) < 90 ? 'On the day side.' : 'On the night side.' : f.lat > 50 ? 'In the far north.' : f.lat < -50 ? 'In the far south.' : f.lat > 0 ? 'North of the middle.' : 'South of the middle.';
