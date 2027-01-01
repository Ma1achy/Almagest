import * as det from '../../../../../../core/math/det';
import { heightMoment } from '../../../scene/disc-height';
import { sampleExponentialRadius } from '../../../scene/stellar/places';
import { invSoftplusF32 } from '../../writer';
import { lightOf } from '../starfield/points';
import { discMetals, KNOT_LIFE, thickMetals, YOUNG_LIFE, youngPlace } from '../../../physics/galaxy-model';
import { SCENE_RD } from '../../../../../../core/physics/dynamics/units';
import { randF32 } from '../../../../../../core/random/rng';
import { STREAM_PHOTO_STELLAR, STREAM_PHOTO_VARIATION } from '../../../../../../universe/stream/names';
import { barTipRadius, spiralArmAngleAtR, evalBarSweptGap, evalSpiralPotentialResponse, smoothstep01 } from '../../galaxy-field';
import { evalSpiralResponse } from '../../disc/stellar-response';
import { boxMullerF32 } from '../../disc/rotation';
import { evalDiscWarpZ } from '../../disc/warp';
import { evalTngStellarPopulation } from '../../disc/features';
import type { stellarPlan } from './allocation';

const ID_DISC = 400000;

export interface DiscStars {
  readonly thick: Uint8Array;
  readonly lum1e6LsunR: Float64Array;
  readonly height: Float64Array;
  readonly radius: Float64Array;
  readonly recent: Uint8Array;
  readonly logAge: Float64Array;
  readonly logZ: Float64Array;
}

