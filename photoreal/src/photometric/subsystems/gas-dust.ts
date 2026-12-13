import { params as p } from '../physics/data/params';
import { columnArea, splatTau } from '../physics/dust-budget';
import { cloudCatalogue, goldenStep, quantile, random } from '../physics/gas/clouds';
import { armPatterns, azimuth, shockAngle, modulation, radialPair, bins, type AnalyticDiscGas } from '../physics/gas/gas-field';
import { columnSigma } from '../physics/gas/turbulence';
import { dispersionHI, dispersionH2, verticalAt } from '../physics/gas/vertical';
import { MIN_VOLUME_SIGMA, MYR_PER_KPC_PER_KMS } from '../physics/units';
import { evalDiscWarpZ, evalSpurPoint, quatFromTangentAndNormal, smoothstep01, type GalaxyStructureContext } from './galaxy-field';

const turn = Math.PI * 2;
const half = Math.sqrt(2 * Math.LN2);

// Feedback cavities only displace material. A swept rim cannot change
// the assigned mass or consume the resolved molecular clouds.
function sweep(ctx: GalaxyStructureContext, x: number, y: number, i: number, u: number) {
  let xOut = x, yOut = y;
  const gate = smoothstep01(p.sweepStart, p.sweepEnd, ctx.params.knots);
  if (gate && i % 10 < p.sweptPerTen) for (const b of ctx.superbubbles) {
    const dx = x - b.x, dy = y - b.y, bound = b.radius * b.aspect * p.rimBound;
    if (Math.abs(dx) > bound || Math.abs(dy) > bound) continue;
    const c = Math.cos(b.angleRad), s = Math.sin(b.angleRad);
    const a = (dx * c + dy * s) / b.aspect, v = dy * c - dx * s;
    const theta = Math.atan2(v, a);
    const radius = b.radius * (1 + b.harmA2 * Math.cos(2 * theta + b.harmP2) +
      b.harmA3 * Math.cos(3 * theta + b.harmP3));
    const q = Math.hypot(a, v) / radius;
    if (q < 1) {
      const scale = 1 + gate * (1 - smoothstep01(.75, 1, q)) *
        ((p.rimStart + p.rimWidth * u) / Math.max(p.rimFloor, q) - 1);
      xOut += dx * (scale - 1);
      yOut += dy * (scale - 1);
    }
  }
  return [xOut, yOut] as const;
}

