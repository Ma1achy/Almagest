import * as det from '../../../../core/math/det';
import { lightSpeedMS } from '../../../../core/physics/constants';
import { gravityM3KgS2 as G } from '../../../../core/physics/orbits/period';
import { byName, draw } from '../../../../core/random/chain';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { Galaxy } from '../../../../universe/census/galaxy';
import { bodyOf, ownSeed, stars, SUN_KG, type Body, type StarSystem } from '../../../../universe/systems/record';
import { BURST_S } from '../../../../universe/systems/stars/compact';
import { eventDraw } from '../../../../universe/systems/stars/event-window';
import { feedsOf, steadyOver } from '../../../../universe/systems/stars/feeding/record';
import { seconds, steps, window, YEAR_S, type Moment } from '../../../../universe/time/clock';
import { drawnBetween, tooManyFor, type Source } from '../chance';
import { MOST_TOLD, overlaps, type Happening, type HappeningLaw, type Span, type Told } from '../record';

const DAY_S = 86400;
const CLOCK_LIMIT_S = 1e18;

// source: Arnett 1980 ApJ 237, 541 and Filippenko 1997 ARA&A 35, 309, typical supernova rise 15 d, fade 150 d, peak ~6e35 W.
const SUPERNOVA_RISE_S = 15 * DAY_S;
const SUPERNOVA_FADE_S = 150 * DAY_S;
const SUPERNOVA_PEAK_W = 6e35;

// source: Metzger 2019 Living Reviews in Relativity 23, 1, kilonova rise ~1 d, fade ~14 d, peak optical luminosity ~1e35 W.
const KILONOVA_RISE_S = 1 * DAY_S;
const KILONOVA_FADE_S = 14 * DAY_S;
const KILONOVA_PEAK_W = 1e35;

// source: Rees 1988 Nature 333, 523 and Stone & Metzger 2016 MNRAS 455, 859, TDE rise ~30 d, fallback fade ~365 d, Hills limit 1e8 Msun.
const TORN_STAR_RISE_S = 30 * DAY_S;
const TORN_STAR_FADE_S = 365 * DAY_S;
const TORN_STAR_MIN_BH_SUNS = 1e5;
const TORN_STAR_HILLS_SUNS = 1e8;
const TORN_STAR_RATE_AT_1E6_YR = 1e-4;
const TORN_STAR_PEAK_W = 1e37;

// source: Cappellaro et al. 1999 A&A 351, 459 (~1 CCSN per 100 Msun formed) and Scannapieco & Bildsten 2005 ApJL 629, L85 (SN Ia A+B model).
const CCSN_PER_MSUN = 0.01;
const SNIA_A_PER_MSUN_YR = 4.4e-14;
const SNIA_B_PER_SFR = 2.6e-3;

// source: Abbott et al. 2023 PRX 13, 011048 GWTC-3 binary neutron star merger rate (~30 Myr^-1 per 1e10 Msun galaxy).
const KILONOVA_PER_MSUN_YR = 3e-15;

export interface TransientLightReading {
  readonly active: boolean;
  readonly stage: 'before' | 'rising' | 'peak' | 'fading' | 'after';
  readonly shareOfPeak: number;
  readonly powerW: number;
  readonly elapsedS: number;
  readonly durationS: number;
}

function discPlace(seed: number): Vector3 {
  const angle = 2 * Math.PI * draw(seed, 'transient.angle');
  const radial = Math.sqrt(draw(seed, 'transient.radial'));
  const height = 0.08 * (2 * draw(seed, 'transient.height') - 1);
  const length = Math.hypot(radial * Math.cos(angle), radial * Math.sin(angle), height) || 1;
  return [(radial * Math.cos(angle)) / length, (radial * Math.sin(angle)) / length, height / length];
}

// source: Peters 1964 Phys. Rev. 136, B1224 eq. 5.10 gravitational-wave inspiral merger time for a compact binary.
export function petersMergerTimeS(firstMassKg: number, secondMassKg: number, semiMajorAxisM: number, eccentricity = 0): number {
  if (!(firstMassKg > 0 && secondMassKg > 0 && semiMajorAxisM > 0 && eccentricity >= 0 && eccentricity < 1)) return Infinity;
  const reduced = firstMassKg * secondMassKg * (firstMassKg + secondMassKg);
  const circularS = (5 / 256) * det.whole(lightSpeedMS, 5) * det.whole(semiMajorAxisM, 4) / (det.whole(G, 3) * reduced);
  const eccFactor = det.pow(1 - eccentricity * eccentricity, 3.5);
  return circularS * eccFactor;
}

