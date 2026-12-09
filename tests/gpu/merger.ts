/**
 * Merger test stars (ADR 0009, 0004 L1, 0011): compute/merger.wgsl on the GPU against its CPU twin
 * (src/fallback/kernels/merger.ts), on the same description (the core track is the f64 CPU one on
 * both). Per case it integrates the stars on both and compares, star by star:
 *
 * - the initial conditions (positions, velocities, the tidal map's disc coordinates);
 * - the chosen moment's positions (f32) and the horizon's end;
 * - the timeline's snapshots as the blend reads them (`mTime` 0.3, 0.7 and 1.5), f16 on both;
 * - the distances `frameOf` reads back.
 *
 * Stars are chaotic: two correct f32 integrators differ by rounding, and close passages amplify it.
 * The report gives the drift as a distribution (median, p99.9, max) in galaxy units and in plate
 * pixels (a unit is `scale` pixels, 90 at the Mice's framing), for all stars and for the stars in
 * the tails (beyond 1.15 of their galaxy's truncation radius from their core, the most sensitive
 * ones), against ADR 0004's L1: at least 99.9% of instances within 0.05 plate px.
 *
 * Gates (ADR 0040): the disc coordinates agree to 10⁻³ px; at the chosen moment at least 99% of the
 * stars are within 0.05 px and none is 1 px out; at the horizon's end of a quiet case at least 99%
 * are within 0.05 px; the timeline blends agree to 0.1 px (p99.9). The chaotic cases (stars orbiting
 * a merged pair for hundreds of steps: `coalescing`, and a horizon of 6) are measured and reported,
 * not gated beyond the chosen moment. ADR 0004's 99.9% is met at the chosen moment in every case
 * but one, where 99.4% are within 0.05 px and the worst star is 0.8 px out.
 */
import { presetParams } from '../../src/core/presets';
import type { Params } from '../../src/core/params';
import { CpuMergerStars } from '../../src/fallback/kernels/merger';
import { selfGravityDirect } from '../../src/fallback/kernels/selfgrav';
import { MERGER_SELF_SOFT2, MERGER_SELF_STRIDE } from '../../src/sim/merger';
import { describeMerger, snapSelect, type MergerDesc } from '../../src/sim/merger';
import { GpuMergerStars } from '../../src/render/merger-stars';
import { adapterName, device, run } from './harness';

/** Plate pixels per galaxy unit at the Mice's framing (sc = 0.74 · 800 / (2 r) for r ≈ 3.3). */
const PX = 90;
/** ADR 0004's L1 position tolerance, plate px. */
const L1_PX = 0.05;

/** Cases whose stars orbit a merged pair for a long time: chaos amplifies f32 rounding. */
const CHAOTIC = new Set([
  'coalescing s7 (stage 4.5, friction)',
  'the Mice, horizon 6 s7',
  // a bound pair returns for a second pass, which amplifies rounding as a merged pair's stars do (ADR 0111)
  'the Mice s7, orbitAuto',
  // a horizon of 6 and a returning pair, as the two above, and a satellite whose stars orbit about three
  // times faster in their deep infall halo (ADR 0131): its median offset is the plain case's (5e-4 px)
  'minor, a stream s4242, mergerLit',
]);

const CASES: [string, Params][] = [
  ['the Mice s7', presetParams('Merger: the Mice', 7)],
  ['the Mice s4242', presetParams('Merger: the Mice', 4242)],
  ['long tails s7', presetParams('Merger: long tails', 7)],
  ['minor, a stream s4242', presetParams('Merger: minor, a stream', 4242)],
  ['spiral meets elliptical s7', presetParams('Merger: spiral meets elliptical', 7)],
  ['dry s7 (friction)', presetParams('Merger: dry (two ellipticals)', 7)],
  ['polar s4242 (fly-by, tilt 80)', presetParams('Merger: polar collision', 4242)],
  ['coalescing s7 (stage 4.5, friction)', presetParams('Merger: coalescing', 7)],
  [
    'spiral meets elliptical s7, mergeAuto (crisper arms)',
    presetParams('Merger: spiral meets elliptical', 7, { mergeAuto: 1 }),
  ],
  ['the Mice, horizon 6 s7', presetParams('Merger: the Mice', 7, { mHorizon: 6 })],
  // a bound orbit, mass-aware friction, a flat rotation curve and warm discs (ADR 0111)
  ['the Mice s7, orbitAuto', presetParams('Merger: the Mice', 7, { orbitAuto: 1, mergeAuto: 1 })],
  // `mergerLit` (ADR 0131): a minor satellite's halo stripped a step a pericentre (each kick's w), its
  // own halo core, the gas's circular speed following w, a colder disc
  [
    'minor, a stream s4242, mergerLit',
    presetParams('Merger: minor, a stream', 4242, {
      orbitAuto: 1,
      mergeAuto: 1,
      mergerLit: 1,
      mHorizon: 6,
    }),
  ],
  // the discs' arms trail their rotation (ADR 0130): the winding's sign reversed in both engines
  ['long tails s7, spiralLit', presetParams('Merger: long tails', 7, { spiralLit: 1 })],
  // every star live (ADR 0100): the GPU sums directly, the CPU walks a tree
  [
    'the Mice s7, nbody (live stars)',
    presetParams('Merger: the Mice', 7, { nbody: 1, mergeAuto: 1 }),
  ],
];

