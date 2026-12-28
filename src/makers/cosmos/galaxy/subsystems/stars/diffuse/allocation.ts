import type { catalogueStars } from '../../../generator/diffuse-stellar';
import { barShare } from '../../../physics/stellar/bar';
import { historyOf, stellarML as measuredML, discAge as measuredAge, youngParts } from '../../../physics/galaxy-model';
import { stellarLight } from '../../../scene/stellar/populations';
import { smoothstep01, type GalaxyStructureContext } from '../../galaxy-field';
import type { SplatBufferWriter } from '../../writer';

export function stellarPlan(
  writer: SplatBufferWriter,
  ctx: GalaxyStructureContext,
  nBudget: number,
  totalStellarLum1e6LsunR: number,
  exactBudgetMode: boolean,
  light: ReturnType<typeof stellarLight> | ReturnType<typeof import('../../../generator/catalogue').stellarLight>,
  catalogue?: typeof catalogueStars,
) {
  const stellarML = catalogue ? catalogue.stellarML : measuredML;
  const discAge = catalogue ? catalogue.discAge : measuredAge;
  const p = ctx.params;
  const seed = p.seed >>> 0;

  const sepVal = Math.max(p.mergerSep ?? 0, 0);
  const compVal = Math.min(Math.max(p.companions ?? 0, 0), 1.0);
  const jetVal = Math.min(Math.max(p.jetStrength ?? 0, 0), 1.0);
  const shellVal = Math.min(Math.max(p.tidalShells ?? 0, 0), 1.0);
  const streamVal = Math.min(Math.max(p.streamStrength ?? 0, 0), 1.0);
  const tailVal = Math.min(Math.max(p.outerTail ?? 0, 0), 1.0);
  const polarVal = Math.min(Math.max(p.polarRing ?? 0, 0), 1.0);
  const collVal = Math.min(Math.max(p.collisionalRing ?? 0, 0), 1.0);

  const bulgeShare = light.bulgeLight / light.diffuse;
  const field = light.field / light.diffuse;
  const dispersed = catalogue ? 0 : light.dispersed / light.diffuse;
  const available = 1 - bulgeShare - field - dispersed;
  const fStaticMerger = available * smoothstep01(0.0, 0.45, sepVal) * 0.32 * Math.min(p.mergerMassRatio ?? 0.55, 1.0);
  const fDwarfComps = available * 0.085 * compVal;
  const fJet = available * 0.058 * jetVal;
  const fShells = available * 0.12 * shellVal;
  const fStreams = available * 0.085 * streamVal;
  const fOuterTail = available * 0.075 * tailVal;
  const fPolar = available * 0.16 * polarVal;
  const fColl = available * 0.24 * collVal;

  const hostShare = Math.max(
    available - fStaticMerger - fDwarfComps - fJet - fShells - fStreams - fOuterTail - fPolar - fColl,
    0,
  );

  const isPureIrregular = (p.irregularMode ?? 0) > 0.35;
  const rawBulge = light.bulgeFraction;
  const rawHalo = ctx.wEllip + (1 - ctx.wEllip) * Math.min(Math.max(p.halo, 0), .35);
  const barSuppression = 1.0 - smoothstep01(0.78, 0.96, rawBulge);
  const barVal = Math.min(Math.max(p.bar, 0), 1.0);
  const trapping = smoothstep01(.1, .9, barVal);
  const mixing = Math.max(0, Math.min(1, p.stellarMixing ?? 0));
  const mix = (cold: number, mixed: number) => (1 - mixing) * cold + mixing * mixed;
  const bend = mixing * .20 * (1 - smoothstep01(.75, .94, barVal)) * ctx.wBar * Math.cos(ctx.arms[0]!.beat)
    * smoothstep01(0, .34, p.vary ?? .42);
  const innerRing = Math.min(Math.max(p.ring, 0), 1);
  const outerRing = p.outerRing ?? innerRing * smoothstep01(1, 2, p.nRings);
  const nuclearRing = p.nuclearRing ?? 0;
  const ringVal = Math.min(1, innerRing + .54 * outerRing + .15 * nuclearRing);
  const rawBar = catalogue ? barVal * (.37 - .10 * barVal + .10 * trapping) * barSuppression : barShare(p.bar, rawBulge, p.barFraction);
  const rawRing = ringVal * 0.062 * (1.0 - rawBulge) * barSuppression;
  const wBulge = bulgeShare;
  const wHalo = hostShare * rawHalo;
  const wBar = hostShare * (1 - rawHalo) * rawBar;
  const wRing = hostShare * (1 - rawHalo) * rawRing;
  const wDisc = hostShare - wHalo - wBar - wRing;

  const tracerML = stellarML(light.fieldAge, 0);
  const births = catalogue ? undefined : historyOf(p).births;
  const parts = births && youngParts(births);
  const unassigned = (1 - light.bulgeLight) * light.discML - (light.resolved + light.field) * tracerML;
  const diffuseMass = catalogue
    ? unassigned - catalogue.scale * (.045 * light.ob + .02 * light.hii)
    : unassigned - parts![1]!.ml * light.ob - parts![0]!.ml * light.hii;
  const discMass = (diffuseMass - stellarML(10, 0) * light.gc) / light.diffuse
    - wHalo * stellarML(10, 0) - (available - hostShare) * light.discML;

  let nBulge = 0;
  let nHalo = 0;
  let nBarMax = 0;
  let nRingMax = 0;
  let nDisc = 0;
  let nCollMax = 0;
  let nPolarMax = 0;
  let nJetMax = 0;
  let nShellMax = 0;
  let nStreamMax = 0;
  let nTailMax = 0;
  let nDwarfPerSat = 0;
  let nCompMax = 0;

  if (exactBudgetMode) {
    const alloc = (w: number): number => Math.max(0, Math.round(nBudget * w));
    nBulge = alloc(wBulge);
    nHalo = alloc(wHalo);
    nBarMax = alloc(wBar);
    nRingMax = alloc(wRing);
    nPolarMax = alloc(fPolar);
    nCollMax = alloc(fColl);
    nJetMax = alloc(fJet);
    nShellMax = alloc(fShells);
    nStreamMax = alloc(fStreams);
    nTailMax = alloc(fOuterTail);
    const nDwarfTot = alloc(fDwarfComps);
    nDwarfPerSat = Math.floor(nDwarfTot / 3);
    nCompMax = alloc(fStaticMerger);
    const used =
      nBulge +
      nHalo +
      nBarMax +
      nRingMax +
      nPolarMax +
      nCollMax +
      nJetMax +
      nShellMax +
      nStreamMax +
      nTailMax +
      nDwarfPerSat * 3 +
      nCompMax;
    nDisc = Math.max(0, nBudget - used);
    if (wDisc + field <= 1e-5 && nDisc > 0) {
      nBulge += nDisc;
      nDisc = 0;
    }
  } else {
    const sc = nBudget / 8400;
    nBulge = wBulge > 1e-5 ? Math.max(48, Math.round(220 * sc)) : 0;
    nHalo = wHalo > 1e-5 ? Math.max(32, Math.round(64 * sc)) : 0;
    nDisc = wDisc + field > 1e-5 ? Math.max(128, Math.round(2200 * sc * (catalogue ? 1 : Math.min(1, (wDisc + field) / .05)))) : 0;
    nBarMax = Math.max(32, Math.round(640 * sc));
    nRingMax = Math.max(32, Math.round(520 * sc));
    nCollMax = Math.max(32, Math.round(720 * sc));
    nPolarMax = Math.max(32, Math.round(520 * sc));
    nJetMax = Math.max(24, Math.round(280 * sc));
    nShellMax = Math.max(32, Math.round(720 * sc));
    nStreamMax = Math.max(32, Math.round(480 * sc));
    nTailMax = Math.max(24, Math.round(360 * sc));
    nDwarfPerSat = Math.max(16, Math.round(120 * sc));
    nCompMax = Math.max(32, Math.round(820 * sc));
  }
  return {
    writer, ctx, totalStellarLum1e6LsunR, wBulge, wHalo, nBulge, nHalo,
    p, seed, exactBudgetMode, catalogue, rawBulge, barVal, mixing,
    mix, bend, wBar, discMass, nBarMax, stellarML, innerRing, outerRing,
    nuclearRing, ringVal, wRing, nRingMax, light, field, dispersed,
    isPureIrregular, trapping, wDisc, tracerML, births, nDisc, discAge,
    collVal, fColl, nCollMax, polarVal, fPolar, nPolarMax, jetVal,
    fJet, nJetMax, shellVal, fShells, nShellMax, streamVal, fStreams,
    nStreamMax, tailVal, fOuterTail, nTailMax, compVal, fDwarfComps,
    nDwarfPerSat, sepVal, fStaticMerger, nCompMax
  };
}