function isNeutronStar(body: Body): boolean {
  return body.compact?.kind === 'neutron star' || body.gone?.kind === 'neutron star';
}

function isCompactRemnant(body: Body): boolean {
  return isNeutronStar(body) || body.make === 'hole' || body.gone?.kind === 'black hole';
}

export function systemKilonovae(address: string, system: StarSystem): HappeningLaw | null {
  const found: Happening[] = [];
  for (const pair of system.pairs) {
    const first = bodyOf(system, pair.members[0]);
    const second = bodyOf(system, pair.members[1]);
    if (!first || !second || !isCompactRemnant(first) || !isCompactRemnant(second)) continue;
    if (!isNeutronStar(first) && !isNeutronStar(second)) continue;
    const mergeS = petersMergerTimeS(first.mass, second.mass, pair.orbit.a, pair.orbit.e);
    if (!Number.isFinite(mergeS) || mergeS > CLOCK_LIMIT_S) continue;
    const start = steps(mergeS);
    found.push({
      id: `${address}/${pair.id}/kilonova`,
      kind: 'kilonova',
      label: `Kilonova of ${first.name} and ${second.name}`,
      start,
      peak: start + steps(KILONOVA_RISE_S),
      end: start + steps(KILONOVA_FADE_S),
      strength: KILONOVA_PEAK_W,
      unit: 'W',
      why: `gravitational waves draw ${first.name} and ${second.name} together until they merge`,
    });
  }
  if (!found.length) return null;
  return {
    kind: 'kilonova',
    everyS: 1e6 * YEAR_S,
    between: span => ({ happenings: found.filter(h => overlaps(h, span)), tooMany: [] }),
  };
}

export function systemTornStars(address: string, system: StarSystem): HappeningLaw | null {
  const holes = stars(system).filter(b => b.make === 'hole');
  if (!holes.length) return null;

  const activeTorn: Happening[] = [];
  const sources: { readonly source: Source; readonly hole: Body }[] = [];

  for (const hole of holes) {
    const massSuns = hole.mass / SUN_KG;
    if (hole.fed?.disc === 'torn') {
      const start = -steps(TORN_STAR_RISE_S);
      activeTorn.push({
        id: `${address}/${hole.id}/torn-star/active`,
        kind: 'torn-star',
        label: `Torn star around ${hole.name}`,
        start,
        peak: 0n,
        end: start + steps(TORN_STAR_FADE_S),
        strength: TORN_STAR_PEAK_W * det.pow(Math.max(massSuns, 1) / 1e6, 0.5),
        unit: 'W',
        why: `the tide of ${hole.name} pulled a passing star apart into a bright fallback disc`,
      });
    }
    if (massSuns >= TORN_STAR_MIN_BH_SUNS && massSuns <= TORN_STAR_HILLS_SUNS) {
      const rateYr = TORN_STAR_RATE_AT_1E6_YR * det.pow(massSuns / 1e6, -0.4);
      sources.push({
        hole,
        source: {
          key: `${address}/${hole.id}/torn-star`,
          seed: byName(ownSeed(system, hole), 'stand', 'torn-star'),
          ratePerS: rateYr / YEAR_S,
          placeOf: () => [1, 0, 0],
        },
      });
    }
  }

  if (!activeTorn.length && !sources.length) return null;
  const totalRateS = sources.reduce((sum, entry) => sum + entry.source.ratePerS, 0);
  const before = steps(TORN_STAR_FADE_S);

  return {
    kind: 'torn-star',
    everyS: totalRateS > 0 ? 1 / totalRateS : 1e6 * YEAR_S,
    between(span: Span): Told {
      const happenings = activeTorn.filter(h => overlaps(h, span));
      const tooMany: Told['tooMany'][number][] = [];
      for (const { source, hole } of sources) {
        const about = tooManyFor([source], seconds(span.to - span.from + before));
        if (about !== undefined) {
          tooMany.push({ kind: 'torn-star', about, what: `torn stars around ${hole.name}` });
          continue;
        }
        const massSuns = hole.mass / SUN_KG;
        for (const drawn of drawnBetween([source], { from: span.from - before, to: span.to })) {
          const scale = 0.5 + 1.5 * draw(drawn.seed, 'transient.power');
          const one: Happening = {
            id: drawn.id,
            kind: 'torn-star',
            label: `Torn star around ${hole.name}`,
            start: drawn.start,
            peak: drawn.start + steps(TORN_STAR_RISE_S),
            end: drawn.start + steps(TORN_STAR_FADE_S),
            strength: TORN_STAR_PEAK_W * det.pow(massSuns / 1e6, 0.5) * scale,
            unit: 'W',
            why: `the tide of ${hole.name} tore a passing star apart outside its horizon`,
          };
          if (overlaps(one, span)) happenings.push(one);
        }
      }
      return { happenings, tooMany };
    },
  };
}