/** Cases whose stars pull on one another: the engines' sums differ by the tree's opening error. */
const LIVE = new Set(['the Mice s7, nbody (live stars)']);
/** their gates: the stars' pull at the start agrees to this fraction, and the drift at the chosen moment is bounded in plate px */
const LIVE_FIELD = 2e-4;
const LIVE_MEDIAN_PX = 2;
const LIVE_P99_PX = 100;

interface Drift {
  n: number;
  median: number;
  p999: number;
  max: number;
  /** the fraction of stars within L1_PX plate px */
  within: number;
}

function drift(
  gpu: Float32Array,
  cpu: Float32Array,
  n: number,
  stride: number,
  pick?: (i: number) => boolean,
): Drift {
  const e: number[] = [];
  for (let i = 0; i < n; i++) {
    if (pick && !pick(i)) continue;
    e.push(
      Math.hypot(
        (gpu[i * stride] as number) - (cpu[i * stride] as number),
        (gpu[i * stride + 1] as number) - (cpu[i * stride + 1] as number),
        (gpu[i * stride + 2] as number) - (cpu[i * stride + 2] as number),
      ),
    );
  }
  e.sort((a, b) => a - b);
  const q = (p: number) => e[Math.min(e.length - 1, Math.floor(e.length * p))] ?? 0;
  return {
    n: e.length,
    median: q(0.5),
    p999: q(0.999),
    max: e[e.length - 1] ?? 0,
    within: e.filter((x) => x * PX <= L1_PX).length / Math.max(1, e.length),
  };
}

const fmt = (d: Drift) =>
  `median ${(d.median * PX).toExponential(1)}, p99.9 ${(d.p999 * PX).toExponential(1)}, max ${(d.max * PX).toExponential(1)} px, ${(d.within * 100).toFixed(2)}% within ${String(L1_PX)} px`;

/** Stars beyond 1.15 of their galaxy's truncation radius from their core at the state `pos`. */
function tailOf(d: MergerDesc, pos: Float32Array, core: readonly number[][]) {
  return (i: number) => {
    const g = i >= d.n[0] ? 1 : 0;
    const c = core[g] as number[];
    const r = Math.hypot(
      (pos[i * 4] as number) - (c[0] as number),
      (pos[i * 4 + 1] as number) - (c[1] as number),
      (pos[i * 4 + 2] as number) - (c[2] as number),
    );
    return r > 1.15 * d.gals[g].rmax && d.gals[g].type !== 'elliptical';
  };
}

