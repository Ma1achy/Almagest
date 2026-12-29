import { normalCdf } from '../../../../core/math/integration/erf';
import { smoothstep01 } from '../../../../core/math/smooth';
import { add, clamp, dot, len, scale, unit, type Vector3 } from '../../../../core/math/vec';
import { SECOND, window, type Moment } from '../../../../universe/time/clock';
import { eastNorthToTangent, sphereNoiseWithGrad3, tangentProject, windowSeed } from '../../../../makers/land/weather/math';
import type { CloudForm } from '../../../../makers/land/weather/sky/forms';
import { cloudShare, type Footprint } from '../../../../makers/shared/particles/cover';

interface Current { moment: Moment; velocityMS: Vector3; dry: number }

export function billows(place: Footprint, heightM: number, widthM: number, vigour: number, current?: Current): Footprint {
  const { surfaceM, cellM, seed } = place;
  const reachM = Math.min(widthM / 2, heightM);
  if (!(vigour > 0 && reachM > 0)) return place;
  const up = unit(surfaceM), pointM = add(surfaceM, up, heightM);
  let shiftM: Vector3 = [0, 0, 0];
  // source: old/clouds-orbit march/field.wgsl, rising 1 m/s reference, halving wavelengths, head displacement 0.30 wavelengths.
  // source: Morrison et al. 2023, thermal radius growth 0.15 per metre risen. The horizontal gradient rolls the head outwards.
  for (let lengthM = 2 ** Math.ceil(Math.log2(widthM)); lengthM > 2 * cellM && lengthM * Number(SECOND) >= 1; lengthM /= 2) {
    const fit = smoothstep01(2, 4, lengthM / cellM) * smoothstep01(2, 1, lengthM / widthM);
    const lifetime = BigInt(lengthM * Number(SECOND));
    for (let generation = 0; generation < 2; generation++) {
      const age = window(current?.moment ?? 0n, lifetime, generation ? lifetime >> 1n : 0n);
      const weight = Math.sin(Math.PI * age.share) * fit;
      if (!weight) continue;
      const point = scale(pointM, 1 / lengthM);
      const advected = current ? add(point, current.velocityMS, 0.5 - age.share) : point;
      const key = windowSeed(seed, 'weather.billow', age.number, generation);
      const { value, grad } = sphereNoiseWithGrad3(...advected, key);
      const radiusM = Math.min(reachM, lengthM / 2) * weight * vigour;
      const roll = tangentProject(grad, up);
      const dry = current?.dry ?? 0;
      shiftM = add(shiftM, roll, 0.30 * radiusM / Math.sqrt(1 + dot(roll, roll)));
      shiftM = add(shiftM, up, 0.30 * radiusM * (value + dry * Math.abs(value)));
    }
  }
  return { ...place, surfaceM: add(surfaceM, shiftM) };
}