export function systemXrayBursts(address: string, system: StarSystem): HappeningLaw | null {
  const bursters: { readonly eater: Body; readonly giver: Body; readonly seed: number; readonly everyS: number }[] = [];
  for (const giver of stars(system)) {
    if (!giver.feeds) continue;
    const eater = stars(system).find(b => b.id === giver.feeds!.to && b.compact?.kind === 'neutron star');
    if (!eater || !eater.compact) continue;
    if (eater.compact.field >= 1e10 || giver.feeds.rate * 1e3 >= 3e17) continue;
    const seed = ownSeed(system, eater);
    const everyS = 3600 * (3 + 5 * draw(seed, 'compact.bursts'));
    bursters.push({ eater, giver, seed, everyS });
  }
  if (!bursters.length) return null;
  const burstSteps = steps(BURST_S);
  return {
    kind: 'x-ray-burst',
    everyS: Math.min(...bursters.map(b => b.everyS)),
    between(span: Span): Told {
      const happenings: Happening[] = [];
      const tooMany: Told['tooMany'][number][] = [];
      for (const { eater, giver, seed, everyS } of bursters) {
        const every = steps(everyS);
        const first = window(span.from - burstSteps, every).number;
        const last = window(span.to, every).number;
        const count = Number(last - first + 1n);
        if (count > MOST_TOLD) {
          tooMany.push({ kind: 'x-ray-burst', about: count, what: `X-ray bursts on ${eater.name}` });
          continue;
        }
        for (let number = first; number <= last; number++) {
          const offsetS = 0.9 * eventDraw(seed, 'compact.burst', number) * everyS;
          const start = number * every + steps(offsetS);
          const strong = eventDraw(seed, 'compact.strong', number) < 0.2;
          const one: Happening = {
            id: `${address}/${eater.id}/x-ray-burst/${number}`,
            kind: 'x-ray-burst',
            label: `${strong ? 'Strong ' : ''}X-ray burst on ${eater.name}`,
            start,
            peak: start + steps(2.4),
            end: start + burstSteps,
            strength: strong ? 3.5e31 : 1.5e31,
            unit: 'W',
            why: `gas fallen from ${giver.name} onto ${eater.name} flashes across its crust`,
          };
          if (overlaps(one, span)) happenings.push(one);
        }
      }
      return { happenings, tooMany };
    },
  };
}

export function systemDwarfNovae(address: string, system: StarSystem): HappeningLaw | null {
  const pairs: { readonly eater: Body; readonly giver: Body; readonly seed: number; readonly everyS: number; readonly offset: Moment; readonly peakRateKgS: number }[] = [];
  for (const giver of stars(system)) {
    if (!giver.feeds) continue;
    const eater = stars(system).find(b => b.id === giver.feeds!.to && b.compact?.kind === 'white dwarf');
    if (!eater) continue;
    const seed = ownSeed(system, eater);
    const pair = system.pairs.find(p => p.members.includes(eater.id) && p.members.includes(giver.id));
    const periodS = pair ? 2 * Math.PI * Math.sqrt(det.whole(pair.orbit.a, 3) / (G * (eater.mass + giver.mass))) : 6 * 3600;
    const feeds = feedsOf(eater, giver, periodS, seed, 0);
    if (feeds.rate > steadyOver(feeds)) continue;
    const everyS = (25 + 40 * draw(seed, 'feeding.recur')) * DAY_S;
    const offset = -steps(draw(seed, 'feeding.from') * everyS);
    pairs.push({ eater, giver, seed, everyS, offset, peakRateKgS: giver.feeds.rate * det.pow10(1.21) });
  }
  if (!pairs.length) return null;
  const outburstS = 8 * DAY_S;
  const outburstSteps = steps(outburstS);
  return {
    kind: 'dwarf-nova',
    everyS: Math.min(...pairs.map(p => p.everyS)),
    between(span: Span): Told {
      const happenings: Happening[] = [];
      const tooMany: Told['tooMany'][number][] = [];
      for (const { eater, giver, everyS, offset, peakRateKgS } of pairs) {
        const every = steps(everyS);
        const first = window(span.from - outburstSteps, every, offset).number;
        const last = window(span.to, every, offset).number;
        const count = Number(last - first + 1n);
        if (count > MOST_TOLD) {
          tooMany.push({ kind: 'dwarf-nova', about: count, what: `dwarf nova outbursts of ${eater.name}` });
          continue;
        }
        for (let number = first; number <= last; number++) {
          const start = number * every + offset + steps(2 * DAY_S);
          const one: Happening = {
            id: `${address}/${eater.id}/dwarf-nova/${number}`,
            kind: 'dwarf-nova',
            label: `Dwarf nova outburst of ${eater.name}`,
            start,
            peak: start + steps(2 * DAY_S),
            end: start + outburstSteps,
            strength: peakRateKgS,
            unit: 'kg/s',
            why: `the disc fed by ${giver.name} heats up and dumps gas onto ${eater.name}`,
          };
          if (overlaps(one, span)) happenings.push(one);
        }
      }
      return { happenings, tooMany };
    },
  };
}

