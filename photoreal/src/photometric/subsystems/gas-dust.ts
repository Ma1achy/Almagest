import { params as p } from '../physics/data/params';
import { columnArea, splatTau } from '../physics/dust-budget';
import { cloudCatalogue, goldenStep, quantile, random } from '../physics/gas/clouds';
import { bins, type AnalyticDiscGas } from '../physics/gas/gas-field';
import { columnSigma } from '../physics/gas/turbulence';
import { dispersionHI, dispersionH2, verticalAt } from '../physics/gas/vertical';
import { MIN_VOLUME_SIGMA, MYR_PER_KPC_PER_KMS } from '../physics/units';
import { evalDiscWarpZ, quatFromTangentAndNormal, smoothstep01, type GalaxyStructureContext } from './galaxy-field';

const turn = Math.PI * 2;
const half = Math.sqrt(2 * Math.LN2);

// Legacy cavities only displace material. A swept rim cannot change
// the assigned mass or consume the resolved molecular clouds.
function sweep(ctx: GalaxyStructureContext, x: number, y: number, i: number, u: number) {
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
      const scale = 1 + gate * ((p.rimStart + p.rimWidth * u) / Math.max(p.rimFloor, q) - 1);
      return [b.x + dx * scale, b.y + dy * scale] as const;
    }
  }
  return [x, y] as const;
}

