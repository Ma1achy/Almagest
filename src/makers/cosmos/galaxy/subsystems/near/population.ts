import * as det from '../../../../../core/math/det';
import { randF32 } from '../../../../../core/random/rng';
import { STREAM_PHOTO_VARIATION } from '../../../../../universe/stream/names';
import { SCENE_RD } from '../../../../../core/physics/dynamics/units';
import { smoothstep01, type GalaxyStructureContext } from '../galaxy-field';
import type { DiscWarp } from '../disc/warp';
import { isAccepted } from '../../generator';
import { discMetals, thickMetals, YOUNG_LIFE } from '../../physics/galaxy-model';
import { AGE_ROWS, AGE_ROW_STEP, lightByAge } from '../../physics/stellar/ages';
import { youngHeight } from '../../physics/stellar/layers';
import { galaxyLightPlan } from '../../scene/stellar/places';
import { evalTngStellarPopulation } from '../disc/features';
import { stellarPattern } from '../stars/stellar-pattern';

const KINDS = 512;
export interface FieldInput {
  pattern: Float32Array;
  light: [number, number]; kinds: [Float32Array, Float32Array];
  inner?: number;
  height: Float32Array;
  warp: DiscWarp;
  seed: number;
}

function quantileKinds(rows: readonly number[], total: number): Float32Array {
  const order = Array.from({ length: rows.length / 3 }, (_, i) => 3 * i).sort(
    (a, b) => rows[a]! - rows[b]! || rows[a + 1]! - rows[b + 1]!,
  );
  const out = new Float32Array(2 * KINDS);
  let sum = 0, i = -1;
  for (let k = 0; k < KINDS && order.length; k++) {
    while (i < 0 || (sum < ((k + .5) / KINDS) * total && i < order.length - 1)) sum += rows[order[++i]! + 2]!;
    out.set([rows[order[i]!]!, rows[order[i]! + 1]!], 2 * k);
  }
  return out;
}