// source: e0d9805e3 subsystems/diffuse-stellar.ts and generator/accepted/diffuse-stellar.ts, disc light, age, metals and the ratio of disc mass taken by the bar to total light.
export function discStars(plan: ReturnType<typeof stellarPlan>, barML = 0): DiscStars | undefined {
  const {
    ctx, totalStellarLum1e6LsunR, light, catalogue, field,
    dispersed, isPureIrregular, barVal, trapping, mixing, mix, bend,
    wDisc, births, nDisc, p, seed, stellarML, discAge,
  } = plan;
  // 5. Pour-Imani (2016) Dual-Population Thin + Thick Exponential Stellar Disc + Buta Bar-Swept Cavity!
  if (!(nDisc > 0 && wDisc + field > 1e-6)) return undefined;
  const aStr = Math.min(Math.max(p.armStrength, 0), 1) * smoothstep01(0, 1, p.arms);
  const rotation = randF32(seed, STREAM_PHOTO_VARIATION, 57, 0);
  const offset = randF32(seed, STREAM_PHOTO_VARIATION, 57, 1);
  const dWeights = new Float64Array(nDisc);
  const heights = new Float64Array(nDisc), ages = new Float64Array(nDisc), metals = new Float64Array(nDisc), mls = new Float64Array(nDisc), radii = new Float64Array(nDisc);
  let youngMass = 0, fieldMass = 0, thinMass = 0, thickMass = 0;
  const massMetallicity = .24 * det.tanh(det.log10(light.stellarMass) - 10.4), youngestOld = catalogue || !(field > 0) ? 0 : 9.01;
  const isField = (i: number) => field + dispersed > 0 && i % 5 === 3;
  const isYoung = (i: number) => dispersed > 0 && i % 15 === 3;
  let youngSum = 0, fieldSum = 0, dWSum = 0;
  const lop = p.lopsidedM1 ?? 0;
  const vdi = p.clumpVdi ?? 0;
  const ram = Math.min(Math.max(p.ramPressure ?? 0, 0), 1.0);

  const nIrrCenters = 7;
  const irrCenters: [number, number, number, number][] = [];
  if (isPureIrregular) {
    for (let c = 0; c < nIrrCenters; c++) {
      const rr = 0.25 + 1.55 * randF32(seed, STREAM_PHOTO_VARIATION, 700 + c, 0);
      const aa = 2.0 * Math.PI * randF32(seed, STREAM_PHOTO_VARIATION, 700 + c, 1);
      const zz = (randF32(seed, STREAM_PHOTO_VARIATION, 700 + c, 2) - 0.5) * 0.35;
      const rad = 0.22 + 0.38 * randF32(seed, STREAM_PHOTO_VARIATION, 700 + c, 3);
      irrCenters.push([rr * det.cos(aa), ctx.hand * rr * det.sin(aa), zz, rad]);
    }
  }

  const lowMass = 1 / (1 + det.pow((light.stellarMass / 1e10), .68));
  const thickLight = .065 + .21 * lowMass;
  const breakRadius = p.discBreakRadius === undefined
    ? 2.15 + .88 * randF32(seed, STREAM_PHOTO_VARIATION, 59, 0)
    : Math.max(1.2, Math.min(4, p.discBreakRadius));
  const slope = p.discBreak ?? 1.05 + .75 * det.sin(seed * 1.33);
  const mScale = p.arms > 2 ? 2.0 / Math.sqrt(p.arms * 2) : 1.0;

  const armCount = Math.max(1, Math.min(ctx.armsEff, p.arms));
  const whole = Math.floor(armCount);
  const blend = smoothstep01(whole, whole + 1, armCount);
  const start = .24 + ctx.wBar * (barTipRadius(ctx) - .24);
  const wave = p.scaffoldOnly ? 0 : aStr;
  const focus = smoothstep01(0, .45, wave);
  const multi = smoothstep01(2, 3, p.arms);
  const shock = trapping + (1 - trapping) * (.48 + .38 * multi) * focus * (1 - .8 * ctx.wFlocc);
  // A coherent m=1 response in the underlying disc, distinct from
  // the editable radial distortion. Grow towards the outer disc
  // (Rix & Zaritsky 1995). Normalize each light pool after weighting.
  const m1 = wave * (1 - .55 * multi) * smoothstep01(0, .55, p.vary ?? .42)
    * (.19 + .11 * randF32(seed, STREAM_PHOTO_VARIATION, 59, 1));
  const { hand } = ctx, direction = hand * ctx.arms[0]!.beat;
  const residuals: number[] = [];
  const transient = mixing * smoothstep01(0, .38, p.vary ?? .42) * (1 - .6 * multi);
  for (let i = 0; i < nDisc; i++) {
    const id = ID_DISC + i;
    const isThick = !isPureIrregular && i % 5 === 0;
    const u1 = Math.max(randF32(seed, STREAM_PHOTO_STELLAR, id, 0), 1e-6);
    const u2 = Math.max(randF32(seed, STREAM_PHOTO_STELLAR, id, 1), 1e-6);
    const lane = i % 5;
    const sample = (i - lane) / 5;
    const u = (offset + .2 * lane + sample * .7548776662466927) % 1;
    const t = Math.max(1e-10, -det.log(1 - .998 * u));
    let radius = sampleExponentialRadius(u);
    let r = radius * SCENE_RD * (isThick ? 1.16 : .92);
    let phi = hand * 2 * Math.PI * ((rotation + .4 * lane + sample * .5698402909980532) % 1);

    const segment = !isPureIrregular && i % 5 === 1 && wave > 0;
    let knot = 0;
    let segmentWeight = 0, segmentPitch = ctx.tanPitch, width = 1, crest = 0;
    if (segment) {
      const originalR = r, originalPhi = phi;
      const scatter = boxMullerF32(u1, u2);
      if (i % 10 === 1) {
        const arc = ctx.flocWavelets[Math.floor(i / 10) % ctx.flocWavelets.length]!;
        const along = (u - .5) * 3 * arc.dPhiHalf;
        segmentPitch = arc.tanPitchLocal;
        phi = arc.phi0 + hand * along;
        r = arc.r0 * det.exp(ctx.winding * hand * along * segmentPitch + .055 * scatter);
        segmentWeight = (.15 + 1.6 * ctx.wFlocc) * arc.amp * r * det.exp(1.65 - r / SCENE_RD);
      } else {
        r = start + .38 * radius + barVal * (.46 * t - .38 * radius);
        const pick = randF32(seed, STREAM_PHOTO_STELLAR, id, 7);
        const k = Math.floor(pick * whole);
        const angle = spiralArmAngleAtR(ctx, k, r);
        const other = blend ? Math.floor(pick * (whole + 1)) : k;
        const next = other === k ? angle : spiralArmAngleAtR(ctx, other, r);
        const phase = (1 - blend) * ctx.arms[k]!.beat + blend * ctx.arms[other]!.beat;
        const compression = det.sin(9*r + phase) + .75 * det.sin(17*r - 2*phase);
        const azimuth = angle + blend * (next - angle);
        const beat = hand * (1 - .6 * multi) * det.sin(azimuth - direction - ctx.winding * 1.65 * (r - start));
        const envelope = smoothstep01(start, start + .5, r);
        width = 1 - .22 * compression + .16 * beat * envelope;
        crest = smoothstep01(.15, 1.6, compression);
        phi = azimuth + ctx.winding * envelope * ((.28 - .15 * shock) * beat * mScale + .065 * compression)
          + hand * scatter * width * (.055 + .29 * p.armWidth);
        segmentPitch *= (1 - blend) * ctx.arms[k]!.pitchMult + blend * ctx.arms[other]!.pitchMult;
        const launch = barVal * (1 - smoothstep01(start, start + .38, r));
        const distance = r - start;
        const packets = det.sin(78 * distance + phase + det.sin(32 * distance))
          + .68 * det.sin(121 * distance - phase);
        knot = shock * focus * smoothstep01(.01, .07, distance)
          * smoothstep01(.18, 1.15, packets);
        phi -= hand * .82 * knot * scatter * width * (.055 + .29 * p.armWidth);
        crest += (1 - crest) * knot;
        segmentPitch *= 1 - .5 * launch;
        const outerStream = trapping * envelope;
        const packet = det.sin(14 * distance + 2 * phase + .85 * det.sin(9 * r - phase));
        const loss = transient * envelope * smoothstep01(-.25, .82, packet);
        phi += hand * bend * det.cos(azimuth - ctx.barAngleRad) * (1 - envelope);
        phi += hand * transient * (.21 * packet * envelope
          + .28 * launch * det.sin(phase) * smoothstep01(0, .11, distance));
        const weak = .5 - .5 * det.cos(azimuth - direction - ctx.winding * 3 * distance);
        const gap = smoothstep01(-.25, .8, det.sin(19 * distance + phase)
          + .45 * det.sin(33 * distance - phase));
        const occupancy = smoothstep01(-.8, .75, packets);
        const drift = trapping * Math.min(1, lop * 3) * smoothstep01(.05, .4, distance);
        phi += hand * drift * (.21 * det.sin(17 * distance + phase) + .13 * scatter);
        const disperse = outerStream * gap * (1 - knot);
        width *= 1 + 1.4 * disperse + .7 * loss;
        phi += hand * .16 * disperse * scatter;
        phi += ctx.winding * outerStream * .065 * det.sin(31 * distance + phase);
        segmentWeight = .30 * (1 - .76 * loss) * (1 - .83 * disperse) * (1 - ctx.wFlocc) * (1.28 + .68 * compression * (1 - launch) + launch * mix(1.45, .62 + .54 * det.cos(phase)))
          * (1 - .81 * beat * envelope)
          * (1 + outerStream * ((2.8 * occupancy + .52) * (1 - .79 * weak) - 1));
      }
      r = originalR + focus * (r - originalR);
      phi = originalPhi + focus * (phi - originalPhi);
    }

    if (lop > 0) {
      r *= 1.0 + lop * 0.42 * det.tanh(r) * det.cos(phi - hand * 0.6);
    }

    const gZ = boxMullerF32(
      randF32(seed, STREAM_PHOTO_STELLAR, id, 3),
      randF32(seed, STREAM_PHOTO_STELLAR, id, 4),
    );
    const zThick = (catalogue ? 1 : 1.2533) * (isThick ? Math.max(p.thick * mix(2.15, 1.58), 0.045)
      : Math.max(p.thick * mix(.68, .55) * (1 - mix(.8, .69) * knot), .015));
    const flare = 1 + mix(.16 * Math.max(r - 1.5, 0), .38 * smoothstep01(1.45, 2.65, r));
    let x = r * det.cos(phi);
    let y = r * det.sin(phi);
    let z = evalDiscWarpZ(ctx, r, phi) + gZ * zThick * flare;

    if (isPureIrregular && irrCenters.length > 0 && i % 4 !== 0) {
      const cc = irrCenters[i % irrCenters.length]!;
      const gx = boxMullerF32(u1, randF32(seed, STREAM_PHOTO_STELLAR, id, 6));
      const gy = boxMullerF32(u2, randF32(seed, STREAM_PHOTO_STELLAR, id, 7));
      x = cc[0] + gx * cc[3];
      y = cc[1] + hand * gy * cc[3];
      z = cc[2] + gZ * cc[3] * 0.52;
      r = det.hypot(x, y);
      phi = det.atan2(y, x);
    }

    const sp =
      segment || isThick || isPureIrregular
        ? { ridge: segment ? .68 * focus : 0, spurRidge: 0, nearestArm: 0, tangentAngle: phi + ctx.winding * (Math.PI * .5 - (segment ? det.atan(segmentPitch) : 0)) }
        : evalSpiralResponse(ctx, r, phi, 0, residuals);
    const uPop = randF32(seed, STREAM_PHOTO_STELLAR, id, 5);
    const armBoost = isThick ? 0 : Math.min(sp.ridge + 0.5 * sp.spurRidge, 1.0) * aStr;
    let [logAge, logZ] = evalTngStellarPopulation(
      ctx,
      r,
      isThick ? p.thick * 2.0 : Math.abs(gZ) * zThick,
      isPureIrregular ? 0.65 : (segment ? .08 + 2.15 * crest : .32) * armBoost,
      uPop,
    );
    const outer = smoothstep01(1.6, 3.4, r / SCENE_RD) * (.38 - .12 * trapping), midplane = discMetals(light.stellarMass, r / SCENE_RD);
    if (catalogue) {
      const enrichment = isThick ? 0 : .21 * Math.min(Math.abs(gZ) * zThick / Math.max(p.thick, .02), 1.2);
      logZ = Math.min(.25, Math.max(-1.45, logZ + enrichment + massMetallicity - .24 * Math.min(r, 2) - outer));
    } else logZ = Math.min(.25, (isThick ? thickMetals(light.stellarMass) : midplane) + .16 * (uPop - .5));
    if (!isThick && !segment) logAge += trapping * light.activity * .54 * (uPop - .5);
    logAge += .45 * smoothstep01(breakRadius * SCENE_RD, (breakRadius + 2) * SCENE_RD, r) * (1 - smoothstep01(9.5, 10, logAge));
    const emerging = crest * crest * focus * light.activity * smoothstep01(.3, .9, uPop);
    logAge += emerging * (8.1 - logAge) * smoothstep01(p.quenchRadius ?? 0, (p.quenchRadius ?? 0) + .25, r);
    if (isThick) {
      // Yoachim & Dalcanton (2006) / TNG50: high-|z| thick stellar discs are strictly old (>5.5 Gyr).
      logAge = Math.max(logAge, 9.74 + 0.28 * uPop);
      if (catalogue) logZ = Math.min(logZ, -0.32);
    }
    if ((vdi > 1e-3 || isPureIrregular) && !isThick) {
      const boost = Math.max(vdi, p.irregularMode ?? 0);
      logAge = Math.max(7.25, logAge - 1.2 * boost);
      logZ = Math.max(-1.05, logZ - 0.45 * boost);
    }

    // Buta (2017) bar-swept kidney-bean cavity evacuation & age quenching beside the bar shaft!
    const barGap = isThick || isPureIrregular ? 1 : .85 + .15 * evalBarSweptGap(ctx, x, y);
    logAge += Math.min(Math.max(0, 10.05 - logAge), .36 * (1 - barGap));

    const youngGasBorn = 1.0 - smoothstep01(7.65, 8.25, logAge);
    if (ram > 1e-4 && youngGasBorn > 1e-3 && !isThick && r > 1.05) {
      const cRam = det.cos(ctx.ramAngleRad);
      const sRam = det.sin(ctx.ramAngleRad);
      const windDot = det.cos(phi - ctx.ramAngleRad);
      const effRam = ram * youngGasBorn;
      if (windDot < 0) {
        const comp = 1.0 - 0.22 * effRam * Math.min((r - 1.05) * 0.6, 1.0) * -windDot;
        x *= comp;
        y *= comp;
      } else {
        const tail = effRam * 0.92 * det.pow(Math.max(r - 0.98, 0), 1.25) * windDot;
        x += cRam * tail;
        y += sRam * tail;
        z -= 0.14 * tail;
      }
    }

    let normW = 1;
    if (segment) {
      const crowding = .22 + .28 * smoothstep01(start, start + .65, r)
        + (4.15 - 1.52 * barVal) * smoothstep01(2.6 * SCENE_RD, 3.25 * SCENE_RD, r)
        + .62 * barVal + 1.5 * (shock - trapping) * (1 - smoothstep01(1.3, 1.9, r));
      normW = barGap * (1 - focus + wave * segmentWeight * crowding * (1 + 1.25 * knot));
    } else if (!isThick && !isPureIrregular) {
      const pot = evalSpiralPotentialResponse(ctx, r, phi, residuals);
      const response = shock * wave * smoothstep01(start - .15, start + .35, r);
      normW *= 1 + response * (2.1 * pot - .72);
      const packet = .72 + .28 * det.sin(12*r + 3*hand*phi + seed);
      const young = 1 - smoothstep01(8.35, 9.45, logAge);
      const ridge = sp.ridge * packet + 1.25 * sp.spurRidge;
      normW *= barGap * (1 + aStr * (.12 * pot +
        (.12 + .18 * young + .55 * ctx.wFlocc + (isField(i) ? .25 * trapping : 0)) * ridge));
    }

    const edge = Math.max(0, Math.min(9, r / SCENE_RD) - breakRadius);
    normW *= (isThick ? 5 * thickLight : 1.25 * (1 - thickLight)) *
      det.exp(-(isThick ? 0 : slope) * edge * edge / (.26 + edge));
    const rim = trapping * focus * smoothstep01(2.65, 3.85, r / SCENE_RD);
    normW *= 1 - rim * (isThick ? .36 : segment ? .87 : .55);
    if (!isThick && !isPureIrregular) {
      const swept = trapping *
        (1 - smoothstep01(.78, 1.26, r / Math.max(.25, p.barLen)));
      normW *= 1 - (isField(i) ? .99 : .39) * swept;
    }
    if (!isPureIrregular && m1 > 0) {
      const phase = phi - direction;
      const response = hand * (det.sin(phase) + .36 * det.sin(3 * phase - ctx.winding * 7 * r));
      normW *= 1 - m1 * smoothstep01(.65, 2.25, r / SCENE_RD) * response;
    }
    if (lop > 0 && !isPureIrregular) {
      const tide = Math.min(1, lop) * smoothstep01(1.3, 2.9, r / SCENE_RD);
      normW *= 1 + tide * (segment ? .98 : .68) * det.cos(phi - hand * .6);
    }
    let ml: number;
    if (isYoung(i)) {
      const age = 1 + (YOUNG_LIFE - 1) * randF32(seed, STREAM_PHOTO_VARIATION, 58, i);
      normW *= births![age < KNOT_LIFE ? 0 : 1]! * youngPlace(age).dispersed / stellarML(6 + det.log10(age), 0);
      logAge = 6 + det.log10(age);
      logZ = midplane;
      ml = stellarML(logAge, logZ);
      youngSum += normW;
      youngMass += normW * ml;
    } else if (isField(i)) {
      if (!catalogue) {
        const age = YOUNG_LIFE + (1000 - YOUNG_LIFE) * randF32(seed, STREAM_PHOTO_VARIATION, 58, i);
        normW /= stellarML(6 + det.log10(age), 0);
        logAge = 6 + det.log10(age);
        logZ = midplane;
      } else {
        logAge = light.fieldAge + light.activity * (.32 * (1 - smoothstep01(1, breakRadius, r / SCENE_RD)) + .72 * (uPop - .5));
        logZ = Math.max(-1.45, Math.min(.25, .08 + massMetallicity - .35 * Math.min(r, 2) - outer));
      }
      ml = stellarML(logAge, logZ);
      fieldSum += normW;
      fieldMass += normW * ml;
    } else {
      logAge = Math.max(logAge, youngestOld);
      ml = stellarML(logAge, logZ);
      dWSum += normW;
      if (isThick) thickMass += normW * ml; else thinMass += normW * ml;
    }
    ages[i] = logAge; metals[i] = logZ; mls[i] = ml; radii[i] = det.hypot(x, y);
    dWeights[i] = normW;
    if (id % 5 && Math.abs(Math.fround(x)) <= 2.5 * SCENE_RD) {
      const width = Math.fround(zThick * (segment ? 2.4 - 1.6 * knot : 1));
      heights[i] = heightMoment(Math.fround(z), Math.max(width, Math.fround(1e-4)));
    }
  }
  let discMass = plan.discMass - barML;
  if (youngSum) discMass -= dispersed * youngMass / youngSum;
  if (fieldSum) discMass += (light.field + light.resolved) / light.diffuse * (plan.tracerML - fieldMass / fieldSum);
  const target = discMass * dWSum / Math.max(wDisc, 1e-9) - thickMass, lane = (i: number) => !isPureIrregular && i % 5 === 0;
  let scaleML = Math.max(.01, target / Math.max(1e-9, thinMass));
  for (let pass = 0; pass < 4 && scaleML > 1; pass++) {
    let capped = 0, free = thinMass;
    for (let i = 0; i < nDisc; i++) {
      if (isField(i) || lane(i)) continue;
      const limit = stellarML(10.15, metals[i]!);
      if (scaleML * mls[i]! > limit) { capped += dWeights[i]! * limit; free -= dWeights[i]! * mls[i]!; }
    }
    if (free <= 1e-6 * thinMass || target - capped <= 1.00001 * scaleML * free) break;
    scaleML = (target - capped) / free;
  }
  const discScale = totalStellarLum1e6LsunR * (wDisc + (fieldSum ? 0 : field) + (youngSum ? 0 : dispersed)) / Math.max(dWSum, 1e-8);
  const fieldScale = fieldSum ? totalStellarLum1e6LsunR * field / fieldSum : 0;
  const youngScale = youngSum ? totalStellarLum1e6LsunR * dispersed / youngSum : 0;
  const thick = new Uint8Array(nDisc), recent = new Uint8Array(nDisc);
  for (let i = 0; i < nDisc; i++) {
    const own = isField(i) || lane(i);
    dWeights[i]! *= isYoung(i) ? youngScale : isField(i) ? fieldScale : discScale;
    if (!own) ages[i] = Math.max(youngestOld, discAge(scaleML * mls[i]!, metals[i]!));
    thick[i] = lane(i) ? 1 : 0;
    recent[i] = isYoung(i) ? 2 : isField(i) ? 1 : 0;
  }
  return { thick, recent, lum1e6LsunR: dWeights, height: heights, radius: radii, logAge: ages, logZ: metals };
}

export function discHeight(plan: ReturnType<typeof stellarPlan>) {
  const stars = discStars(plan), { light, catalogue } = plan, resolved = catalogue && light.field > 0 ? 1 + light.resolved / light.field : 1;
  let moment = 0, weight = 0;
  stars?.height.forEach((height, i) => {
    if (!height) return;
    const log = Math.fround(invSoftplusF32(stars.lum1e6LsunR[i]!));
    if (log < -16) return;
    const luminosity = lightOf(log) * (stars.recent[i] === 1 ? resolved : 1);
    moment += luminosity * height;
    weight += luminosity;
  });
  return weight ? moment / weight : undefined;
}
