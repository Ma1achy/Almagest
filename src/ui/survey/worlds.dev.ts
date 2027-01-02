import { astronomicalUnitM, solarLuminosityW } from '../../core/physics/constants';
import { quantile } from '../../app/measure/frame/stats.dev';
import { sunOver } from '../../engine/simulate/worlds/grown';
import { surfaceOf } from '../../session/star-systems/scene';
import { REACH, globe } from '../../makers/land/planet-sites/living/globe';
import { wet } from '../../makers/land/planet-sites/living/record';
import { makeSystem } from '../../universe/systems/make';
import { EARTH_KG, EARTH_M, SUN_KG, gravity, massOf, type Body, type Make, type StarSystem } from '../../universe/systems/record';
import { bodyFaults, type Finding } from '../inspect/body-faults.dev';
import { testCondition } from '../universe/conditions.dev';
import { usage, type Request } from '../verbs.mjs';

interface RangeStats { min: number; p50: number; max: number }
interface KindSummary {
  make: Make;
  count: number;
  share: number;
  warmthK: RangeStats;
  airPa: RangeStats;
  radiusKm: RangeStats;
  massEarth: RangeStats;
  gravityMs2: RangeStats;
}

export interface ImpossibleWorld {
  address: string;
  bodyId: string;
  make: Make;
  kind: Body['kind'];
  reason: 'waterAboveBoiling' | 'waterFrozen' | 'airUncaptured' | 'riversUphill' | 'invalidRecord';
  detail: string;
}

// source: Triple point of water 611.657 Pa; Clausius-Clapeyron boiling law in living/record.ts
const WATER_TRIPLE_PA = 611.657;
const SUN_W = solarLuminosityW;
const boilingK = (pressurePa: number) => 372 + 28 * Math.log10(Math.max(pressurePa, 1) / 101325);

function rangeOf(values: number[]): RangeStats {
  if (!values.length) return { min: 0, p50: 0, max: 0 };
  let min = Infinity, max = -Infinity;
  for (const v of values) { if (v < min) min = v; if (v > max) max = v; }
  return { min, p50: quantile(values, 0.5), max };
}

function checkWater(b: Body): { reason: 'waterAboveBoiling' | 'waterFrozen'; detail: string } | null {
  if (b.make !== 'sea') return null;
  if (b.air < WATER_TRIPLE_PA) return { reason: 'waterAboveBoiling', detail: `sea with air ${b.air.toPrecision(3)} Pa below triple point` };
  const boil = boilingK(b.air);
  if (b.warmth > boil) return { reason: 'waterAboveBoiling', detail: `sea warmth ${b.warmth.toFixed(1)} K exceeds boiling ${boil.toFixed(1)} K` };
  if (b.warmth < 235) return { reason: 'waterFrozen', detail: `sea warmth ${b.warmth.toFixed(1)} K below liquid sea floor (bareK vs albedo mismatch)` };
  return null;
}

function checkAirRetention(s: StarSystem, b: Body): string | null {
  if (b.make === 'giant' || b.make === 'neptune' || !(b.air > 0)) return null;
  const g = gravity(b);
  const columnKg = 4 * Math.PI * b.radius * b.radius * b.air / Math.max(g, 1e-12);
  if (columnKg > b.mass) return `air column ${columnKg.toExponential(2)} kg exceeds body mass ${b.mass.toExponential(2)} kg`;
  const over = sunOver(s, b);
  const fluxEarth = over.flux / (SUN_W / (4 * Math.PI * astronomicalUnitM ** 2));
  const mEarth = b.mass / EARTH_KG, rEarth = b.radius / EARTH_M;
  const hostId = b.kind === 'moon' && b.about ? s.bodies.find(x => x.id === b.about)?.about : b.about;
  const suns = hostId ? massOf(s, hostId) / SUN_KG : 1;
  // source: universe/systems/air/planet.ts ground() shoreline escape law
  const v2 = mEarth / rEarth;
  const shore = v2 * v2 * 120 * Math.pow(Math.max(suns, 0.08), 0.9) / Math.max(fluxEarth, 1e-9);
  if (shore < 0.5) return `air ${b.air.toPrecision(3)} Pa on body below escape shoreline (${shore.toPrecision(2)})`;
  return null;
}

function checkRiversUphill(s: StarSystem, b: Body): { checked: boolean; uphill: number; worstRiseM: number } {
  const { planet } = surfaceOf(s, b, 0n);
  if (!planet || !wet(planet)) return { checked: false, uphill: 0, worstRiseM: 0 };
  const g = globe({ ...planet, tectonics: undefined }, b.radius);
  let uphill = 0, worstRiseM = 0;
  for (let o = 0; o < g.rivers.length; o += REACH) {
    const za = g.rivers[o + 6]!, zb = g.rivers[o + 7]!;
    if (zb > za + 1e-3) {
      uphill++;
      worstRiseM = Math.max(worstRiseM, zb - za);
    }
  }
  return { checked: true, uphill, worstRiseM };
}

function fmt(x: number): string {
  if (x === 0) return '0';
  if (Math.abs(x) >= 1e5 || Math.abs(x) < 0.01) return x.toExponential(1);
  return Number(x.toPrecision(3)).toString();
}