export function emitGasFieldDust(field: AnalyticDiscGas, count: number, _activation: number) {
  const t = field.tables, ctx = field.frame, seed = ctx.params.seed >>> 0;
  const pc = 1000 * t.kpcPerUnit;
  const clouds = cloudCatalogue(field, Math.round(count * p.pool[0]!), seed);
  // Reserve molecular mass globally. A crossing of an annulus boundary
  // cannot deplete an unrelated group of clouds in the destination row.
  const resolved = clouds.reduce((sum, c) => sum + c.mass, 0);
  const fraction = Math.min(.85, resolved / t.mH2);
  const scale = resolved ? fraction * t.mH2 / resolved : 1;
  const clamps = Number(scale < 1 - 1e-9);
  let mDust = 0, mHI = 0, mH2 = 0, budget = 0;
  const splats: { x:number; y:number; z:number; sx:number; sy:number; sz:number;
    orientation: number[]; tau:number; detail:number; index:number; phase:string }[] = [];
  // Follow eight of the 24 seeded spurs per arm to leave gaps between
  // neighbouring feathers. Use the local tangent for entrained clouds,
  // including inward-going outer spurs.
  // Compact support makes spatial binning exact. Insert each point into
  // every intersecting cell, so crossing a cell edge cannot flip a tangent.
  const cells = new Map<number, { x: number; y: number; tangentAngle: number; weight: number }[]>();
  const inv = pc / 520;
  for (const pattern of armPatterns(ctx)) {
    for (let j = 0; j < pattern.ctx.spurs.length; j += 3) for (let k = 0; k < 12; k++) {
      const pt = evalSpurPoint(pattern.ctx, j, (k + .5) / 12);
      const key = Math.floor(pt.x * inv) + 65536 * Math.floor(pt.y * inv);
      const point = { ...pt, weight: pattern.weight };
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const index = key + a + 65536 * b;
        let list = cells.get(index);
        if (!list) cells.set(index, list = []);
        list.push(point);
      }
    }
  }
  function add(i: number, phase: 'cloud' | 'HI' | 'H2' | 'ep', index: number,
    r: number, phi: number, gas: number, dust: number, width: number) {
    const v = verticalAt(t.vertical, r)[phase === 'HI' ? 'HI' : 'H2'];
    const u = random(seed, i, 2), sign = u < .5 ? -1 : 1;
    const q = Math.abs(2 * u - 1);
    const { index: j, fraction } = quantile(v.cdf, q);
    const next = quantile(v.next, q);
    const rank = j - 1 + fraction;
    const height = phase === 'ep' ? -1000 * p.epHeight * Math.log(Math.max(1e-12, 1 - q))
      : (rank + v.blend * (next.index - 1 + next.fraction - rank)) * v.step;
    const rms = phase === 'ep' ? Math.SQRT2 * 1000 * p.epHeight : v.rms;
    // The GPU broadens sub-resolution axes before computing its volume.
    // Apply that floor here so it never boosts the assigned cross-section.
    // Equal-mass strata alternate cold and warm HI. For the cold
    // component put more of the vertical variance into centroid motion.
    const cold = phase === 'HI' && i % 2 === 0;
    const sz = Math.max(MIN_VOLUME_SIGMA, Math.min(width, cold ? .60 * rms : rms, phase === 'ep' ? 1000 * p.epHeight : v.hwhm / half, rms) / pc);
    const shear = .5 * field.model.sample('gamma', r) * field.model.sample('omega', r);
    // The principal extension of a simple shear is the largest
    // singular value of [[1,0],[-Gamma Omega t,1]]. The spiral shock
    // compresses the normal direction by its local column jump.
    const strain = shear * p.lifetime / MYR_PER_KPC_PER_KMS;
    const jump = Math.max(1, modulation(radialPair(t, r), 'W', phi));
    // Shear cold material into sheets while retaining the warm gas response.
    const sheet = cold || phase === 'H2';
    const stretch = Math.sqrt(sheet ? p.aspect : Math.min(p.aspect, jump * (Math.hypot(1, strain) + strain)));
    const sy = Math.max(MIN_VOLUME_SIGMA, sz / p.aspect, Math.min(width / stretch / pc, p.aspect * sz));
    const major = sheet ? p.aspect * sy : Math.max(sy, width * stretch / pc);
    const sx = Math.min(major, p.aspect * Math.min(sy, sz));
    let x = r * Math.cos(phi) / field.kpcPerUnit, y = r * Math.sin(phi) / field.kpcPerUnit;
    if (phase === 'HI' || phase === 'H2') [x, y] = sweep(ctx, x, y, i, random(seed, i, 3));
    const z = evalDiscWarpZ(ctx, Math.hypot(x, y), Math.atan2(y, x)) +
      sign * height * Math.sqrt(Math.max(0, 1 - (sz * pc / rms) ** 2)) / pc;
    let tangent = phi - ctx.winding * Math.atan(ctx.tanPitch);
    let slope = 0;
    if (sheet) {
      // Alternate sheared shock material and downstream feathers.
      // Narrow arm ridges keep their tangent through a spur launch.
      const ridge = i % 3 !== 0;
      let bend = 0, sum = 1, pullX = 0, pullY = 0;
      const nearby = ridge ? undefined : cells.get(Math.floor(x * inv) + 65536 * Math.floor(y * inv));
      if (nearby) for (const pt of nearby) {
        const d2 = (x - pt.x) ** 2 + (y - pt.y) ** 2;
        const w = 9 * pt.weight * Math.max(0, 1 - d2 * inv ** 2) ** 2;
        if (!w) continue;
        bend += .68 * w * Math.sin(2 * (pt.tangentAngle - Math.PI / 2 - tangent));
        // Compress across the feather, preserving along-spur spacing.
        const nx = -Math.sin(pt.tangentAngle), ny = Math.cos(pt.tangentAngle);
        const shift = (pt.x - x) * nx + (pt.y - y) * ny;
        pullX += w * shift * nx;
        pullY += w * shift * ny;
        sum += w;
      }
      // A dispersed population of short crossing filaments survives
      // between the coherent ridges. Retain its orientation across edits.
      tangent += bend / sum + (ridge ? .13 : 1.35 / sum + .18) * (random(seed, i, 5) - .5);
      // Apply the tangential part only so entrainment cannot
      // transport material across the radial mass profile.
      const shift = (pullY * x - pullX * y) / (sum * Math.max(1e-10, x*x + y*y));
      const cos = Math.cos(shift), sin = Math.sin(shift);
      [x, y] = [x * cos - y * sin, x * sin + y * cos];
      // A bend of order one scale height over a cloud complex.
      slope = (2 * random(seed, i, 4) - 1) * Math.min(.35, rms / (sx * pc));
    }
    const orientation = quatFromTangentAndNormal(-Math.sin(tangent), Math.cos(tangent), slope);
    const tau = splatTau(dust, sx, sy, sz, t.kpcPerUnit);
    // Heyer linewidth for resolved GMCs, layer dispersion for diffuse
    // gas. Isothermal sound speeds at 10 K (H2), 100 K (cold HI) and 8000 K (warm HI).
    const molecular = phase === 'cloud' || phase === 'H2';
    const u25 = r / t.profiles.r25;
    const velocity = phase === 'cloud' ? clouds[i]!.sigmaV :
      molecular ? dispersionH2(u25) : dispersionHI(u25);
    const mach = Math.sqrt(3) * velocity / (molecular ? .19 : cold ? .8 : 7.2);
    // Values >= 2 tag physical dust in the packed microDetail lane.
    const detail = 2 + columnSigma(mach);
    splats.push({ x, y, z, sx, sy, sz, orientation, tau, detail, index, phase });
    mDust += dust;
    if (phase === 'HI') mHI += gas;
    else if (phase !== 'ep') mH2 += gas;
    budget += turn * tau * columnArea(sx, sy, sz);
  }
  const shells = new Map(ctx.superbubbles.map(b => [b.parentRank, b.radius]));
  for (const [i, c] of clouds.entries()) {
    c.mass *= scale;
    c.radius *= Math.sqrt(scale);
    c.sigmaV *= scale ** .25;
    const dg = radialPair(t, c.r).dg;
    // Convolve the natal cloud with a swept shell of equal mass.
    // The projected rms of a spherical shell is R/sqrt(3) per axis.
    const shell = (shells.get(i) ?? 0) * pc;
    const width = Math.hypot(p.cloudWidth * c.radius, shell / Math.sqrt(3));
    add(i, 'cloud', c.index, c.r, c.phi, c.mass, c.mass * dg * (1 - t.ep), width);
  }
  const cloudDust = mDust;
  const molecularDust = t.rings.reduce((s, a) => s + a.mH2 * a.dg * (1 - t.ep), 0);
  const correction = cloudDust ? molecularDust * fraction / cloudDust : 1;
  for (const s of splats) s.tau *= correction;
  mDust *= correction;
  budget *= correction;
  // Stratify in enclosed mass. Correct the small quadrature error
  // from sampling D/G at each stratum centre below.
  const molecular = Math.round(count * (p.pool[0]! + p.pool[1]!)) - clouds.length;
  const atomic = Math.round(count * p.pool[2]!);
  const halo = count - clouds.length - molecular - atomic;
  const cdf = new Float64Array(bins);
  for (const phase of ['H2', 'HI', 'ep'] as const) {
    const n = phase === 'H2' ? molecular : phase === 'HI' ? atomic : halo;
    let total = 0, dustTotal = 0;
    for (const [i, a] of t.rings.entries()) {
      const mass = phase === 'HI' ? a.mHI : phase === 'ep' ? a.mH2 : a.mH2 * (1 - fraction);
      total += mass;
      dustTotal += phase === 'ep' ? mass / t.mH2 * t.ep * t.dustMass : mass * a.dg * (1 - t.ep);
      cdf[i] = total;
    }
    const start = splats.length;
    // Rotate through the interpolated conditional CDF in rank.
    const shift = random(seed, start, 1);
    let assigned = 0;
    for (let j = 0; j < n; j++) {
      const i = start + j;
      const { index, fraction } = quantile(cdf, (j + random(seed, i, 0)) * total / n);
      const a = t.rings[index]!, area = Math.PI * (a.hi ** 2 - a.lo ** 2) * 1e6;
      const r = Math.sqrt(a.lo ** 2 + fraction * area / (Math.PI * 1e6));
      const row = radialPair(t, r);
      const angle = azimuth(row, phase === 'HI', (shift + j * goldenStep) % 1);
      const sheet = phase === 'H2' || (phase === 'HI' && i % 2 === 0);
      const phi = shockAngle(field, r, angle, !sheet ? 0 : i % 3 === 0 ? .32 : 1.08);
      const surface = phase === 'HI' ? t.profiles.sigmaHI(r) : t.profiles.sigmaH2(r);
      const width = p.sheetWidth * (phase === 'H2' ? .35 : phase === 'HI' && i % 2 === 0 ? .58 : 1) *
        Math.sqrt((phase === 'HI' ? t.profiles.masses.mHI : t.mH2) / (n * surface));
      const mass = total / n;
      const dust = phase === 'ep' ? dustTotal / n : mass * row.dg * (1 - t.ep);
      assigned += dust;
      add(i, phase, index, r, phi, mass, dust, width);
    }
    // Preserve the exact phase integral despite sampling the metallicity
    // at discrete positions. Never borrow mass from another phase.
    const factor = assigned ? dustTotal / assigned : 1;
    for (let i = start; i < splats.length; i++) {
      const s = splats[i]!;
      budget += turn * (factor - 1) * s.tau * columnArea(s.sx, s.sy, s.sz);
      s.tau *= factor;
    }
    mDust += dustTotal - assigned;
  }
  return { splats, diagnostics: { clouds, clamps, mDust, mHI, mH2, budget } };
}
