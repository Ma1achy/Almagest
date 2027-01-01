import * as det from '../../../../../../core/math/det';
import { params as p } from '../../data/params';
import { MYR_PER_KPC_PER_KMS } from '../../../../../../core/physics/dynamics/units';
import { randF32 } from '../../../../../../core/random/rng';
import { STREAM_PHOTO_DUST } from '../../../../../../universe/stream/names';
import { isAccepted } from '../../../generator';
import * as accepted from '../../../generator/gas/field';
import { barSense } from '../flow/bar-row';
import { orbitPoint } from '../flow/bar';
import { discStructure, structureAt, wanderWidth } from '../flow/disc-structure';
import { evalSpurPoint } from '../../../subsystems/disc/spurs';
import { feathersAt } from '../flow/feathers';
import { evalSpiralKinematics, smoothstep01, spiralArmAngleAtR, type GalaxyStructureContext } from '../../../subsystems/disc-pattern';
import { turn } from './azimuth';
import { leverArm } from './rings';
import { armPatterns, AnalyticDiscGas } from '../field';

function front(c: GalaxyStructureContext, k: number, r: number, phaseShift: number) {
  const centre = spiralArmAngleAtR(c, k, r / c.units.kpcPerUnit, phaseShift);
  const s = discStructure(c), width = wanderWidth(r) / leverArm(c, r);
  const first = centre + width * structureAt(s, r, centre, 0, true, false).shift;
  return centre + width * structureAt(s, r, first, 0, true, false).shift;
}

function laneGeometry(c: GalaxyStructureContext, field: AnalyticDiscGas, catalogue: boolean) {
  const pitch = det.atan(c.tanPitch);
  const length = Math.max(.25, c.params.barLen);
  const bar: { r: number; phi: number; slope: number; width: number; depth: number }[] = [];
  const flow = field.tables.bar, sense = barSense(c), toScene = flow ? length / flow.length : 0;
  for (const q of c.wBar && flow ? flow.ridge : []) {
    bar.push({ r: q.r * toScene, phi: c.barAngleRad + sense * q.theta, slope: 0, width: q.width * toScene, depth: q.depth });
  }
  for (const [i, point] of bar.entries()) {
    const l = bar[Math.max(0, i - 1)]!, h = bar[Math.min(bar.length - 1, i + 1)]!;
    point.slope = (h.phi - l.phi) / (h.r - l.r || 1);
  }
  const barSpurs: { r: number[]; phi: number[] }[] = [];
  if (flow && bar.length > 2) {
    let at = bar[0]!.r + .05 * length, n = 0;
    while (at < .92 * length) {
      const k = flow.ridge.findIndex(q => q.r * toScene >= at);
      if (k < 0) break;
      const q = flow.ridge[k]!;
      let best = flow.orbits[0]!, err = Infinity;
      for (const o of flow.orbits) {
        const e = Math.abs(orbitPoint(o, q.theta).r - q.r);
        if (e < err) { err = e; best = o; }
      }
      const reach = (p.barSpurMin + p.barSpurSpan * randF32(c.params.seed, STREAM_PHOTO_DUST, n, 58)) * flow.length;
      const r: number[] = [], phi: number[] = [];
      let travelled = 0, last = orbitPoint(best, q.theta), sign = 0;
      for (let j = 1; j <= 96 && travelled < reach; j++) {
        const next = orbitPoint(best, q.theta + j * Math.PI / 192);
        const dr = next.r - last.r;
        if (sign && Math.sign(dr) !== sign) break;
        sign = Math.sign(dr) || sign;
        travelled += det.hypot(dr, .5 * (next.r + last.r) * (next.theta - last.theta));
        r.push(last.r * toScene);
        phi.push(c.barAngleRad + sense * last.theta);
        last = next;
      }
      if (r.length > 3) {
        if (r[0]! > r[r.length - 1]!) { r.reverse(); phi.reverse(); }
        barSpurs.push({ r, phi });
      }
      at += (p.barSpurGap + p.barSpurGap * 1.5 * randF32(c.params.seed, STREAM_PHOTO_DUST, n++, 59)) * length;
    }
  }
  const patternSpeed = field.model.sample('omega', c.rCorotation * field.kpcPerUnit);
  const frame = catalogue ? accepted.featherFrame(c) : undefined;
  const byRadius = frame && accepted.spurIndex(frame);
  return { frame: frame ?? c, length, bar, barSpurs, byRadius, pitch, sin: det.sin(pitch), patternSpeed };
}