export function parcelAt(form: CloudForm, place: Footprint, heightM: number, moment: Moment) {
  const { flow, widthM, baseM, topM, cover, vigour, fray, rolls, iceShare, holes } = form;
  if (!(vigour > 0 || fray > 0 || rolls > 0 || holes > 0 || form.outflowM))
    return { share: cloudShare(place, form.cause, widthM, cover), wet: 1 };
  const depthM = topM - baseM;
  const riseM = heightM - baseM, fraction = riseM / depthM;
  const up = unit(place.surfaceM);
  const shearMS = eastNorthToTangent(up, flow.shearEastMS, flow.shearNorthMS);
  const driftMS = eastNorthToTangent(up, form.driftEastMS, form.driftNorthMS);
  const velocityMS = add(add(driftMS, shearMS, fraction), up, flow.riseMS);
  const dry = Math.max(flow.dry, fray);
  // source: displacement under linear shear integrated over the ascent, or descent of ice at 1 m/s (clouds-orbit field.wgsl).
  const ice = iceShare ?? 0;
  const ascentMS = Math.max(Math.abs(flow.riseMS), len(shearMS), 1);
  const climbS = riseM / ascentMS;
  const fallS = topM - heightM;
  const leanS = form.riseToLidM ? form.riseToLidM / (2 * ascentMS)
    : ((1 - ice) * fraction * climbS - ice * (1 - fraction) * fallS) / 2;
  const shearedM = add(place.surfaceM, shearMS, -leanS);
  // source: clouds-orbit field.wgsl, only overturning eddies that fit the layer contribute.
  const diameterM = Math.min(widthM, depthM);
  // source: tilt of an ascending parcel relative to the 1 m/s settling speed in field.wgsl.
  const lift = Math.max(0, flow.riseMS) / Math.hypot(1, flow.riseMS);
  const settling = ice * (1 - lift);
  // source: clouds-orbit field.wgsl, ice falls at 1 m/s. Weight the transit time by the fraction surviving in dry air.
  const tailS = settling * (form.virgaDepthM ?? 0);
  const bent = { ...place, surfaceM: add(shearedM, driftMS, -tailS * (1 - fraction)) };
  const excursionM = riseM * (1 - settling) + (topM - heightM) * settling;
  const progress = excursionM / depthM;
  const rolled = billows(bent, excursionM, diameterM, Math.max(lift, vigour, dry), {
    moment, velocityMS: add(velocityMS, up, -settling), dry,
  });
  // source: standard deviation of a Bernoulli footprint relative to its maximum at half coverage.
  const spread = 2 * Math.sqrt(cover * (1 - cover));
  const detail = smoothstep01(1, 0, place.cellM / widthM) * smoothstep01(0, 0.35, progress);
  const site = { ...rolled, cellM: place.cellM * (1 - detail * (1 - spread) * (1 - cover)) };
  const offsetM = dot(site.surfaceM, up) - dot(bent.surfaceM, up);
  // source: old/clouds-orbit field.wgsl, heap and tower hull exponents 2.4 and 5.
  const rounded = clamp((excursionM + offsetM) / depthM, 0, 1);
  const taper = 1 - rounded ** clamp(2.4 * depthM / widthM, 2.4, 5);
  // source: clouds-orbit field.wgsl, erosion rank raised to 3/2. Its uniform mean is 2/5.
  const radiusM = Math.min(excursionM, diameterM / 2);
  const moisture = radiusM > 0 ? normalCdf(-offsetM / (0.30 * radiusM)) : 0;
  const resolved = smoothstep01(2, 4, diameterM / place.cellM) * smoothstep01(0, 0.35, progress);
  const hull = cover * taper;
  const change = Math.min(hull, (1 - hull) / 1.5) * (2.5 * moisture ** 1.5 - 1);
  const plan = clamp(hull + change * resolved, 0, 1);
  let share = cloudShare(site, form.cause, widthM, plan);
  const windMS = add(driftMS, shearMS);
  const along = unit(windMS);
  // source: ice falling at 1 m/s through the mixing depth, with thermal radius growth 0.15 per metre travelled.
  const reachM = form.outflowM === undefined ? (rolls + ice * fray) * widthM
    : Math.min(form.outflowM, len(windMS) * depthM);
  if (reachM > 0 && widthM > 0) {
    // source: advection over one turnover. Sample the upstream footprint, diminishing with travel relative to the diagnosed reach.
    const stepM = widthM / 2;
    for (let travelM = stepM; travelM < reachM; travelM += stepM) {
      const dilution = (1 - travelM / reachM) * widthM / (widthM + 2 * 0.15 * travelM);
      if (share >= dilution) break;
      const source = { ...site, surfaceM: add(site.surfaceM, along, -travelM) };
      const streak = cloudShare(source, form.cause, widthM, plan);
      share = Math.max(share, streak * dilution);
    }
  }
  if (holes > 0) share *= 1 - cloudShare(site, 'holes', widthM / 2, holes * (1 - cover));
  // source: old/world-weather shapes.rs, entrainment from the edge and increasing adiabatic condensate above the base.
  const adiabatic = 1 + (2 * fraction - 1) * Math.min(1, vigour) * (1 - ice);
  // source: clouds-orbit field.wgsl, ice concentrated at its head with a falling tail proportional to height^0.8.
  const wet = (1 - dry * (1 - share)) * adiabatic * (1 + settling * (1.8 * fraction ** 0.8 - 1));
  return { share, wet };
}