function formatTable(kinds: readonly KindSummary[], total: number, counts: Record<string, number>, checkedRivers: number): string {
  const header = 'Make       Count   Share    Warmth (K)        Air (Pa)             Radius (km)';
  const rule = '-'.repeat(header.length);
  const rows = kinds.map(k => [
    k.make.padEnd(10),
    String(k.count).padStart(5),
    `${(k.share * 100).toFixed(1)}%`.padStart(7),
    `${Math.round(k.warmthK.min)}–${Math.round(k.warmthK.max)}`.padStart(15),
    `${fmt(k.airPa.min)}–${fmt(k.airPa.max)}`.padStart(20),
    `${fmt(k.radiusKm.min)}–${fmt(k.radiusKm.max)}`.padStart(18),
  ].join('  '));
  const footer = `Total ${total} worlds | impossible: waterAboveBoiling=${counts.waterAboveBoiling}, waterFrozen=${counts.waterFrozen}, airUncaptured=${counts.airUncaptured}, riversUphill=${counts.riversUphill} (${checkedRivers} wet worlds checked), invalidRecord=${counts.invalidRecord}`;
  return [header, rule, ...rows, rule, footer].join('\n');
}

export function surveyWorlds({ flags }: Request) {
  const n = Number(flags.n ?? 500);
  const [first, last] = (flags.seeds ?? `1:${Math.max(10000, n * 4)}`).split(':').map(Number) as [number, number];
  if (last < first) usage('Use --seeds FIRST:LAST with LAST >= FIRST');

  const worlds: { address: string; system: StarSystem; body: Body }[] = [];
  let systemsVisited = 0;
  for (let seed = first; seed <= last && worlds.length < n; seed++) {
    const system = makeSystem({ seed, mass: 1, age: 4.6, metals: 0 });
    systemsVisited++;
    const address = 'system:' + seed;
    for (const body of system.bodies) {
      if (body.kind === 'star') continue;
      worlds.push({ address, system, body });
      if (worlds.length >= n) break;
    }
  }

  const byMake = new Map<Make, Body[]>();
  const byKind = new Map<Body['kind'], number>();
  const impossible: ImpossibleWorld[] = [];
  const findings: Finding[] = [];
  let checkedRivers = 0;
  const MAX_RIVER_WORLDS = 8;

  for (const { address, system, body } of worlds) {
    let list = byMake.get(body.make);
    if (!list) byMake.set(body.make, list = []);
    list.push(body);
    byKind.set(body.kind, (byKind.get(body.kind) ?? 0) + 1);

    for (const f of bodyFaults([body])) {
      impossible.push({ address, bodyId: body.id, make: body.make, kind: body.kind, reason: 'invalidRecord', detail: f.text });
    }
    const waterBad = checkWater(body);
    if (waterBad) impossible.push({ address, bodyId: body.id, make: body.make, kind: body.kind, reason: waterBad.reason, detail: waterBad.detail });
    const airBad = checkAirRetention(system, body);
    if (airBad) impossible.push({ address, bodyId: body.id, make: body.make, kind: body.kind, reason: 'airUncaptured', detail: airBad });
    if (body.make === 'sea' && checkedRivers < MAX_RIVER_WORLDS) {
      const r = checkRiversUphill(system, body);
      if (r.checked) {
        checkedRivers++;
        if (r.uphill > 0) {
          impossible.push({ address, bodyId: body.id, make: body.make, kind: body.kind, reason: 'riversUphill', detail: `${r.uphill} uphill reaches (max +${r.worstRiseM.toFixed(1)} m)` });
        }
      }
    }
  }

  const total = worlds.length;
  const kinds: KindSummary[] = [...byMake.entries()]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([make, list]) => ({
      make,
      count: list.length,
      share: total ? list.length / total : 0,
      warmthK: rangeOf(list.map(b => b.warmth)),
      airPa: rangeOf(list.map(b => b.air)),
      radiusKm: rangeOf(list.map(b => b.radius / 1000)),
      massEarth: rangeOf(list.map(b => b.mass / EARTH_KG)),
      gravityMs2: rangeOf(list.map(b => gravity(b))),
    }));

  const byBodyKind = Object.fromEntries(
    [...byKind.entries()].sort((a, b) => b[1] - a[1]).map(([k, count]) => [k, { count, share: total ? count / total : 0 }]),
  );

  const counts = {
    waterAboveBoiling: impossible.filter(x => x.reason === 'waterAboveBoiling').length,
    waterFrozen: impossible.filter(x => x.reason === 'waterFrozen').length,
    airUncaptured: impossible.filter(x => x.reason === 'airUncaptured').length,
    riversUphill: impossible.filter(x => x.reason === 'riversUphill').length,
    invalidRecord: impossible.filter(x => x.reason === 'invalidRecord').length,
  };

  for (const item of impossible.slice(0, 20)) {
    findings.push({
      severity: 'error',
      text: `${item.address} ${item.bodyId} (${item.make}): ${item.detail}`,
      value: item.reason,
      next: 'doctor ' + item.address,
    });
  }

  const ranges = {
    warmthK: rangeOf(worlds.map(w => w.body.warmth)),
    airPa: rangeOf(worlds.map(w => w.body.air)),
    radiusKm: rangeOf(worlds.map(w => w.body.radius / 1000)),
    massEarth: rangeOf(worlds.map(w => w.body.mass / EARTH_KG)),
    gravityMs2: rangeOf(worlds.map(w => gravity(w.body))),
  };

  const summary = {
    n: total,
    systems: systemsVisited,
    kinds: kinds.length,
    impossible: impossible.length,
    ...counts,
    checkedRivers,
  };

  const failed = flags['fail-if'] && testCondition(summary, flags['fail-if']);
  if (failed && failed.pass) {
    findings.push({ severity: 'error', text: 'Survey met the failure condition ' + failed.condition + '.', value: Number(failed.actual), next: 'survey worlds' });
  }

  return {
    summary,
    kinds,
    byBodyKind,
    ranges,
    impossible,
    checkedRivers,
    table: formatTable(kinds, total, counts, checkedRivers),
    findings,
    failed: !!failed && failed.pass,
    units: { share: 'fraction', warmthK: 'K', airPa: 'Pa', radiusKm: 'km', massEarth: 'M_earth', gravityMs2: 'm/s²' },
  };
}
