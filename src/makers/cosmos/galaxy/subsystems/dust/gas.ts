import * as det from '../../../../../core/math/det';
import { params as p } from '../../physics/data/params';
import { columnArea, cloudOpticalDepth } from '../../physics/dust-budget';
import { cloudCatalogue, goldenStep, quantile, random } from '../../physics/gas/clouds';
import { eddyStrain, bins, type AnalyticDiscGas } from '../../physics/gas/field';
import { azimuth, modulation, radialPair } from '../../physics/gas/structure/columns';
import { localBubble, type Bubble } from '../../physics/gas/structure/layers';
import { shockSite } from '../../physics/gas/structure/shocks';
import { columnSigma } from '../../physics/gas/flow/turbulence';
import { dispersionHI, dispersionH2, verticalAt } from '../../physics/gas/flow/vertical';
import { MIN_VOLUME_SIGMA, MYR_PER_KPC_PER_KMS } from '../../../../../core/physics/dynamics/units';
import { mat3ToQuat } from '../../../../../core/physics/frames/rotation';
import { smoothstep01, type GalaxyStructureContext } from '../galaxy-field';
import { evalYoungMidplaneZ } from '../disc/warp';
import { quatFromTangentAndNormal } from '../disc/rotation';

const turn = Math.PI * 2;
const half = Math.sqrt(2 * Math.LN2);

type Shells = GalaxyStructureContext['superbubbles'];
function shellLookup(ctx: GalaxyStructureContext, soft: number) {
  const cells = new Map<number, Shells>();
  const cell = (x: number) => Math.max(-1024, Math.min(1023, Math.floor(x * 8)));
  for (const b of ctx.superbubbles) {
    const reach = Math.max(b.radius * b.aspect * p.rimBound, b.radius + 2 * (soft + .48 * b.radius));
    const lo = cell(b.x - reach), hi = cell(b.x + reach);
    const bottom = cell(b.y - reach), top = cell(b.y + reach);
    if ((hi - lo + 1) * (top - bottom + 1) > 256) return () => ctx.superbubbles;
    for (let x = lo; x <= hi; x++) for (let y = bottom; y <= top; y++) {
      const key = 2048 * x + y;
      const list = cells.get(key);
      if (list) list.push(b);
      else cells.set(key, [b]);
    }
  }
  const empty: Shells = [];
  return (x: number, y: number) => cells.get(2048 * cell(x) + cell(y)) ?? empty;
}

function sweep(shells: Shells, ctx: GalaxyStructureContext, x: number, y: number, i: number, u: number) {
  let xOut = x, yOut = y;
  const gate = smoothstep01(p.sweepStart, p.sweepEnd, ctx.params.knots);
  if (gate && i % 10 < p.sweptPerTen) for (const b of shells) {
    const dx = x - b.x, dy = y - b.y, bound = b.radius * b.aspect * p.rimBound;
    if (Math.abs(dx) > bound || Math.abs(dy) > bound) continue;
    const c = det.cos(b.angleRad), s = det.sin(b.angleRad);
    const a = (dx * c + dy * s) / b.aspect, v = dy * c - dx * s;
    const theta = det.atan2(v, a);
    const radius = b.radius * (1 + b.harmA2 * det.cos(2 * theta + b.harmP2) +
      b.harmA3 * det.cos(3 * theta + b.harmP3));
    const q = det.hypot(a, v) / radius;
    if (q < 1) {
      const scale = 1 + gate * (1 - smoothstep01(.75, 1, q)) *
        ((p.rimStart + p.rimWidth * u) / Math.max(p.rimFloor, q) - 1);
      xOut += dx * (scale - 1);
      yOut += dy * (scale - 1);
    }
  }
  return [xOut, yOut] as const;
}

export function shearShape(a0: number, angle: number, gamma: number) {
  const c = det.cos(angle), s = det.sin(angle);
  const xx0 = a0 * a0 * c * c + s * s, yy = a0 * a0 * s * s + c * c, xy0 = (a0 * a0 - 1) * c * s;
  const xx = xx0 + 2 * gamma * xy0 + gamma * gamma * yy, xy = xy0 + gamma * yy;
  const mean = (xx + yy) / 2, root = det.hypot((xx - yy) / 2, xy);
  return { aspect: Math.sqrt((mean + root) / Math.max(mean - root, 1e-12)), angle: .5 * det.atan2(2 * xy, xx - yy) };
}

