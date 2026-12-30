import { expect, it } from 'vitest';
import type { TownEconomy } from '../../../../../src/makers/built/goods/shape';
import { ALL_PEOPLE_BASES, deriveWorldPeople, momentAtElapsedYears } from '../../../../../src/makers/built/settlements';
import type { WorldCauses } from '../../../../../src/makers/built/settlements/people';
import { economyAt } from '../../../../../src/engine/simulate/goods/economy-at';
import { crowdOf, dwellersOf, townCensus, clockAt } from '../../../../../src/engine/simulate/dwellers/dweller';
import { householdOf, roleOfPosition } from '../../../../../src/engine/simulate/dwellers/census';
import { EARTH, EARTH_GIVES } from '../../../makers/built/settlements/civilisation-worlds';

const human = ALL_PEOPLE_BASES.find(p => p.family === 'human')!, swimmer = ALL_PEOPLE_BASES.find(p => p.environment.medium === 'water')!;
const sea: WorldCauses = { ...EARTH, waterShare: 1, arableShare: 0, woodShare: 0, gives: { ...EARTH_GIVES, fossilFuelJ: 0, workableNativeMetalKg: 1e6, underwaterPowerW: 1e12, underwaterFoodW: 1e12, ventMetalKg: 1e8 } };
const config = { peoplesRarity: 1, includeOtherSocieties: true };
const PEOPLES = {
  'on land': { causes: EARTH, base: human, years: [800, 9800, 10400] },
  'under water': { causes: sea, base: swimmer, years: [800, 9800, 10400] },
} as const;

const sum = (lines: readonly number[]) => lines.reduce((s, n) => s + n, 0);
const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThanOrEqual(1e-6 * Math.max(1, Math.abs(a), Math.abs(b)));
const perGood = (towns: readonly TownEconomy[], of: (t: TownEconomy) => Readonly<Record<string, number>>, good: string) => sum(towns.map(t => of(t)[good] ?? 0));
const top = (lines: Readonly<Record<string, number>>, most = 8) => Object.entries(lines).sort((a, b) => b[1] - a[1]).slice(0, most).map(([g, kg]) => `${g} ${Math.round(kg / 1000)} t`).join(', ');

for (const [name, { causes, base, years }] of Object.entries(PEOPLES)) {
  const people = deriveWorldPeople(causes, config, { forcePresent: true, origin: 'native', originMoment: 0n, baseRecord: base, development: { choosesToStay: false } })!;
  it.each(years)(`one people ${name} at %d years: goods and dwellers agree at every level`, year => {
    const moment = momentAtElapsedYears(0n, year), found = economyAt(people, moment);
    if (!found.ok) throw new Error(found.error.kind);
    const economy = found.value, { towns, flows } = economy;

    near(flows.inKg, flows.outKg);
    near(flows.heldInJ + flows.powerJ, flows.heldOutJ + flows.heatOutJ);
    expect(sum(towns.map(t => t.town.heads))).toBe(economy.heads);
    for (const [good, kg] of Object.entries(flows.made)) near(perGood(towns, t => t.madeKgDay, good), kg);
    for (const [good, kg] of Object.entries(flows.consumed)) near(perGood(towns, t => t.consumedKgDay, good), kg);
    near(sum(towns.flatMap(t => t.works.map(w => w.workHoursDay))), flows.workHours);
    for (const s of economy.shipments) expect(s.lostKg).toBeLessThan(s.kg);

    const town = towns[0]!, census = townCensus(people, economy, town);
    for (const hour of [12, 0]) {
      const clock = clockAt(moment + BigInt(hour * 3600) * (1n << 32n), 86400, census.seed);
      expect(sum(crowdOf(people, census, clock).map(m => m.heads))).toBe(town.town.heads);
    }
    const small = townCensus(people, economy, { ...town, town: { ...town.town, heads: 997 },
      works: town.works.map(w => ({ ...w, workHoursDay: w.workHoursDay * 997 / town.town.heads })) });
    const counted = new Map<string, number>(), homes = new Set<number>();
    for (let i = 0; i < small.heads; i++) {
      const { role } = roleOfPosition(small, i);
      counted.set(role, (counted.get(role) ?? 0) + 1);
      homes.add(householdOf(small, i).home);
    }
    const [from, to] = small.working;
    expect(counted.get('elder') ?? 0).toBe(from);
    expect(counted.get('child') ?? 0).toBe(small.heads - to);
    for (const [role, count] of small.roles) if (role !== 'home') expect(counted.get(role)).toBeGreaterThanOrEqual(count);
    expect(sum([...counted.values()])).toBe(small.heads);
    expect(homes.size).toBe(small.households);

    const some = Math.floor(census.heads / 2), dwellers = dwellersOf(people, economy, moment, 86400), who = dwellers.one(town.town.address, some);
    expect(who.ok).toBe(true);
    expect(dwellers.one(town.town.address, some)).toEqual(who);
    expect(dwellers.one(town.town.address, census.heads).ok).toBe(false);
    expect(economyAt(people, moment)).toEqual(found);

    const atHour = (hour: number) => {
      const clock = clockAt(moment + BigInt(hour * 3600) * (1n << 32n), 86400, census.seed);
      return crowdOf(people, census, clock).map(m => `${m.role} ${m.doing} ${m.heads}`).join(', ');
    };
    if (process.env['PROOF']) {
      const body = dwellers.body(town.town.address, some);
      console.log([`## ${name}, year ${year}: ${economy.heads} heads in ${towns.length} towns`,
        `make a day: ${top(flows.made)}`,
        `from (used): ${top(flows.used)}; drawn: ${Math.round(flows.drawn.waterKg / 1000)} t water, ${Math.round(flows.drawn.airKg / 1000)} t air`,
        `work ${Math.round(flows.workHours)} h a day, fire and current ${Math.round((flows.heatJ + flows.powerJ) / 1e9)} GJ`,
        `trade a day: ${economy.shipments.slice(0, 5).map(s => `${s.good} ${s.from.split('/').at(-1)}>${s.to.split('/').at(-1)} ${Math.round(s.kg)} kg`).join(', ') || 'none'}`,
        `short: ${[...new Set(towns.flatMap(t => Object.keys(t.shortKgDay)))].join(', ') || 'nothing'}; missing: ${flows.missing.map(m => `${m.use} (${m.why})`).join(', ') || 'nothing'}`,
        `town 0 (${town.town.heads} heads) noon: ${atHour(12)}`,
        `town 0 midnight: ${atHour(0)}`,
        who.ok ? `dweller ${some}: ${who.value.sex}, ${who.value.ageYears.toFixed(1)} years, ${who.value.role} ${who.value.trade ?? ''}, ${who.value.doing}, wears ${who.value.dress.stuff} x${who.value.dress.layers}, kin ${who.value.kin.length}; body ${body.ok ? `${body.value.heightM.toFixed(2)} m tall ${body.value.lengthM.toFixed(2)} m long ${body.value.totalMassKg.toFixed(1)} kg` : body.error.kind}` : '',
        `cannot yet: ${economy.cannotNext.filter(c => c.ability !== 'fire').slice(0, 6).map(c => `${c.ability} (${c.why})`).join('; ')}`].join('\n'));
    }
  });
}
