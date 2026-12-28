import { stellarView } from '../../../../../../src/engine/render/camera/flight/stellar';
import { afterEach, expect, it, vi } from 'vitest';
import { defaultCamera, type CameraState } from '../../../../../../src/engine/render/camera/flight/state';
import { generateProceduralSplats } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { SCENARIO_BY_ID, withGenerator } from '../../../../../../src/makers/cosmos/galaxy/presets/index';
import { CameraStarfieldRefiner } from '../../../../../../src/makers/cosmos/galaxy/subsystems/stars/camera-starfield';
import { NearGroups } from '../../../../../../src/engine/render/points/stellar/groups.gpu';
import { NearStars, type NearInput, type NearView } from '../../../../../../src/makers/cosmos/galaxy/subsystems/near/stars';
import { StellarField } from '../../../../../../src/engine/render/points/stellar/footprint.gpu';
import { RADIATIVE_SPLAT_3D_FLOATS as STRIDE, Word } from '../../../../../../src/makers/cosmos/galaxy/types';

const data = generateProceduralSplats(withGenerator(SCENARIO_BY_ID.get('milky_way')!.params, 'measured')), ctx = data.structureCtx;
const EYE: [number, number, number] = [1.7346, 0, .0044], HALF = .5;
const way = (deg: number) => { const a = deg * Math.PI / 180; return [-Math.cos(a), Math.sin(a), 0]; };
afterEach(() => { vi.unstubAllGlobals(); });

function seen(records: Float32Array, count: number, ahead: readonly number[]) {
  const out = new Set<string>();
  for (let i = 0; i < count; i++) {
    const p = [0, 1, 2].map(k => records[i * STRIDE + Word.pos + k]! - EYE[k]!), d = Math.hypot(...p);
    if ((p[0]! * ahead[0]! + p[1]! * ahead[1]! + p[2]! * ahead[2]!) / d > Math.cos(HALF)) out.add([...records.subarray(i * STRIDE, i * STRIDE + 3)].join());
  }
  return out;
}

it.each([[1, 3], [1, 10], [5, 10], [1, 60], [5, 60]])('keeps the stars near the eye while it turns by %d degrees a picture and lists take %d pictures', (step, late) => {
  const due: { at: number; run: () => void }[] = []; let now = 0, lists = 0, most = 0, longest = 0;
  vi.stubGlobal('Worker', class { onmessage?: (e: { data: unknown }) => void; near?: NearStars; terminate() {} postMessage(m: NearInput | { view: NearView }) {
    if (!('view' in m)) { this.near = new NearStars(m); return; }
      const t = performance.now(), list = this.near!.list(m.view);
      longest = Math.max(longest, performance.now() - t);
      lists++;
      most = Math.max(most, list.count);
      due.push({ at: now + late, run: () => this.onmessage!({ data: list }) });
  } });
  const near = new NearGroups(ctx), whole = new NearStars(near['input']!);
  near.copies = true;
  const picture = (deg: number) => { now++; for (const d of due.splice(0)) if (d.at <= now) d.run(); else due.push(d); near.update({ eye: EYE, ahead: way(deg), half: HALF, limit: 11 }, false); };
  for (let i = 0; i < 3 * late + 5; i++) picture(0);
  let least = 1, truth = 0;
  for (let i = 1; i <= 60; i++) {
    picture(i * step); if (i % 6) continue;
    const list = whole.list({ eye: EYE, ahead: way(i * step), half: HALF, limit: 11 }),
      still = seen(list.records.slice(), list.count, way(i * step)),
      there = near['shown'] && near.copy ? seen(near.copy, near['shown'].count, way(i * step)) : new Set<string>();
    truth += still.size; least = Math.min(least, [...still].filter(s => there.has(s)).length / still.size);
  }
  console.log(
    `turning ${step} deg a picture, lists ${late} pictures late: at least ${(100 * least).toFixed(1)} % of ${Math.round(truth / 10)}` +
    ` stars near the eye; ${lists} lists of at most ${most}, at most ${longest.toFixed(0)} ms`
  );
  expect(least).toBeGreaterThan(.99);
}, 200000);

it('hands the light over in flight and drops no star at once, with lists a second late', () => {
  const due: { at: number; run: () => void }[] = []; let now = 0;
  vi.stubGlobal('Worker', class { onmessage?: (e: { data: unknown }) => void; near?: NearStars; terminate() {} postMessage(m: NearInput | { view: NearView }) {
    if (!('view' in m)) { this.near = new NearStars(m); return; } const list = this.near!.list(m.view); due.push({ at: now + 10, run: () => this.onmessage!({ data: list }) }); } });
  const near = new NearGroups(ctx), reach = near['input']!.reach;
  const picture = (x: number) => {
    now++;
    for (const d of due.splice(0)) if (d.at <= now) d.run(); else due.push(d);
    near.update({ eye: [EYE[0]! - x, EYE[1]!, EYE[2]!], ahead: way(0), half: HALF, limit: 11 }, false);
  };
  for (let i = 0; i < 40; i++) picture(0); expect(near['part']).toBe(1);
  let least = 1, down = 0, was = 1, x = 0;
  for (let i = 1; i <= 120; i++) {
    picture(x += reach * (i < 60 ? .02 : .12)); const part = near['shown'] ? near['part'] : 0;
    down = Math.max(down, was - part); was = part; if (i < 60) { least = Math.min(least, part); expect(near['shown']).toBeDefined(); }
    if (near['shown']) near.keep!.forEach((k, j) => { if (j % 4 < 3) expect(1 - k).toBeCloseTo(part * (1 - near['shown']!.keep[j]!), 5); });
  }
  console.log(`in flight the stars near the eye keep at least ${least.toFixed(2)} of their light; the most they lose from one picture to the next is ${down.toFixed(2)}`);
  expect(down).toBeLessThan(.6);
}, 200000);

it('makes the other stars for the very picture that asks, whatever was drawn before', () => {
  const camera = (deg: number): CameraState => {
    const a = deg * Math.PI / 360;
    return { ...defaultCamera(640, 400), mode: 'fly', flyPos: [...EYE], flyQuat: [0, Math.sin(a), 0, Math.cos(a)], fovYDeg: 50 };
  };
  const stars = (r: CameraStarfieldRefiner, deg: number) => {
    const cap = 20000, out = new Float32Array(cap * STRIDE), w = new Float32Array(cap), n = r.updateDynamicOctree(stellarView(camera(deg)), out, w, 0, cap).dynamicPrimCount, s = new Set<string>();
    for (let i = 0; i < n; i++) if (w[i]! > 1e-3) s.add([...out.subarray(i * STRIDE, i * STRIDE + 3)].join());
    return s;
  };
  const made = () => { const r = new CameraStarfieldRefiner(false, 4096); r.setModel('one', ctx, 2000); return r; }, turning = made();
  const field = (f: StellarField, deg: number) => f.project(data, camera(deg), 0), before = new StellarField();
  for (const step of [1, 5]) for (let i = 0; i <= 12; i++) {
    const now = stars(turning, i * step), n = field(before, i * step); if (i % 6) continue;
    const alone = stars(made(), i * step); expect(now.size).toBe(alone.size); expect([...alone].every(s => now.has(s))).toBe(true); expect(n).toBe(field(new StellarField(), i * step));
    if (i === 6) console.log(`turned by ${i * step} degrees: ${now.size} stars of the octree, ${n} of the field from outside`);
  }
}, 200000);
