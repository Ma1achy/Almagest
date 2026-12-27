import { flicker } from './picture';
import type { Picture } from './picture-data';
import type { Result } from './proof';

export const QUESTIONS = ['Present', 'Steady', 'Matches record', 'Clean pixels'] as const;
export const TOLERANCES = 'At least 10% of predicted pixels change by more than 0.001%. At most 10% jump by over 4 display levels against still frames. Light per predicted area may change twofold. No negative, non-finite or empty channels.';
export interface Image { width: number; height: number; planar: Float32Array }
export interface Check { value: number; min: number; max: number; label: string }
export interface Target {
  mask?: (x: number, y: number, i: number) => boolean;
  inward?: boolean;
  signal?: 'dark' | 'bright';
  expected?: number[];
  tests?: Check[];
  reason?: string;
  count?: number;
  predictedLight?: number;
}
export interface Pair {
  on: Image; off?: Image; moving: Picture; still: Picture;
  target: Target;
}
export interface Reading {
  index: number; hits: number; area: number; count?: number; light: number; jump: number;
  bad: number; missing: number; tests: Check[]; reason?: string; controlled: boolean;
}
const total = (a: number[]) => a.reduce((s, x) => s + x, 0);
const shown = (x: number) => Number(x.toPrecision(4));
export function scan(pair: Pair, index: number, previous?: Pick<Pair, 'moving' | 'still'>): Reading {
  const { on, off, target } = pair, n = on.width * on.height;
  if (n <= 0 || on.planar.length !== 3 * n || off && (off.width !== on.width || off.height !== on.height || off.planar.length !== 3 * n))
    throw Error('Invalid linear frame size ' + on.planar.length);
  const rgb = [0, 0, 0], signal = [0, 0, 0], tests = [...target.tests ?? []];
  let bad = 0, hits = 0, area = 0, outside = 0, moving = 0, still = 0;
  let displayMissing = 0;
  for (const p of [pair.moving, pair.still]) {
    if (p.width <= 0 || p.height <= 0 || p.data.length !== p.width * p.height * 4)
      throw Error('Invalid display frame size ' + p.data.length);
    for (let c = 0; c < 3; c++) {
      let k = c;
      while (k < p.data.length && !p.data[k]) k += 4;
      if (k >= p.data.length) displayMissing |= 1 << c;
    }
  }
  for (let i = 0; i < n; i++) {
    const wanted = !target.mask || target.mask(i % on.width + .5, Math.floor(i / on.width) + .5, i);
    if (wanted) area++;
    let different = false;
    for (let c = 0; c < 3; c++) {
      const a = on.planar[c * n + i]!, b = off ? off.planar[c * n + i]! : 0;
      if (!(Number.isFinite(a) && Number.isFinite(b) && a >= 0 && b >= 0)) { bad++; continue; }
      const delta = target.signal === 'dark' ? b - a : target.signal === 'bright' ? a - b : Math.abs(a - b);
      if (delta > Math.max(a, b) * 1e-5) different = true;
      rgb[c]! += a;
      if (wanted) {
        signal[c]! += Math.max(0, delta);
        if (target.mask) {
          const x = Math.floor((i % on.width + .5) * pair.still.width / on.width);
          const y = Math.floor((Math.floor(i / on.width) + .5) * pair.still.height / on.height);
          const k = 4 * (y * pair.still.width + x) + c;
          moving += pair.moving.data[k]!;
          still += pair.still.data[k]!;
        }
      } else outside += Math.max(0, delta);
    }
    if (different && wanted) hits++;
  }
  if (target.mask && still > 0) tests.push({ label: 'moving/still in footprint', value: moving / still, min: .5, max: 2 });
  const light = total(signal), flux = target.expected;
  if (target.inward) tests.push({ label: 'light inside', value: light / (light + outside), min: .5, max: 1 });
  if (flux) {
    tests.push({ label: 'light/law', value: light / total(flux), min: .5, max: 2 });
    for (let i = 0; i < 3; i++) tests.push({ label: 'RGB'[i]! + ' share/law', value: signal[i]! * total(flux) / (light * flux[i]!), min: .65, max: 1.35 });
  }
  const jump = previous ? flicker(previous.moving, previous.still, pair.moving, pair.still).jumped : 0;
  return { index, hits, area, count: target.count, light: light / (flux ? total(flux) : target.predictedLight ?? area), jump, bad,
    missing: rgb.filter((x, i) => x === 0 || (displayMissing & (1 << i)) || (off && hits && !signal[i])).length,
    tests, reason: target.reason, controlled: !!off };
}