function eigen(a: number[][]) {
  const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 12; sweep++) {
    for (const [p0, q0] of [[0, 1], [0, 2], [1, 2]] as const) {
      const apq = a[p0]![q0]!;
      if (Math.abs(apq) < 1e-30) continue;
      const theta = (a[q0]![q0]! - a[p0]![p0]!) / (2 * apq);
      const tn = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(tn * tn + 1), s = tn * c;
      for (let k = 0; k < 3; k++) {
        const akp = a[k]![p0]!, akq = a[k]![q0]!;
        a[k]![p0] = c * akp - s * akq;
        a[k]![q0] = s * akp + c * akq;
      }
      for (let k = 0; k < 3; k++) {
        const apk = a[p0]![k]!, aqk = a[q0]![k]!;
        a[p0]![k] = c * apk - s * aqk;
        a[q0]![k] = s * apk + c * aqk;
      }
      for (let k = 0; k < 3; k++) {
        const vkp = v[k]![p0]!, vkq = v[k]![q0]!;
        v[k]![p0] = c * vkp - s * vkq;
        v[k]![q0] = s * vkp + c * vkq;
      }
    }
  }
  return { values: [a[0]![0]!, a[1]![1]!, a[2]![2]!], vectors: v };
}

function carve(b: Bubble, centre: [number, number, number], axes: [number, number, number],
  q: [number, number, number, number]) {
  const d = [centre[0] - b.centre[0], centre[1] - b.centre[1], centre[2] - b.centre[2]];
  let distance = det.hypot(d[0]!, d[1]!, d[2]!);
  if (distance < 1e-9) { d[0] = 1; distance = 1e-9; }
  const u = d.map(x => x / distance);
  const height = u[2]! > 0 ? b.north : b.south;
  const wall = 1 / det.hypot(det.hypot(u[0]!, u[1]!) / b.radius, u[2]! / height);
  const reach = Math.max(...axes) * 2;
  if (distance > wall + reach) return { centre, axes, orientation: q };
  const [x, y, z, w] = q;
  const m = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
    [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
    [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]];
  const cov = [0, 1, 2].map(i => [0, 1, 2].map(j => m[i]![0]! * m[j]![0]! * det.whole(axes[0], 2) +
    m[i]![1]! * m[j]![1]! * det.whole(axes[1], 2) + m[i]![2]! * m[j]![2]! * det.whole(axes[2], 2)));
  const cu = cov.map(row => row[0]! * u[0]! + row[1]! * u[1]! + row[2]! * u[2]!);
  const along = cu[0]! * u[0]! + cu[1]! * u[1]! + cu[2]! * u[2]!;
  const thin = Math.max(Math.sqrt(along) * Math.min(1, Math.max(0, distance - wall) / (2 * Math.sqrt(along))),
    Math.max(...axes) / p.aspect, b.shell / 4);
  const placed = Math.max(distance, wall + 2 * thin);
  if (placed === distance && thin * thin >= along) return { centre, axes, orientation: q };
  const out: [number, number, number] = [b.centre[0] + u[0]! * placed, b.centre[1] + u[1]! * placed, b.centre[2] + u[2]! * placed];
  const s2 = Math.min(1, thin * thin / along);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) cov[i]![j]! -= (1 - s2) * cu[i]! * cu[j]! / along;
  const { values, vectors } = eigen(cov);
  const order = [0, 1, 2].sort((i, j) => values[j]! - values[i]!);
  const thinnest = Math.max(MIN_VOLUME_SIGMA, Math.sqrt(Math.max(values[order[2]!]!, 0)));
  const sigmas = order.map(k => Math.max(thinnest, Math.min(p.aspect * thinnest, Math.sqrt(Math.max(values[k]!, 0)))));
  const columns = order.map(k => [vectors[0]![k]!, vectors[1]![k]!, vectors[2]![k]!]);
  const c0 = columns[0]!, c1 = columns[1]!;
  const c2 = [c0[1]! * c1[2]! - c0[2]! * c1[1]!, c0[2]! * c1[0]! - c0[0]! * c1[2]!, c0[0]! * c1[1]! - c0[1]! * c1[0]!];
  const r = Float32Array.of(c0[0]!, c1[0]!, c2[0]!, c0[1]!, c1[1]!, c2[1]!, c0[2]!, c1[2]!, c2[2]!);
  return { centre: out, axes: sigmas as [number, number, number], orientation: mat3ToQuat(r) };
}