const catalogueGeometry = new WeakMap<AnalyticDiscGas, ReturnType<typeof laneGeometryWithWeights>>();
const measuredGeometry = new WeakMap<AnalyticDiscGas, ReturnType<typeof laneGeometryWithWeights>>();
function laneGeometryWithWeights(field: AnalyticDiscGas, catalogue: boolean) {
  return armPatterns(field.frame).map(({ ctx, weight }) => ({ ...laneGeometry(ctx, field, catalogue), weight }));
}

// source: Reid+2014 (BeSSeL parallaxes, Sagittarius arm)
const ARM_GATHER = 0.6;
export function shockSite(
  field: AnalyticDiscGas, r: number, phi: number, feather: boolean, upstreamMyr = 0, stream = 0, catalogue = isAccepted(field.frame.params),
) {
  const geometry = catalogue ? catalogueGeometry : measuredGeometry;
  const shockFront = catalogue ? accepted.front : front;
  let patterns = geometry.get(field);
  if (!patterns) geometry.set(field, patterns = laneGeometryWithWeights(field, catalogue));
  const radius = r / field.kpcPerUnit;
  let delta = 0, ridge = 0, bend = 0;
  const offset = (angle: number) => {
    const t = angle - phi;
    return t - turn * Math.round(t / turn);
  };
  for (const { frame: c, weight, length, bar, barSpurs, byRadius, pitch, sin, patternSpeed } of patterns) {
    const u = radius / length;
    const barred = c.wBar * (1 - smoothstep01(.96, 1.08, u));
    const kin = evalSpiralKinematics(c, radius);
    const activity = weight * (1 - barred) * (.94 + .06 * kin.shockGate) *
      smoothstep01(0, .78, c.params.armStrength) * (1 - .9 * c.wFlocc);
    const base = -c.winding * pitch;
    function attract(d: number, reach: number, strength: number, tangent: number, gather = 1) {
      if (Math.abs(d) >= reach) return;
      const w = strength * (1 - smoothstep01(.68, 1, Math.abs(d) / reach));
      delta += w * gather * d;
      ridge += w;
      bend += w * (tangent - base);
    }
    if (barred && bar.length > 1 && radius > bar[0]!.r) {
      let j = 1;
      while (j < bar.length - 1 && bar[j]!.r < radius) j++;
      const a = bar[j - 1]!, b = bar[j]!;
      const slope = (b.phi - a.phi) / (b.r - a.r);
      const angle = a.phi + (radius - a.r) * slope;
      const u = (radius - a.r) / (b.r - a.r);
      const gradient = a.slope * (1 - u) + b.slope * u;
      const tangent = -c.winding * det.atan2(1, c.winding * radius * gradient);
      const depth = a.depth * (1 - u) + b.depth * u, width = a.width * (1 - u) + b.width * u;
      const collect = smoothstep01(1.2, 3, depth);
      const strength = weight * barred * collect * smoothstep01(bar[0]!.r, bar[0]!.r + .1 * length, radius);
      const reach = Math.min(1.5, p.barCapture * width / radius);
      if (feather && barSpurs.length) {
        for (const sp of barSpurs) {
          const n = sp.r.length;
          if (!(radius > sp.r[0]! && radius < sp.r[n - 1]!)) continue;
          let k = 1;
          while (k < n - 1 && sp.r[k]! < radius) k++;
          const f = (radius - sp.r[k - 1]!) / (sp.r[k]! - sp.r[k - 1]! || 1);
          const at = sp.phi[k - 1]! + f * (sp.phi[k]! - sp.phi[k - 1]!);
          const s = (k - 1 + f) / (n - 1);
          const g = (sp.phi[k]! - sp.phi[k - 1]!) / (sp.r[k]! - sp.r[k - 1]! || 1);
          const fade = weight * barred * (1 - smoothstep01(.6, 1, s));
          attract(offset(at), reach, .95 * fade, -c.winding * det.atan2(1, c.winding * radius * g));
          attract(offset(at + Math.PI), reach, .95 * fade, -c.winding * det.atan2(1, c.winding * radius * g));
        }
      }
      attract(offset(angle), reach, .98 * strength, tangent);
      attract(offset(angle + Math.PI), reach, .98 * strength, tangent);
    }
    if (!activity || !c.armsEff) continue;
    if (feather && byRadius && c.spurs.length) {
      const reach = Math.min(1.1, 2.65 / r);
      for (const { i, dr } of byRadius.get(Math.floor(10 * radius)) ?? []) {
        if (i % 2 !== stream) continue;
        const sp = c.spurs[i]!;
        const launch = sp.kinematics!;
        const s = (radius - sp.r0) / dr;
        if (!(s > 0 && s < 1)) continue;
        const pt = evalSpurPoint(c, i, s);
        const d = offset(pt.phi);
        if (Math.abs(d) >= reach) continue;
        const host = shockFront(c, sp.armIdx, r, kin.dustPhaseRad);
        const lag = c.winding * (host - pt.phi);
        const trailing = smoothstep01(0, .09, lag * r * sin) *
          (1 - smoothstep01(.35, .5, lag * c.armsEff / turn));
        const relative = pt.tangentAngle - pt.phi;
        const tangent = det.atan2(det.sin(relative), det.cos(relative)) - c.winding * Math.PI / 2;
        const fade = smoothstep01(0, .06, dr) *
          trailing * (1 - smoothstep01(.55, 1, s));
        attract(d, reach, activity * fade * (.95 + .05 * launch.shockGate), tangent);
      }
    } else if (feather && !catalogue && c.armsEff) {
      const reach = Math.min(1.1, 1.2 / r), bow = wanderWidth(r) / leverArm(c, r) * structureAt(discStructure(c), r, phi, 0).shift;
      for (const f of feathersAt(c, field.model, r, 1)) {
        if (f.site % 2 !== stream) continue;
        const relative = -c.winding * det.atan2(1, c.winding * r * f.slope);
        attract(offset(f.phi + bow), reach, activity * smoothstep01(0, .6, f.gain), relative);
      }
    } else {
      const reach = Math.min(Math.PI, 3.8 / c.armsEff, 1.22 / (sin * r));
      const next = evalSpiralKinematics(c, (r + .02) / field.kpcPerUnit);
      const lead = upstreamMyr ? c.winding * (field.model.sample('omega', r) - patternSpeed) *
        upstreamMyr / MYR_PER_KPC_PER_KMS * (1 - barred) : 0;
      for (let k = 0; k < c.armsEff; k++) {
        const angle = shockFront(c, k, r, kin.dustPhaseRad + lead);
        const d = offset(angle);
        if (Math.abs(d) >= reach) continue;
        const slope = (shockFront(c, k, r + .02, next.dustPhaseRad + lead) - angle) / .02;
        attract(d, reach, .99 * activity, -c.winding * det.atan2(1, c.winding * r * slope), catalogue ? 1 : ARM_GATHER);
      }
    }
  }
  const norm = Math.max(1, ridge);
  return { phi: phi + delta / norm, ridge: ridge / norm, bend: bend / norm };
}