export function systemTransients(address: string, system: StarSystem): HappeningLaw[] {
  const laws: HappeningLaw[] = [];
  const kilonova = systemKilonovae(address, system);
  if (kilonova) laws.push(kilonova);
  const torn = systemTornStars(address, system);
  if (torn) laws.push(torn);
  const bursts = systemXrayBursts(address, system);
  if (bursts) laws.push(bursts);
  const dwarf = systemDwarfNovae(address, system);
  if (dwarf) laws.push(dwarf);
  return laws;
}

export function galaxyTransients(address: string, seed: number, galaxy: Galaxy): HappeningLaw[] {
  const laws: HappeningLaw[] = [];
  const baseSeed = byName(seed, 'stand', address);

  const ccsnYr = Math.max(0, galaxy.sfr * CCSN_PER_MSUN);
  const sniaYr = Math.max(0, galaxy.stars * SNIA_A_PER_MSUN_YR + galaxy.sfr * SNIA_B_PER_SFR);
  const snRateS = (ccsnYr + sniaYr) / YEAR_S;
  if (snRateS > 0) {
    const snSource: Source = { key: `${address}/supernova`, seed: byName(baseSeed, 'stand', 'supernova'), ratePerS: snRateS, placeOf: discPlace };
    const before = steps(SUPERNOVA_FADE_S);
    laws.push({
      kind: 'supernova',
      everyS: 1 / snRateS,
      between(span: Span): Told {
        const about = tooManyFor([snSource], seconds(span.to - span.from + before));
        if (about !== undefined) return { happenings: [], tooMany: [{ kind: 'supernova', about, what: 'supernovae in this galaxy' }] };
        const happenings: Happening[] = [];
        for (const drawn of drawnBetween([snSource], { from: span.from - before, to: span.to })) {
          const isIa = draw(drawn.seed, 'transient.sn-type') < sniaYr / (ccsnYr + sniaYr);
          const peakW = SUPERNOVA_PEAK_W * (isIa ? 1.8 : 0.4 + 1.6 * draw(drawn.seed, 'transient.power'));
          const one: Happening = {
            id: drawn.id,
            kind: 'supernova',
            label: isIa ? 'Type Ia supernova' : 'Core-collapse supernova',
            start: drawn.start,
            peak: drawn.start + steps(SUPERNOVA_RISE_S),
            end: drawn.start + steps(SUPERNOVA_FADE_S),
            strength: peakW,
            unit: 'W',
            onGround: drawn.place,
            why: isIa ? 'a white dwarf crossed its mass limit and detonated' : 'a massive star ran out of fuel and its core collapsed',
          };
          if (overlaps(one, span)) happenings.push(one);
        }
        return { happenings, tooMany: [] };
      },
    });
  }

  const knRateS = Math.max(0, galaxy.stars * KILONOVA_PER_MSUN_YR) / YEAR_S;
  if (knRateS > 0) {
    const knSource: Source = { key: `${address}/kilonova`, seed: byName(baseSeed, 'stand', 'kilonova'), ratePerS: knRateS, placeOf: discPlace };
    const before = steps(KILONOVA_FADE_S);
    laws.push({
      kind: 'kilonova',
      everyS: 1 / knRateS,
      between(span: Span): Told {
        const about = tooManyFor([knSource], seconds(span.to - span.from + before));
        if (about !== undefined) return { happenings: [], tooMany: [{ kind: 'kilonova', about, what: 'kilonovae in this galaxy' }] };
        const happenings: Happening[] = [];
        for (const drawn of drawnBetween([knSource], { from: span.from - before, to: span.to })) {
          const peakW = KILONOVA_PEAK_W * (0.5 + 1.5 * draw(drawn.seed, 'transient.power'));
          const one: Happening = {
            id: drawn.id,
            kind: 'kilonova',
            label: 'Kilonova from merging neutron stars',
            start: drawn.start,
            peak: drawn.start + steps(KILONOVA_RISE_S),
            end: drawn.start + steps(KILONOVA_FADE_S),
            strength: peakW,
            unit: 'W',
            onGround: drawn.place,
            why: 'two neutron stars spiralled together and threw out glowing heavy elements',
          };
          if (overlaps(one, span)) happenings.push(one);
        }
        return { happenings, tooMany: [] };
      },
    });
  }

  if (galaxy.blackHole >= TORN_STAR_MIN_BH_SUNS && galaxy.blackHole <= TORN_STAR_HILLS_SUNS) {
    const tdeRateS = TORN_STAR_RATE_AT_1E6_YR * det.pow(galaxy.blackHole / 1e6, -0.4) / YEAR_S;
    const tdeSource: Source = { key: `${address}/torn-star`, seed: byName(baseSeed, 'stand', 'torn-star'), ratePerS: tdeRateS, placeOf: () => [0, 0, 1] };
    const before = steps(TORN_STAR_FADE_S);
    laws.push({
      kind: 'torn-star',
      everyS: 1 / tdeRateS,
      between(span: Span): Told {
        const about = tooManyFor([tdeSource], seconds(span.to - span.from + before));
        if (about !== undefined) return { happenings: [], tooMany: [{ kind: 'torn-star', about, what: 'torn stars at the galactic nucleus' }] };
        const happenings: Happening[] = [];
        for (const drawn of drawnBetween([tdeSource], { from: span.from - before, to: span.to })) {
          const peakW = TORN_STAR_PEAK_W * det.pow(galaxy.blackHole / 1e6, 0.5) * (0.5 + 1.5 * draw(drawn.seed, 'transient.power'));
          const one: Happening = {
            id: drawn.id,
            kind: 'torn-star',
            label: 'Torn star at the galactic nucleus',
            start: drawn.start,
            peak: drawn.start + steps(TORN_STAR_RISE_S),
            end: drawn.start + steps(TORN_STAR_FADE_S),
            strength: peakW,
            unit: 'W',
            onGround: drawn.place,
            why: 'the central black hole tore a passing star apart outside its horizon',
          };
          if (overlaps(one, span)) happenings.push(one);
        }
        return { happenings, tooMany: [] };
      },
    });
  }

  return laws;
}