export function emitGasFieldDust(field: AnalyticDiscGas, count: number, activation: number) {
  const t = field.tables, ctx = field.frame, seed = ctx.params.seed >>> 0;
  const pc = 1000 * t.kpcPerUnit;
  const clouds = cloudCatalogue(field, Math.round(count * p.pool[0]!), seed);
  const draw = new Float64Array(bins), remaining = new Float64Array(bins);
  const entrance = (i: number) => Math.min(1, Math.max(0, activation * clouds.length - i));
  for (let i = 0; i < clouds.length; i++) draw[clouds[i]!.index]! += clouds[i]!.mass * entrance(i);
  let clamps = 0;
  t.rings.forEach((a, i) => {
    if (draw[i]! > a.mH2) clamps++;
    remaining[i] = Math.max(0, a.mH2 - draw[i]!);
  });
  let mDust = 0, mHI = 0, mH2 = 0, budget = 0;
  const splats: { x:number; y:number; z:number; sx:number; sy:number; sz:number;
    orientation: number[]; tau:number; detail:number; index:number; phase:string }[] = [];
  function add(i: number, phase: 'cloud' | 'HI' | 'H2' | 'ep', index: number,
    r: number, phi: number, gas: number, dust: number, width: number) {
    const v = verticalAt(t.vertical, r)[phase === 'HI' ? 'HI' : 'H2'];
    const u = random(seed, i, 2), sign = u < .5 ? -1 : 1;
    const q = Math.abs(2 * u - 1);
    const { index: j, fraction } = quantile(v.cdf, q);
    const height = phase === 'ep' ? -1000 * p.epHeight * Math.log(Math.max(1e-12, 1 - q))
      : (j - 1 + fraction) * v.step;
    const rms = phase === 'ep' ? Math.SQRT2 * 1000 * p.epHeight : v.rms;
    // The GPU broadens sub-resolution axes before computing its volume.
    // Apply that floor here so it never boosts the assigned cross-section.
    const sz = Math.max(MIN_VOLUME_SIGMA, Math.min(width, phase === 'ep' ? 1000 * p.epHeight : v.hwhm / half, rms) / pc);
    const shear = .5 * field.model.sample('gamma', r) * field.model.sample('omega', r);
    // The principal extension of a simple shear is the largest
    // singular value of [[1,0],[-Gamma Omega t,1]]. The spiral shock
    // compresses the normal direction by its local column jump.
    const strain = shear * p.lifetime / MYR_PER_KPC_PER_KMS;
    const ring = t.rings[index]!;
    const jump = Math.max(1, ring.W[Math.floor(phi * bins / turn) % bins]!);
    const stretch = Math.sqrt(Math.min(p.aspect, jump * (Math.hypot(1, strain) + strain)));
    const sy = Math.max(MIN_VOLUME_SIGMA, sz / p.aspect, Math.min(width / stretch / pc, p.aspect * sz));
    const sx = Math.min(Math.max(sy, width * stretch / pc), p.aspect * Math.min(sy, sz));
    let x = r * Math.cos(phi) / field.kpcPerUnit, y = r * Math.sin(phi) / field.kpcPerUnit;
    if (phase === 'HI' || phase === 'H2') [x, y] = sweep(ctx, x, y, i, random(seed, i, 3));
    const z = evalDiscWarpZ(ctx, Math.hypot(x, y), Math.atan2(y, x)) +
      sign * height * Math.sqrt(Math.max(0, 1 - (sz * pc / rms) ** 2)) / pc;
    const tangent = phi - ctx.winding * Math.atan(ctx.tanPitch);
    const orientation = quatFromTangentAndNormal(-Math.sin(tangent), Math.cos(tangent), 0);
    const tau = splatTau(dust, sx, sy, sz, t.kpcPerUnit);
    // Heyer linewidth for resolved GMCs, layer dispersion for diffuse
    // gas. Isothermal sound speeds at 10 K (H2) and 8000 K (warm HI).
    const molecular = phase === 'cloud' || phase === 'H2';
    const u25 = r / t.profiles.r25;
    const velocity = phase === 'cloud' ? clouds[i]!.sigmaV :
      molecular ? dispersionH2(u25) : dispersionHI(u25);
    const mach = Math.sqrt(3) * velocity / (molecular ? .19 : 7.2);
    // Values >= 2 tag physical dust in the packed microDetail lane.
    const detail = 2 + columnSigma(mach);
    splats.push({ x, y, z, sx, sy, sz, orientation, tau, detail, index, phase });
    mDust += dust;
    if (phase === 'HI') mHI += gas;
    else if (phase !== 'ep') mH2 += gas;
    budget += turn * tau * columnArea(sx, sy, sz);
  }
  for (const [i, c] of clouds.entries()) {
    const a = t.rings[c.index]!;
    const mass = c.mass * entrance(i) * Math.min(1, a.mH2 / draw[c.index]!);
    add(i, 'cloud', c.index, c.r, c.phi, mass, mass * a.dg * (1 - t.ep), p.cloudWidth * c.radius);
  }
  // Stratify in enclosed mass. Correct the small quadrature error
  // from sampling D/G at each stratum centre below.
  const molecular = Math.round(count * (p.pool[0]! + p.pool[1]!)) - clouds.length;
  const atomic = Math.round(count * p.pool[2]!);
  const halo = count - clouds.length - molecular - atomic;
  const cdf = new Float64Array(bins), angle = new Float64Array(bins);
  for (const phase of ['H2', 'HI', 'ep'] as const) {
    const n = phase === 'H2' ? molecular : phase === 'HI' ? atomic : halo;
    let total = 0, dustTotal = 0;
    for (const [i, a] of t.rings.entries()) {
      const mass = phase === 'HI' ? a.mHI : phase === 'ep' ? a.mH2 : remaining[i]!;
      total += mass;
      dustTotal += phase === 'ep' ? mass / t.mH2 * t.ep * t.dustMass : mass * a.dg * (1 - t.ep);
      cdf[i] = total;
    }
    const start = splats.length;
    // Radii increase monotonically, so the conditional distribution is
    // shared by every sample in a ring. Rotate through that CDF in rank.
    const shift = random(seed, start, 1);
    let assigned = 0, lastRing = -1, sum = 0;
    for (let j = 0; j < n; j++) {
      const i = start + j;
      const { index, fraction } = quantile(cdf, (j + random(seed, i, 0)) * total / n);
      const a = t.rings[index]!, area = Math.PI * (a.hi ** 2 - a.lo ** 2) * 1e6;
      const r = Math.sqrt(a.lo ** 2 + fraction * area / (Math.PI * 1e6));
      const weights = phase === 'HI' ? a.HI : a.H2;
      if (lastRing !== index) {
        lastRing = index;
        sum = 0;
        for (let k = 0; k < bins; k++) angle[k] = sum += weights[k]!;
      }
      const az = quantile(angle, ((shift + j * goldenStep) % 1) * sum);
      const phi = turn * (az.index + az.fraction) / bins;
      const expected = n * (cdf[index]! - (cdf[index - 1] ?? 0)) / (total || 1);
      const width = p.sheetWidth * Math.sqrt(area / Math.max(1, expected));
      const mass = total / n;
      const dust = phase === 'ep' ? dustTotal / n : mass * a.dg * (1 - t.ep);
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