export function fieldInput(ctx: GalaxyStructureContext): FieldInput {
  const p = ctx.params;
  const seed = p.seed >>> 0;
  const accepted = isAccepted(p);
  const plan = galaxyLightPlan(ctx);
  const { stellarML, discAge, light: modelLight, field, dispersed, isPureIrregular, trapping, wDisc, totalStellarLum1e6LsunR } = plan;
  const lowMass = 1 / (1 + det.pow((modelLight.stellarMass / 1e10), .68));
  const thickLight = isPureIrregular ? 0 : .065 + .21 * lowMass;
  const breakRadius = p.discBreakRadius === undefined
    ? 2.15 + .88 * randF32(seed, STREAM_PHOTO_VARIATION, 59, 0)
    : Math.max(1.2, Math.min(4, p.discBreakRadius));
  const slope = p.discBreak ?? 1.05 + .75 * det.sin(seed * 1.33);
  const aStr = Math.min(Math.max(p.armStrength, 0), 1) * smoothstep01(0, 1, p.arms);
  const focus = smoothstep01(0, .45, p.scaffoldOnly ? 0 : aStr);
  const youngestOld = !accepted && field > 0 ? 9.01 : 0;
  const massMetallicity = .24 * det.tanh(det.log10(modelLight.stellarMass) - 10.4);

  const ages = lightByAge(ctx);
  const oldSamples: { age: number; logZ: number; ml: number; weight: number; r: number }[] = [];
  let thinSum = 0, thickSum = 0, thinMass = 0, thickMass = 0;

  const thinScale = SCENE_RD * .92;
  const thickScale = SCENE_RD * 1.16;
  const thinNorm = 1 / (2 * Math.PI * thinScale * thinScale);
  const thickNorm = 1 / (2 * Math.PI * thickScale * thickScale);

  const radialSteps = 64;
  const popSteps = 8;
  for (let ir = 0; ir < radialSteps; ir++) {
    const r = (ir + .5) * (4 / radialSteps);
    const ringArea = 2 * Math.PI * r * (4 / radialSteps);
    const edge = Math.max(0, Math.min(9, r / SCENE_RD) - breakRadius);
    const breakCut = det.exp(-slope * edge * edge / (.26 + edge));
    const rim = trapping * focus * smoothstep01(2.65, 3.85, r / SCENE_RD);
    const swept = isPureIrregular ? 0 : trapping * (1 - smoothstep01(.78, 1.26, r / Math.max(.25, p.barLen)));

    const wThinRing = ringArea * thinNorm * det.exp(-r / thinScale) * (1 - thickLight) * breakCut * (1 - .55 * rim) * (1 - .39 * swept);
    const wThickRing = ringArea * thickNorm * det.exp(-r / thickScale) * thickLight * (1 - .36 * rim);
    if (wThickRing > 0) {
      const zThick = accepted
        ? Math.min(-.32, Math.max(-1.45, massMetallicity - .24 * Math.min(r, 2)))
        : thickMetals(modelLight.stellarMass);
      thickSum += wThickRing;
      thickMass += wThickRing * stellarML(9.88, zThick);
    }
    if (!(wThinRing > 0)) continue;
    const outer = smoothstep01(1.6, 3.4, r / SCENE_RD) * (.38 - .12 * trapping);
    const thinPart = wThinRing / popSteps;
    for (let iq = 0; iq < popSteps; iq++) {
      const uPop = (iq + .5) / popSteps;
      let [logAge, logZ] = evalTngStellarPopulation(ctx, r, .5 * Math.max(p.thick * .62, .015), .15 * aStr, uPop);
      if (accepted) {
        logZ = Math.min(.25, Math.max(-1.45, logZ + .1 * Math.min(1, 1.2) + massMetallicity - .24 * Math.min(r, 2) - outer));
      } else {
        logZ = Math.min(.25, discMetals(modelLight.stellarMass, r / SCENE_RD) + .16 * (uPop - .5));
      }
      logAge += trapping * modelLight.activity * .54 * (uPop - .5);
      logAge += .45 * smoothstep01(breakRadius * SCENE_RD, (breakRadius + 2) * SCENE_RD, r) * (1 - smoothstep01(9.5, 10, logAge));
      if (!accepted) logAge = Math.max(logAge, youngestOld);
      const ml = stellarML(logAge, logZ);
      thinSum += thinPart;
      thinMass += thinPart * ml;
      oldSamples.push({ age: logAge, logZ, ml, weight: thinPart, r });
    }
  }

  let fieldWeightSum = 0, fieldMassSum = 0;
  const middleRows: number[] = [];
  if (field > 1e-9) {
    const midRadii = 32, midAges = 16;
    const rWeights = new Float64Array(midRadii);
    let rSum = 0;
    for (let ir = 0; ir < midRadii; ir++) {
      const r = (ir + .5) * (4 / midRadii);
      const tableRow = Math.min(AGE_ROWS - 1, Math.floor(r / AGE_ROW_STEP));
      const w = 2 * Math.PI * r * (accepted ? det.exp(-r / (SCENE_RD * .92)) : ages[4 * tableRow + 2]!);
      rWeights[ir] = w;
      rSum += w;
    }
    for (let ir = 0; ir < midRadii; ir++) {
      const r = (ir + .5) * (4 / midRadii);
      const rw = rSum > 0 ? rWeights[ir]! / rSum : 0;
      if (!(rw > 0)) continue;
      const outer = smoothstep01(1.6, 3.4, r / SCENE_RD) * (.38 - .12 * trapping);
      for (let ia = 0; ia < midAges; ia++) {
        const u = (ia + .5) / midAges;
        let logAge: number, logZ: number, w: number;
        if (accepted) {
          const inner = 1 - smoothstep01(1, breakRadius, r / SCENE_RD);
          logAge = modelLight.fieldAge + modelLight.activity * (.32 * inner + .72 * (u - .5));
          logZ = Math.max(-1.45, Math.min(.25, .08 + massMetallicity - .35 * Math.min(r, 2) - outer));
          w = rw / midAges;
        } else {
          const ageMyr = YOUNG_LIFE + (1000 - YOUNG_LIFE) * u;
          logAge = 6 + det.log10(ageMyr);
          logZ = discMetals(modelLight.stellarMass, r / SCENE_RD);
          w = rw / (midAges * stellarML(logAge, 0));
        }
        fieldWeightSum += w;
        fieldMassSum += w * stellarML(logAge, logZ);
        middleRows.push(logAge, logZ, w);
      }
    }
  }

  let discMass = plan.discMass;
  if (fieldWeightSum > 0) discMass += (modelLight.field + modelLight.resolved) / modelLight.diffuse * (plan.tracerML - fieldMassSum / fieldWeightSum);
  if (dispersed > 0) discMass -= dispersed * stellarML(7.4, 0);
  const dWSum = thinSum + thickSum;
  const target = discMass * dWSum / Math.max(wDisc, 1e-9) - thickMass;
  let scaleML = thinMass > 1e-9 ? Math.max(.01, target / thinMass) : 1;
  for (let pass = 0; pass < 4 && scaleML > 1; pass++) {
    let capped = 0, free = thinMass;
    for (const s of oldSamples) {
      const limit = stellarML(10.15, s.logZ);
      if (scaleML * s.ml > limit) {
        capped += s.weight * limit;
        free -= s.weight * s.ml;
      }
    }
    if (free <= 1e-6 * thinMass || target - capped <= 1.00001 * scaleML * free) break;
    scaleML = (target - capped) / free;
  }

  const thinFrac = dWSum > 0 ? thinSum / dWSum : 0;
  const oldLum = totalStellarLum1e6LsunR * (wDisc + (fieldWeightSum ? 0 : field)) * thinFrac;
  const midLum = fieldWeightSum > 0 ? totalStellarLum1e6LsunR * field : 0;
  const rows: [number[], number[]] = [[], []];
  const light: [number, number] = [0, 0];
  let innerWeighted = 0;

  const oldScale = thinSum > 0 ? oldLum / thinSum : 0;
  for (const s of oldSamples) {
    const l = s.weight * oldScale;
    if (!(l > 0)) continue;
    const rawAge = discAge(scaleML * s.ml, s.logZ);
    const age = accepted ? rawAge : Math.max(youngestOld, rawAge);
    const pop: 0 | 1 = accepted || age >= 9.002 ? 0 : 1;
    light[pop] += l;
    rows[pop].push(age, s.logZ, l);
    if (accepted) innerWeighted += l * (1 - smoothstep01(.33, .73, s.r));
  }
  const midScale = fieldWeightSum > 0 ? midLum / fieldWeightSum : 0;
  for (let i = 0; i < middleRows.length; i += 3) {
    const age = middleRows[i]!, logZ = middleRows[i + 1]!, l = middleRows[i + 2]! * midScale;
    if (!(l > 0)) continue;
    const pop: 0 | 1 = accepted ? 0 : 1;
    light[pop] += l;
    rows[pop].push(age, logZ, l);
  }
  if (accepted && fieldWeightSum > 0) {
    let fieldInner = 0, fw = 0;
    for (let ir = 0; ir < 32; ir++) {
      const r = (ir + .5) * (4 / 32);
      const w = 2 * Math.PI * r * det.exp(-r / (SCENE_RD * .92));
      fw += w;
      fieldInner += w * (1 - smoothstep01(.33, .73, r));
    }
    if (fw > 0) innerWeighted += midLum * (fieldInner / fw);
  }

  const kinds: [Float32Array, Float32Array] = [
    quantileKinds(rows[0], light[0]),
    quantileKinds(rows[1], light[1]),
  ];
  const h = youngHeight(ctx);
  return {
    pattern: stellarPattern(ctx).slice(0, 20 + 256 * 12),
    light,
    kinds,
    ...accepted && { inner: innerWeighted / (light[0] || 1) },
    height: Float32Array.from({ length: 257 }, (_, i) => h(i / 64)[1]),
    warp: { warpStart: ctx.warpStart, warpLimit: ctx.warpLimit, warpSide: ctx.warpSide, warpWind: ctx.warpWind, warpAngleRad: ctx.warpAngleRad, params: { warpStrength: ctx.params.warpStrength } },
    seed,
  };
}