export function pictureResult(id: string, name: string, rows: Reading[]): Result {
  const fails: string[] = [], gaps = new Set<string>(), notes: string[] = [];
  const problems = (i: number, reason: string) => fails.push('frame ' + (i + 1) + ' ' + reason);
  if (rows.length < 2) gaps.add('Need a moving sequence');
  let fewest = 1, peak = 0, change = 1, bad = 0, missing = 0, draws = Infinity;
  const range = new Map<string, Check & { low: number; high: number }>();
  for (const [i, r] of rows.entries()) {
    if (r.index !== i) problems(i, 'missing sample ' + i);
    if (!r.controlled) gaps.add('No isolated comparison');
    if (r.count == null) gaps.add('No drawing counter');
    else {
      draws = Math.min(draws, r.count);
      if (!Number.isSafeInteger(r.count) || r.count <= 0) problems(i, 'drawn ' + r.count);
    }
    if (!r.area) gaps.add('Footprint below a pixel');
    if (r.area && r.controlled) {
      fewest = Math.min(fewest, r.hits / r.area);
      if (r.hits / r.area < .1) problems(i, r.hits + '/' + r.area + ' pixels');
      const before = rows[i - 1];
      if (before?.controlled && before.area && before.light > 0 && r.light > 0) {
        const factor = Math.max(r.light / before.light, before.light / r.light);
        if (factor > 2) problems(i, 'light changed ×' + shown(factor));
        change = Math.max(change, factor);
      }
      if (!Number.isFinite(r.light) || r.light <= 0) problems(i, 'light ' + r.light);
    }
    bad += r.bad; missing = Math.max(missing, r.missing);
    if (r.bad || r.missing) problems(i, r.bad + ' invalid values, ' + r.missing + ' lost channels');
    peak = Math.max(peak, r.jump);
    if (!(r.jump <= .1)) problems(i, shown(r.jump * 100) + '% jumped');
    if (r.reason) gaps.add(r.reason);
    if (!r.tests.length) gaps.add('No record prediction');
    for (const test of r.tests) {
      const { label, value, min, max } = test;
      const bounds = range.get(label) ?? { ...test, low: value, high: value };
      bounds.low = Math.min(bounds.low, value);
      bounds.high = Math.max(bounds.high, value);
      range.set(label, bounds);
      if (!(Number.isFinite(value) && value >= min && value <= max)) problems(i, label + ' ' + shown(value) + ' outside ' + min + '–' + max);
    }
  }
  if (rows.some(r => r.controlled && r.area)) notes.push('least coverage ' + shown(fewest * 100) + '%');
  if (Number.isFinite(draws)) notes.push('least count ' + draws);
  if (rows.some(r => r.controlled && r.area)) notes.push('light ×' + shown(change));
  notes.push(rows.length + ' frames', shown(100 * peak) + '% jumped', bad + ' invalid', missing + ' lost channels');
  for (const [label, r] of range) {
    const bounds = r.min === r.max ? r.min : r.max === Number.MAX_SAFE_INTEGER ? '≥' + r.min : r.min + '–' + r.max;
    notes.push(label + ' ' + shown(r.low) + (r.low === r.high ? '' : '–' + shown(r.high)) + ' [' + bounds + ']');
  }
  return { id, name, status: fails.length ? 'fail' : gaps.size ? 'cannot judge' : 'pass',
    measured: [...fails.slice(0, 4), ...(fails.length > 4 ? [(fails.length - 4) + ' more failures'] : []), ...gaps, ...notes].join(', ') };
}
