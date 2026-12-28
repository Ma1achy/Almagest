import { VolumeKind } from '../../../types';
import { KNOT_LIFE, YOUNG_LIFE, discMetals, thickMetals, youngPlace } from '../../../physics/galaxy-model';
import { SCENE_RD } from '../../../../../core/physics/dynamics/dynamics-units';
import { randF32 } from '../../../../../core/random/rng';
import { STREAM_PHOTO_STELLAR, STREAM_PHOTO_VARIATION } from '../../../../../universe/stream/names';
import { SplatComponent } from '../../../types';
import { barTipRadius, spiralArmAngleAtR, evalBarSweptGap, evalSpiralPotentialResponse, smoothstep01 } from '../../galaxy-field';
import { evalSpiralResponse } from '../../disc/stellar-response';
import { boxMullerF32 } from '../../disc/rotation';
import { evalDiscWarpZ } from '../../disc/warp';
import { evalTngStellarPopulation } from '../../disc/features';
import type { stellarPlan } from './allocation';

const ID_DISC = 400000;

export function emitDisc(plan: ReturnType<typeof stellarPlan>) {
  let {
    writer, ctx, totalStellarLum1e6LsunR, light, catalogue, field,
    dispersed, isPureIrregular, barVal, trapping, mixing, mix, bend,
    wDisc, tracerML, births, discMass, nDisc, p, seed, stellarML,
    discAge
  } = plan;
  let fieldSlot: ((index: number) => boolean) | undefined;
  // 5. Pour-Imani (2016) Dual-Population Thin + Thick Exponential Stellar Disc + Buta Bar-Swept Cavity!
  if (nDisc > 0 && wDisc + field > 1e-6) {
    const aStr = Math.min(Math.max(p.armStrength, 0), 1) * smoothstep01(0, 1, p.arms);
    const rotation = randF32(seed, STREAM_PHOTO_VARIATION, 57, 0);
    const offset = randF32(seed, STREAM_PHOTO_VARIATION, 57, 1);
    const dWeights = new Float64Array(nDisc);
    const dRec = new Float32Array(nDisc * 8);
    const support = new Float32Array(nDisc);
    const isField = (i: number) => field + dispersed > 0 && i % 5 === 3;
    const isYoung = (i: number) => dispersed > 0 && i % 15 === 3;
    let youngSum = 0, youngMass = 0;
    const youngestOld = !catalogue && field > 0 ? 9.01 : 0;
    const massMetallicity = .24 * Math.tanh(Math.log10(light.stellarMass) - 10.4);
    let fieldSum = 0, fieldMass = 0, dWSum = 0, thinMass = 0, thickMass = 0;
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
        irrCenters.push([rr * Math.cos(aa), rr * Math.sin(aa), zz, rad]);
      }
    }

    const lowMass = 1 / (1 + (light.stellarMass / 1e10) ** .68);
    const thickLight = .065 + .21 * lowMass;
    const breakRadius = p.discBreakRadius === undefined
      ? 2.15 + .88 * randF32(seed, STREAM_PHOTO_VARIATION, 59, 0)
      : Math.max(1.2, Math.min(4, p.discBreakRadius));
    const slope = p.discBreak ?? 1.05 + .75 * Math.sin(seed * 1.33);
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
    const direction = ctx.arms[0]!.beat;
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
      const t = Math.max(1e-10, -Math.log(1 - .998 * u));
      let radius = t + Math.sqrt(2 * t);
      for (let j = 0; j < 3; ++j) radius -= (radius - Math.log1p(radius) - t) * (1 + radius) / radius;
      let r = radius * SCENE_RD * (isThick ? 1.16 : .92);
      let phi = 2 * Math.PI * ((rotation + .4 * lane + sample * .5698402909980532) % 1);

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
          phi = arc.phi0 + along;
          r = arc.r0 * Math.exp(ctx.winding * along * segmentPitch + .055 * scatter);
          segmentWeight = (.15 + 1.6 * ctx.wFlocc) * arc.amp * r * Math.exp(1.65 - r / SCENE_RD);
        } else {
          r = start + .38 * radius + barVal * (.46 * t - .38 * radius);
          const pick = randF32(seed, STREAM_PHOTO_STELLAR, id, 7);
          const k = Math.floor(pick * whole);
          const angle = spiralArmAngleAtR(ctx, k, r);
          const other = blend ? Math.floor(pick * (whole + 1)) : k;
          const next = other === k ? angle : spiralArmAngleAtR(ctx, other, r);
          const phase = (1 - blend) * ctx.arms[k]!.beat + blend * ctx.arms[other]!.beat;
          const compression = Math.sin(9*r + phase) + .75 * Math.sin(17*r - 2*phase);
          const azimuth = angle + blend * (next - angle);
          const beat = (1 - .6 * multi) * Math.sin(azimuth - direction - ctx.winding * 1.65 * (r - start));
          const envelope = smoothstep01(start, start + .5, r);
          width = 1 - .22 * compression + .16 * beat * envelope;
          crest = smoothstep01(.15, 1.6, compression);
          phi = azimuth + ctx.winding * envelope * ((.28 - .15 * shock) * beat * mScale + .065 * compression)
            + scatter * width * (.055 + .29 * p.armWidth);
          segmentPitch *= (1 - blend) * ctx.arms[k]!.pitchMult + blend * ctx.arms[other]!.pitchMult;
          const launch = barVal * (1 - smoothstep01(start, start + .38, r));
          const distance = r - start;
          const packets = Math.sin(78 * distance + phase + Math.sin(32 * distance))
            + .68 * Math.sin(121 * distance - phase);
          knot = shock * focus * smoothstep01(.01, .07, distance)
            * smoothstep01(.18, 1.15, packets);
          phi -= .82 * knot * scatter * width * (.055 + .29 * p.armWidth);
          crest += (1 - crest) * knot;
          segmentPitch *= 1 - .5 * launch;
          const outerStream = trapping * envelope;
          const packet = Math.sin(14 * distance + 2 * phase + .85 * Math.sin(9 * r - phase));
          const loss = transient * envelope * smoothstep01(-.25, .82, packet);
          phi += bend * Math.cos(azimuth - ctx.barAngleRad) * (1 - envelope);
          phi += transient * (.21 * packet * envelope
            + .28 * launch * Math.sin(phase) * smoothstep01(0, .11, distance));
          const weak = .5 - .5 * Math.cos(azimuth - direction - ctx.winding * 3 * distance);
          const gap = smoothstep01(-.25, .8, Math.sin(19 * distance + phase)
            + .45 * Math.sin(33 * distance - phase));
          const occupancy = smoothstep01(-.8, .75, packets);
          const drift = trapping * Math.min(1, lop * 3) * smoothstep01(.05, .4, distance);
          phi += drift * (.21 * Math.sin(17 * distance + phase) + .13 * scatter);
          const disperse = outerStream * gap * (1 - knot);
          width *= 1 + 1.4 * disperse + .7 * loss;
          phi += .16 * disperse * scatter;
          phi += ctx.winding * outerStream * .065 * Math.sin(31 * distance + phase);
          segmentWeight = .30 * (1 - .76 * loss) * (1 - .83 * disperse) * (1 - ctx.wFlocc) * (1.28 + .68 * compression * (1 - launch) + launch * mix(1.45, .62 + .54 * Math.cos(phase)))
            * (1 - .81 * beat * envelope)
            * (1 + outerStream * ((2.8 * occupancy + .52) * (1 - .79 * weak) - 1));
        }
        r = originalR + focus * (r - originalR);
        phi = originalPhi + focus * (phi - originalPhi);
      }

      if (lop > 0) {
        r *= 1.0 + lop * 0.42 * Math.tanh(r) * Math.cos(phi - 0.6);
      }

      const gZ = boxMullerF32(
        randF32(seed, STREAM_PHOTO_STELLAR, id, 3),
        randF32(seed, STREAM_PHOTO_STELLAR, id, 4),
      );
      const zThick = (catalogue ? 1 : 1.2533) * (isThick ? Math.max(p.thick * mix(2.15, 1.58), 0.045)
        : Math.max(p.thick * mix(.68, .55) * (1 - mix(.8, .69) * knot), .015));
      const flare = 1 + mix(.16 * Math.max(r - 1.5, 0), .38 * smoothstep01(1.45, 2.65, r));
      let x = r * Math.cos(phi);
      let y = r * Math.sin(phi);
      let z = evalDiscWarpZ(ctx, r, phi) + gZ * zThick * flare;

      if (isPureIrregular && irrCenters.length > 0 && i % 4 !== 0) {
        const cc = irrCenters[i % irrCenters.length]!;
        const gx = boxMullerF32(u1, randF32(seed, STREAM_PHOTO_STELLAR, id, 6));
        const gy = boxMullerF32(u2, randF32(seed, STREAM_PHOTO_STELLAR, id, 7));
        x = cc[0] + gx * cc[3];
        y = cc[1] + gy * cc[3];
        z = cc[2] + gZ * cc[3] * 0.52;
        r = Math.hypot(x, y);
        phi = Math.atan2(y, x);
      }

      const sp =
        segment || isThick || isPureIrregular
          ? { ridge: segment ? .68 * focus : 0, spurRidge: 0, nearestArm: 0, tangentAngle: phi + ctx.winding * (Math.PI * .5 - (segment ? Math.atan(segmentPitch) : 0)) }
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
      const outer = smoothstep01(1.6, 3.4, r / SCENE_RD) * (.38 - .12 * trapping);
      if (catalogue) {
        const enrichment = isThick ? 0 : .21 * Math.min(Math.abs(gZ) * zThick / Math.max(p.thick, .02), 1.2);
        logZ = Math.min(.25, Math.max(-1.45, logZ + enrichment + massMetallicity - .24 * Math.min(r, 2) - outer));
      } else {
        const metals = isThick ? thickMetals(light.stellarMass) : discMetals(light.stellarMass, r / SCENE_RD);
        logZ = Math.min(.25, metals + .16 * (uPop - .5));
      }
      const inflow = smoothstep01(0, 90, p.stellarTimeMyr ?? 0) * (1 - smoothstep01(.35, 1.3, r));
      logAge -= inflow * light.activity * (1.72 - uPop);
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
        const cRam = Math.cos(ctx.ramAngleRad);
        const sRam = Math.sin(ctx.ramAngleRad);
        const windDot = Math.cos(phi - ctx.ramAngleRad);
        const effRam = ram * youngGasBorn;
        if (windDot < 0) {
          const comp = 1.0 - 0.22 * effRam * Math.min((r - 1.05) * 0.6, 1.0) * -windDot;
          x *= comp;
          y *= comp;
        } else {
          const tail = effRam * 0.92 * Math.pow(Math.max(r - 0.98, 0), 1.25) * windDot;
          x += cRam * tail;
          y += sRam * tail;
          z -= 0.14 * tail;
        }
      }

      const armNarrow = armBoost;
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
        const packet = .72 + .28 * Math.sin(12*r + 3*phi + seed);
        const young = 1 - smoothstep01(8.35, 9.45, logAge);
        const ridge = sp.ridge * packet + 1.25 * sp.spurRidge;
        normW *= barGap * (1 + aStr * (.12 * pot +
          (.12 + .18 * young + .55 * ctx.wFlocc + (isField(i) ? .25 * trapping : 0)) * ridge));
      }

      const edge = Math.max(0, Math.min(9, r / SCENE_RD) - breakRadius);
      normW *= (isThick ? 5 * thickLight : 1.25 * (1 - thickLight)) *
        Math.exp(-(isThick ? 0 : slope) * edge * edge / (.26 + edge));
      const rim = trapping * focus * smoothstep01(2.65, 3.85, r / SCENE_RD);
      normW *= 1 - rim * (isThick ? .36 : segment ? .87 : .55);
      if (!isThick && !isPureIrregular) {
        const swept = trapping *
          (1 - smoothstep01(.78, 1.26, r / Math.max(.25, p.barLen)));
        normW *= 1 - (isField(i) ? .99 : .39) * swept;
      }
      if (!isPureIrregular && m1 > 0) {
        const phase = phi - direction;
        const response = Math.sin(phase) + .36 * Math.sin(3 * phase - ctx.winding * 7 * r);
        normW *= 1 - m1 * smoothstep01(.65, 2.25, r / SCENE_RD) * response;
      }
      if (lop > 0 && !isPureIrregular) {
        const tide = Math.min(1, lop) * smoothstep01(1.3, 2.9, r / SCENE_RD);
        normW *= 1 + tide * (segment ? .98 : .68) * Math.cos(phi - .6);
      }
      let ml: number;
      if (isField(i) && catalogue) {
        const inner = 1 - smoothstep01(1, breakRadius, r / SCENE_RD);
        logAge = light.fieldAge + light.activity * (.32 * inner + .72 * (uPop - .5));
        logZ = Math.max(-1.45, Math.min(.25, .08 + massMetallicity - .35 * Math.min(r, 2) - outer));
        fieldSum += normW;
        ml = stellarML(logAge, logZ);
        fieldMass += normW * ml;
      } else if (isField(i)) {
        logZ = discMetals(light.stellarMass, r / SCENE_RD);
        if (isYoung(i)) {
          const a = 1 + (YOUNG_LIFE - 1) * randF32(seed, STREAM_PHOTO_VARIATION, 58, i);
          logAge = 6 + Math.log10(a);
          ml = stellarML(logAge, logZ);
          normW *= births![a < KNOT_LIFE ? 0 : 1]! * youngPlace(a).dispersed / stellarML(logAge, 0);
          youngSum += normW;
          youngMass += normW * ml;
        } else {
          const a = YOUNG_LIFE + (1000 - YOUNG_LIFE) * randF32(seed, STREAM_PHOTO_VARIATION, 58, i);
          logAge = 6 + Math.log10(a);
          ml = stellarML(logAge, logZ);
          normW /= stellarML(logAge, 0);
          fieldSum += normW;
          fieldMass += normW * ml;
        }
      } else {
        if (!catalogue) logAge = Math.max(logAge, youngestOld);
        ml = stellarML(logAge, logZ);
        dWSum += normW;
        if (isThick) thickMass += normW * ml;
        else thinMass += normW * ml;
      }
      support[i] = zThick * (segment ? 2.4 - 1.6*knot : 1);
      dRec[i * 8 + 7] = ml;
      dWeights[i] = normW;
      const o = i * 8;
      dRec[o + 0] = x;
      dRec[o + 1] = y;
      dRec[o + 2] = z;
      dRec[o + 3] = logAge;
      dRec[o + 4] = logZ;
      dRec[o + 5] = (armNarrow > 0.25 ? 1 : -1) * (1 + (segment ? focus : 0));
      dRec[o + 6] = id;
    }

    if (fieldSum) discMass += (light.field + light.resolved) / light.diffuse * (tracerML - fieldMass / fieldSum);
    if (youngSum) discMass -= dispersed * youngMass / youngSum;
    const target = discMass * dWSum / Math.max(wDisc, 1e-9) - thickMass;
    let scaleML = Math.max(.01, target / Math.max(1e-9, thinMass));
    for (let pass = 0; pass < 4 && scaleML > 1; pass++) {
      let capped = 0, free = thinMass;
      for (let i = 0; i < nDisc; i++) {
        if (isField(i) || (!isPureIrregular && i % 5 === 0)) continue;
        const ml = dRec[8*i + 7]!;
        const limit = stellarML(10.15, dRec[8*i + 4]!);
        if (scaleML * ml > limit) {
          capped += dWeights[i]! * limit;
          free -= dWeights[i]! * ml;
        }
      }
      if (free <= 1e-6 * thinMass || target - capped <= 1.00001 * scaleML * free) break;
      scaleML = (target - capped) / free;
    }
    const discScale = totalStellarLum1e6LsunR * (wDisc + (fieldSum ? 0 : field) + (youngSum ? 0 : dispersed)) / Math.max(dWSum, 1e-8);
    const fieldStart = writer.count;
    if (fieldSum) fieldSlot = index => index >= fieldStart && index < fieldStart + nDisc && isField(index - fieldStart) && !isYoung(index - fieldStart);
    const fieldScale = fieldSum ? totalStellarLum1e6LsunR * field / fieldSum : 0;
    const ageForMass = (ml: number, logZ: number) => {
      const age = discAge(ml, logZ);
      return catalogue ? age : Math.max(youngestOld, age);
    };
    const youngScale = youngSum ? totalStellarLum1e6LsunR * dispersed / youngSum : 0;
    for (let i = 0; i < nDisc; i++) {
      const o = i * 8;
      const unresolved = isField(i);
      const lum = (isYoung(i) ? youngScale : unresolved ? fieldScale : discScale) * dWeights[i]!;
      writer.population({
        x: dRec[o + 0] ?? 0,
        y: dRec[o + 1] ?? 0,
        z: dRec[o + 2] ?? 0,
        lum1e6Lsun: lum,
        u0: unresolved || (i % 5 === 0 && !isPureIrregular) ? dRec[o + 3]! : ageForMass(scaleML * dRec[o + 7]!, dRec[o + 4]!),
        u1: dRec[o + 4] ?? 0.0,
        tauV0: 0,
        microDetail: Math.abs(dRec[o + 5] ?? 1) - 1,
        dustOrNeb: !unresolved && (dRec[o + 3] ?? 9.5) < 7.3 ? 0.22 : 0,
        clsId: (dRec[o + 5] ?? 0) > 0.5 ? 1 : 0,
        component: SplatComponent.DISC,
        archetype: VolumeKind.STELLAR,
        seedId: dRec[o + 6] ?? i,
      }, support[i]);
    }
  }
  return fieldSlot;
}