run('merger test stars (GPU = CPU twin, L1)', async () => {
  const { adapter, device: dev } = await device();
  const gpu = GpuMergerStars.create(dev);
  const lines: string[] = [`adapter: ${adapterName(adapter)}`];
  let pass = true;
  const worst = { chosen: 0, horizon: 0, tail: 0 };
  for (const [name, P] of CASES) {
    const d = describeMerger(P);
    if (LIVE.has(name)) {
      // the sum itself, at the start: GPU against the CPU's exact f32 twin
      gpu.load(d);
      const sf = await gpu.selfField();
      const c0 = new CpuMergerStars(d);
      c0.init();
      const want = new Float32Array(d.total * 4);
      selfGravityDirect(
        c0.xs,
        {
          n: d.total,
          n0: d.n[0],
          stride: MERGER_SELF_STRIDE,
          ms: [d.gals[0].starMass, d.gals[1].starMass],
          eps2: MERGER_SELF_SOFT2,
        },
        want,
      );
      let num = 0;
      let den = 0;
      for (let k = 0; k < d.total; k++)
        for (let a = 0; a < 3; a++) {
          num += ((sf.ae[k * 4 + a] ?? 0) - (want[k * 4 + a] ?? 0)) ** 2;
          den += (want[k * 4 + a] ?? 0) ** 2;
        }
      const rel = Math.sqrt(num / den);
      lines.push(
        `${name}: the stars' pull at the start, GPU against the exact twin: rms ${rel.toExponential(1)}`,
      );
      if (!(rel < LIVE_FIELD)) pass = false;
    }
    const t0 = performance.now();
    const cpu = new CpuMergerStars(d);
    cpu.run();
    const tCpu = performance.now() - t0;
    const t1 = performance.now();
    gpu.load(d);
    await gpu.run();
    const tGpu = performance.now() - t1;
    const g = await gpu.readState();
    const c = await gpu.readClosing();
    const tables = await gpu.readTables();
    const N = d.total;

    // the initial conditions: the state at the end is not the start, so compare the disc coordinates
    const ic = drift(g.ic, cpu.ic, N, 4);
    // the closing states
    const ch = drift(c.chosen, cpu.chosen, N, 4);
    const hz = drift(c.horizon, cpu.horizon, N, 4);
    const tailMask = tailOf(d, cpu.chosen, d.track.C);
    const tail = drift(c.chosen, cpu.chosen, N, 4, tailMask);
    // the f16 tables: rows as the blend reads them, compared by their decoded positions
    let rowMismatch = 0;
    for (let k = 0; k < tables.snap1.length; k++)
      if (tables.snap1[k] !== cpu.snap1[k]) rowMismatch++;
    // the blend at three moments, f16 on both
    const blends: string[] = [];
    for (const t of [0.3, 0.7, 1.5]) {
      const sel = snapSelect(d.track, t);
      gpu.blend(sel);
      const gb = await gpu.readCurrent();
      const cb = cpu.blend(sel);
      const b = drift(gb, cb, N, 4);
      blends.push(`t=${String(t)} p99.9 ${(b.p999 * PX).toExponential(1)} px`);
      if (b.p999 * PX > (t > 1 ? 0.5 : 0.1) && !CHAOTIC.has(name) && !LIVE.has(name)) pass = false;
    }
    // the framing's distances: every fifth star of the chosen state, from the cores' midpoint
    gpu.blend(snapSelect(d.track, 1));
    const mid = [0, 1, 2].map(
      (k) => ((d.track.C[0][k] as number) + (d.track.C[1][k] as number)) / 2,
    );
    const gr = await gpu.readRadii(mid);
    const cr = CpuMergerStars.radii(cpu.blend(snapSelect(d.track, 1)), N, mid);
    let rMax = 0;
    for (let k = 0; k < cr.length; k++)
      rMax = Math.max(rMax, Math.abs((gr[k] as number) - (cr[k] as number)));

    worst.chosen = Math.max(worst.chosen, ch.p999 * PX);
    worst.horizon = Math.max(worst.horizon, hz.p999 * PX);
    worst.tail = Math.max(worst.tail, tail.p999 * PX);
    if (LIVE.has(name)) {
      // the tree's opening error grows with the encounter: bound the distribution, not the tail
      if (ic.max * PX > 1e-3 || ch.median * PX > LIVE_MEDIAN_PX || ch.p999 * PX > LIVE_P99_PX)
        pass = false;
    } else {
      if (ic.max * PX > 1e-3 || ch.within < 0.99 || ch.max * PX > (CHAOTIC.has(name) ? 2 : 1))
        pass = false;
      if (!CHAOTIC.has(name) && hz.within < 0.99) pass = false;
    }
    lines.push(
      `${name}: ${String(N)} stars, ${String(d.track.chosen.steps)} + ${String(d.track.future.steps)} steps (GPU ${tGpu.toFixed(0)} ms, CPU ${tCpu.toFixed(0)} ms)`,
      `      disc coordinates: ${fmt(ic)}`,
      `      chosen moment:    ${fmt(ch)}`,
      `      tails (${String(tail.n)} stars): ${tail.n ? fmt(tail) : 'none'}`,
      `      horizon end:      ${fmt(hz)}`,
      `      f16 rows differing in a bit: ${String(rowMismatch)} of ${String(tables.snap1.length)}; blends ${blends.join(', ')}; frame radii max |Δ| ${rMax.toExponential(1)}`,
    );
  }
  lines.push(
    `worst p99.9 over the cases: chosen ${worst.chosen.toExponential(1)} px, tails ${worst.tail.toExponential(1)} px, horizon ${worst.horizon.toExponential(1)} px (L1: ${String(L1_PX)} px for 99.9%)`,
  );
  gpu.destroy();
  return { pass, lines };
});