export function transientLightAt(happening: Pick<Happening, 'kind' | 'start' | 'peak' | 'end' | 'strength' | 'unit'>, moment: Moment): TransientLightReading {
  const durationS = Math.max(0, seconds(happening.end - happening.start));
  const elapsedS = seconds(moment - happening.start);
  const peakW = happening.unit === 'W' ? happening.strength : happening.kind === 'supernova' ? SUPERNOVA_PEAK_W : happening.kind === 'kilonova' ? KILONOVA_PEAK_W : happening.kind === 'torn-star' ? TORN_STAR_PEAK_W : 1e31;
  if (moment < happening.start) return { active: false, stage: 'before', shareOfPeak: 0, powerW: 0, elapsedS, durationS };
  if (moment > happening.end) return { active: false, stage: 'after', shareOfPeak: 0, powerW: 0, elapsedS, durationS };
  if (durationS <= 0) return { active: true, stage: 'peak', shareOfPeak: 1, powerW: peakW, elapsedS: 0, durationS: 0 };

  const riseS = Math.max(1, seconds(happening.peak - happening.start));
  const fadeS = Math.max(1, seconds(happening.end - happening.peak));
  let share = 1;
  let stage: TransientLightReading['stage'] = 'peak';

  if (moment < happening.peak) {
    const x = Math.max(0, Math.min(1, elapsedS / riseS));
    share = x * x;
    stage = x > 0.9 ? 'peak' : 'rising';
  } else {
    const afterS = seconds(moment - happening.peak);
    const tail = Math.max(0, Math.min(1, afterS / fadeS));
    if (happening.kind === 'torn-star') {
      // source: Rees 1988 Nature 333, 523 fallback accretion decays as (1 + t / t_rise)^(-5/3).
      share = det.pow(1 + afterS / riseS, -5 / 3);
    } else if (happening.kind === 'kilonova') {
      // source: Metzger 2019 r-process radioactive heating decays as (1 + t / t_rise)^(-1.3).
      share = det.pow(1 + afterS / riseS, -1.3);
    } else {
      share = det.exp(-3.5 * tail);
    }
    stage = tail < 0.05 ? 'peak' : 'fading';
  }

  const clamped = Math.max(0, Math.min(1, share));
  return { active: true, stage, shareOfPeak: clamped, powerW: peakW * clamped, elapsedS, durationS };
}
