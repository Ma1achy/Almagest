/**
 * Measurements for ADR 0132 (`skyLit`): the deep field's counts, colours, clustering and stars as the
 * engine draws them, with the flag off (LIT=0) and on (LIT=1). Run by hand; writes .probe/.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { presetParams } from '../../src/core/presets';
import { cullGalaxy, fgStar, skyInputs } from '../../src/fallback/kernels/sky';
import { describeSky, skyKinds, SkyKind } from '../../src/model/sky';
import { packedLibrary } from '../../src/model/vectors';
import { packNoise } from '../../src/core/noise';
import { cameraOf, viewDesc } from '../../src/view/camera';
import { LIT_SPIKE_SLOTS } from '../../src/model/sky';
import { META } from './support/vectors';

const lib = packedLibrary(META.vectors);
const FG = 4;
const META_FG = { ...META, fgstars: { count: FG } };
const kinds = skyKinds(META);
const lit = Number(process.env.LIT ?? 0);

it.skipIf(process.env.LIT === undefined)('probe', () => {
  const sizes: number[] = [];
  const starSizes: number[] = [];
  let nb = 0;
  let nf = 0;
  let visStars = 0;
  let pairs = 0;
  let pairsRand = 0;
  const nearKinds = [0, 0, 0];
  const farKinds = [0, 0, 0];
  const tints: number[] = [];
  for (let s = 1; s <= 30; s++) {
    const P = presetParams('Deep field', s, { skyAuto: 1, depthAuto: 1, skyLit: lit });
    const S = describeSky(P, META_FG, lib, FG, s);
    if (!S) continue;
    nb += S.nBg;
    nf += S.nFg;
    for (const st of S.catalogue.fg) starSizes.push(st.size);
    for (const g of S.catalogue.bg) tints.push((g as { tint?: number }).tint ?? 0);
    const X = skyInputs(
      S,
      { V: viewDesc(cameraOf(P), 0, 0, 0), key: s, wobble: 0, nDotPool: 0, massive: false },
      new Uint32Array(0),
      new Float32Array(0),
      packNoise(),
    );
    const sb = new ArrayBuffer(Math.max(1, S.nFg * LIT_SPIKE_SLOTS) * 32);
    const sp = { F: new Float32Array(sb), U: new Uint32Array(sb) };
    const tmpF = new Float32Array(8);
    for (let i = 0; i < S.nFg; i++)
      if (
        fgStar(X, i, tmpF, new Uint32Array(tmpF.buffer), 0, sp) ||
        sp.F[i * LIT_SPIKE_SLOTS * 8 + 4]
      )
        visStars++;
    const pts: [number, number][] = [];
    for (let b = 0; b < S.nBg; b++) {
      const v = cullGalaxy(X, b);
      if (!v) continue;
      sizes.push(v.appR);
      pts.push([v.qx, v.qy]);
      const g = S.catalogue.bg[b];
      const R = Math.hypot(...(g?.w ?? [0, 0, 0]));
      const k = kinds[g?.item ?? 0] ?? 0;
      const arr = R < 60 ? nearKinds : farKinds;
      arr[k] = (arr[k] ?? 0) + 1;
    }
    for (let i = 0; i < pts.length; i++)
      for (let j = i + 1; j < pts.length; j++) {
        const a = pts[i] ?? [0, 0];
        const b = pts[j] ?? [0, 0];
        if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 25) pairs++;
      }
    const n = pts.length;
    pairsRand += (((n * (n - 1)) / 2) * (Math.PI * 25 * 25)) / (800 * 800);
  }
  sizes.sort((a, b) => a - b);
  const slope = (arr: number[], lo: number, hi: number) => {
    const sA = arr[Math.floor(arr.length * lo)] ?? 1;
    const sB = arr[Math.floor(arr.length * hi)] ?? 1;
    const dlogN = Math.log10((1 - lo) / (1 - hi));
    const dm = 5 * Math.log10(sB / sA);
    return dlogN / dm;
  };
  starSizes.sort((a, b) => a - b);
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  const out = {
    lit,
    galaxies: nb,
    stars: nf,
    starPerGalaxy: nf / nb,
    visible: sizes.length,
    visStars,
    visStarPerGalaxy: visStars / sizes.length,
    countSlopeFaint: slope(sizes, 0.1, 0.5),
    countSlopeBright: slope(sizes, 0.5, 0.95),
    starSlope: slope(starSizes, 0.1, 0.9),
    appR: [0.1, 0.5, 0.9, 0.99].map((q) => sizes[Math.floor(sizes.length * q)]),
    pairExcess: pairs / pairsRand,
    // differential counts: galaxies per 0.5 mag (m = -5 log appR), brightest first
    hist: (() => {
      const h: number[] = [];
      const m0 = -5 * Math.log10(sizes[sizes.length - 1] ?? 1);
      for (const a of sizes) {
        const i = Math.floor((-5 * Math.log10(a) - m0) / 0.5);
        h[i] = (h[i] ?? 0) + 1;
      }
      return Array.from({ length: h.length }, (_, i) => h[i] ?? 0);
    })(),
    nearKinds,
    farKinds,
    irrNear: (nearKinds[SkyKind.irregular] ?? 0) / sum(nearKinds),
    irrFar: (farKinds[SkyKind.irregular] ?? 0) / sum(farKinds),
    tintHist: [...Array(16).keys()].map((t) => tints.filter((x) => x === t).length),
  };
  mkdirSync('.probe', { recursive: true });
  writeFileSync(`.probe/skylit-${String(lit)}.json`, JSON.stringify(out, null, 1));
});