export function emitGasFieldDust(field: AnalyticDiscGas, count: number, _activation: number) {
  const t = field.tables, ctx = field.frame, seed = ctx.params.seed >>> 0;
  const pc = 1000 * t.kpcPerUnit;
  const nearby = shellLookup(ctx, .035 / field.kpcPerUnit);
  const clouds = cloudCatalogue(field, Math.round(count * p.pool[0]!), seed);
  const resolved = clouds.reduce((sum, c) => sum + c.mass, 0);
  const fraction = Math.min(.85, resolved / t.mH2);
  const scale = resolved ? fraction * t.mH2 / resolved : 1;
  const clamps = Number(scale < 1 - 1e-9);
  let mDust = 0, mHI = 0, mH2 = 0, budget = 0;
  const cloudRows: { x:number; y:number; z:number; sx:number; sy:number; sz:number;
    orientation: number[]; tau:number; detail:number; index:number; phase:string }[] = [];
  function add(i: number, phase: 'cloud' | 'HI' | 'H2' | 'ep', index: number,
    r: number, phi: number, gas: number, dust: number, width: number, ridge = 0, bend = 0, cold = false) {
    const v = verticalAt(t.vertical, r)[phase === 'HI' ? 'HI' : 'H2'];
    const u = random(seed, i, 2), sign = u < .5 ? -1 : 1;
    const q = Math.abs(2 * u - 1);
    const { index: j, fraction } = quantile(v.cdf, q);
    const next = quantile(v.next, q);
    const rank = j - 1 + fraction;
    const chill = cold ? Math.min(1, p.sigmaCold / dispersionHI(r / t.profiles.r25)) : 1;
    const height = phase === 'ep' ? -1000 * t.epHeight * det.log(Math.max(1e-12, 1 - q))
      : (rank + v.blend * (next.index - 1 + next.fraction - rank)) * v.step * chill;
    const rms = phase === 'ep' ? Math.SQRT2 * 1000 * t.epHeight : chill * v.rms;
    const inner = 1 - smoothstep01(.7, 3, r);
    const lifted = phase === 'ep';
    if (lifted) width = 122 + 78 * random(seed, i, 5);
    const thickness = cold ? .58 + .12 * inner : phase === 'HI' ? .93 : .90 + .10 * inner;
    const sheet = cold || phase === 'H2' || phase === 'cloud';
    const aligned = smoothstep01(.40, .94, ridge);
    const splash = sheet ? 1 + (p.shockSplash - 1) * aligned : 1;
    const vertical = lifted ? width / Math.sqrt(p.aspect) :
      Math.min(width, splash * thickness * rms, splash * v.hwhm / half);
    let sz = Math.max(MIN_VOLUME_SIGMA, vertical / pc);
    if (sheet) {
      const mixingPc = (58 + 45 * inner) * (1 - .48 * aligned);
      width = det.hypot(width, mixingPc, inner * Math.sqrt(dust / 4));
    }
    const loose = 1.28 + 1.18 * random(seed, i, 12);
    const sheared = shearShape(loose, Math.PI * (random(seed, i, 9) - .5),
      ctx.winding * random(seed, i, 15) * eddyStrain(field.model, r));
    const aspect = sheared.aspect + (p.aspect - sheared.aspect) * aligned;
    let stretch = Math.sqrt(aspect);
    if (lifted) stretch = Math.sqrt(p.aspect);
    else if (!sheet) {
      const jump = Math.max(1, modulation(radialPair(t, r), 'W', phi));
      stretch = Math.sqrt(Math.min(p.aspect, jump * sheared.aspect));
    }
    let sy = Math.max(MIN_VOLUME_SIGMA, sz / p.aspect, Math.min(width / stretch / pc, p.aspect * sz));
    const major = sheet ? aspect * sy : Math.max(sy, width * stretch / pc);
    let sx = Math.min(major, p.aspect * Math.min(sy, sz));
    let x = r * det.cos(phi) / field.kpcPerUnit, y = r * det.sin(phi) / field.kpcPerUnit;
    if (phase === 'HI' || phase === 'H2') [x, y] = sweep(nearby(x, y), ctx, x, y, i, random(seed, i, 3));
    const wave = sheet ? .77 * (1 - .78 * inner) : lifted ? 0 : .34;
    const displacement = wave ? det.sin((3.2 * x + 2.4 * y) * t.kpcPerUnit + seed)
      + det.sin((1.4 * x - 5.1 * y) * t.kpcPerUnit - seed) : 0;
    const offset = sign * height * Math.sqrt(1 - wave * wave) + wave * rms * displacement;
    let z = evalYoungMidplaneZ(ctx, det.hypot(x, y), det.atan2(y, x)) +
      offset * Math.sqrt(Math.max(0, 1 - det.whole((sz * pc / rms), 2))) / pc;
    const arm = -ctx.winding * det.atan(ctx.tanPitch);
    let tangent = phi + (lifted ? arm : arm + (1 - aligned) * (-sheared.angle - arm));
    let slope = 0;
    if (sheet) {
      tangent += bend;
      slope = (2 * random(seed, i, 4) - 1) * Math.min(.35, rms / (sx * pc));
    }
    if (lifted) {
      slope = sign * (.6 + 2 * random(seed, i, 4));
    }
    // The shell breaks out vertically, where the layer is thin; the dense
    // natal gas stays in the layer and is swept sideways into a rim
    // tangent to the bubble (Weaver+1977; Kim & Ostriker 2018), not lifted
    // into a column. Thin it radially to the shell and lay it along the rim.
    const front = phase === 'cloud' ? shells.get(i) : undefined;
    if (front && front.z !== undefined) {
      const dx = x - front.x, dy = y - front.y;
      const distance = det.hypot(dx, dy, 6 / pc);
      const push = det.hypot(1, front.radius / distance) - 1;
      x += dx * push;
      y += dy * push;
      const swept = smoothstep01(0, 1, front.radius / distance);
      if (swept > 0) {
        const turnTo = det.atan2(dy, dx) - tangent;
        tangent += swept * (turnTo - Math.PI * Math.round(turnTo / Math.PI));
        slope *= 1 - swept;
        const thin = Math.min(sy, sz);
        sx = Math.min(p.aspect * thin, Math.max(sx, swept * front.radius));
        sz = Math.min(sz, Math.max(sy, sz * (1 - swept)));
      }
    }
    let orientation = quatFromTangentAndNormal(-det.sin(tangent), det.cos(tangent), slope);
    // source: Zucker+2022 (Local Bubble)
    if (bubble && phase !== 'ep') {
      const carved = carve(bubble, [x, y, z], [sx, sy, sz], orientation);
      [x, y, z] = carved.centre;
      [sx, sy, sz] = carved.axes;
      orientation = carved.orientation;
    }
    const tau = cloudOpticalDepth(dust, sx, sy, sz, t.kpcPerUnit);
    // source: Heyer linewidth; 10/100/8000 K sound speeds
    const molecular = phase === 'cloud' || phase === 'H2';
    const u25 = r / t.profiles.r25;
    const velocity = phase === 'cloud' ? clouds[i]!.sigmaV :
      molecular ? dispersionH2(u25, t.profiles) : dispersionHI(u25);
    const mach = Math.sqrt(3) * velocity / (molecular ? .19 : cold ? .8 : 7.2);
    const detail = 2 + columnSigma(mach) * (sheet ? .16 + (.48 - .32 * inner) * aligned : .20);
    cloudRows.push({ x, y, z, sx, sy, sz, orientation, tau, detail, index, phase });
    mDust += dust;
    if (phase === 'HI') mHI += gas;
    else if (phase !== 'ep') mH2 += gas;
    budget += turn * tau * columnArea(sx, sy, sz);
  }
  const shells = new Map(ctx.superbubbles.map(b => [b.parentRank, b]));
  const bubble = localBubble(ctx, t.kpcPerUnit);
  for (const [i, c] of clouds.entries()) {
    c.mass *= scale;
    c.radius *= Math.sqrt(scale);
    c.sigmaV *= det.pow(scale, .25);
    const dg = radialPair(t, c.r).dg;
    const shell = (shells.get(i)?.radius ?? 0) * pc;
    const drift = 1000 * dispersionH2(c.r / t.profiles.r25, t.profiles) * p.lifetime / MYR_PER_KPC_PER_KMS;
    const size = p.cloudWidth * c.radius * det.pow2((2 * random(seed, i, 13) - 1));
    const dispersed = (1 - c.ridge) * drift * (.12 + .78 * det.pow(random(seed, i, 14), .4));
    const width = det.hypot(size, shell / Math.sqrt(6), dispersed);
    add(i, 'cloud', c.index, c.r, c.phi, c.mass, c.mass * dg * (1 - t.ep), width, c.ridge, c.bend);
  }
  const cloudDust = mDust;
  const molecularDust = t.rings.reduce((s, a) => s + a.mH2 * a.dg * (1 - t.ep), 0);
  const correction = cloudDust ? molecularDust * fraction / cloudDust : 1;
  for (const s of cloudRows) s.tau *= correction;
  mDust *= correction;
  budget *= correction;
  const molecular = Math.round(count * (p.pool[0]! + p.pool[1]!)) - clouds.length;
  const atomic = Math.round(count * p.pool[2]!);
  const halo = count - clouds.length - molecular - atomic;
  const cdf = new Float64Array(bins);
  for (const phase of ['H2', 'HI', 'ep'] as const) {
    const n = phase === 'H2' ? molecular : phase === 'HI' ? atomic : halo;
    let total = 0, dustTotal = 0;
    for (const [i, a] of t.rings.entries()) {
      const mass = phase === 'HI' ? a.mHI : phase === 'ep' ? a.mH2 * a.lift : a.mH2 * (1 - fraction);
      total += mass;
      dustTotal += phase === 'ep' ? mass / t.mH2 * t.ep * t.dustMass : mass * a.dg * (1 - t.ep) * (phase === 'HI' ? a.coldMean : 1);
      cdf[i] = total;
    }
    const start = cloudRows.length;
    const shift = random(seed, start, 1);
    let assigned = 0;
    for (let j = 0; j < n; j++) {
      const i = start + j;
      const { index, fraction } = quantile(cdf, (j + random(seed, i, 0)) * total / n);
      const a = t.rings[index]!, area = Math.PI * (det.whole(a.hi, 2) - det.whole(a.lo, 2)) * 1e6;
      const r = Math.sqrt(det.whole(a.lo, 2) + fraction * area / (Math.PI * 1e6));
      const row = radialPair(t, r);
      const angle = azimuth(row, phase === 'HI', (shift + j * goldenStep) % 1);
      const cold = phase === 'HI' && i % 2 === 0;
      const sheet = phase === 'H2' || cold;
      const age = phase === 'HI' ? .1 * p.lifetime : -(i % 3) * p.lifetime / 24;
      const { phi, ridge, bend } = sheet ? shockSite(field, r, angle, random(seed, i, 10) < .42, age, (i >> 1) % 2)
        : { phi: angle, ridge: 0, bend: 0 };
      const surface = phase === 'HI' ? t.profiles.sigmaHI(r) : t.profiles.sigmaH2(r);
      const loose = 1 - smoothstep01(.35, .95, ridge);
      // Unshocked cold atomic gas between the arms is a sheared,
      // overlapping web that covers its annulus on the packet scale
      // (CNM covering factor of order unity above ~100 pc: Heiles &
      // Troland 2003; Kalberla & Kerp 2009), so a loose atomic parcel
      // spreads over nearly its full share of the area and the gaps keep
      // a low contrast. Molecular parcels stay clumpy.
      const filling = sheet ? (phase === 'H2' ? .078 + loose * (.32 + .27 * random(seed, i, 11))
        : .12 + loose * (.62 + .24 * random(seed, i, 11))) : 1;
      const width = p.sheetWidth * filling *
        Math.sqrt((phase === 'HI' ? t.profiles.masses.mHI : t.mH2) / (n * surface));
      const mass = total / n;
      let carry = phase === 'HI' ? row.a.coldMean + row.f * (row.b.coldMean - row.a.coldMean) : 1;
      if (phase === 'HI' && t.profiles.ring && r > p.sunR) {
        const cnm = modulation(row, 'cold', angle);
        const outer = 2 * (cold ? cnm : p.warmDust * (1 - cnm));
        carry += (outer - carry) * smoothstep01(0, 1, r - p.sunR);
      }
      const dust = phase === 'ep' ? dustTotal / n : mass * row.dg * (1 - t.ep) * carry;
      assigned += dust;
      add(i, phase, index, r, phi, mass, dust, width, ridge, bend, cold);
    }
    const factor = assigned ? dustTotal / assigned : 1;
    for (let i = start; i < cloudRows.length; i++) {
      const s = cloudRows[i]!;
      budget += turn * (factor - 1) * s.tau * columnArea(s.sx, s.sy, s.sz);
      s.tau *= factor;
    }
    mDust += dustTotal - assigned;
  }
  return { nearby, cloudRows, diagnostics: { clouds, clamps, mDust, mHI, mH2, budget } };
}
