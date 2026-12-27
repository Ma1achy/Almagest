import { describe, expect, it } from 'vitest';
import { answerBirths } from '../../../../src/engine/births/verb';
import { formations } from '../../../../src/makers/happenings/births';
import { HappeningCalendar } from '../../../../src/makers/happenings/calendar';
import { causalRingsOf, evaluateDoublePlanet, momentAtAgeMyr, systemAt, type SystemAtMoment } from '../../../../src/universe/births/face';
import { ringFormedMyr } from '../../../../src/universe/births/satellites/rings';
import { steps, type Moment } from '../../../../src/universe/time/clock';
import { phaseOf } from '../../../../src/universe/systems/orbits/orbit';
import { AU, DAY, EARTH_KG, EARTH_M, SUN_KG, periodOf, type Spec } from '../../../../src/universe/systems/record';
import { parse } from '../../../../src/ui/verbs.mjs';

const spec: Spec = { seed: 79, mass: 1, age: 4.6, metals: 0.12 };
const snap = (s: Spec, moment: Moment): SystemAtMoment => {
  const res = systemAt(s, moment);
  if (!res.ok) throw Error(res.error.say);
  return res.value;
};
const atAge = (s: Spec, ageMyr: number) => snap(s, momentAtAgeMyr(snap(s, 0n).birthMoment, ageMyr));

describe('one disc for the planets and for the eye', () => {
  it('has at 3 Myr the size and the lines of ice of the disc the planets were worked out from', () => {
    let held = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const s: Spec = { seed, mass: 1, age: 4.6, metals: 0, stars: 1 };
      const now = atAge(s, 3.2), disc = now.discs[0]!;
      const record = now.matureSystem.discs?.[disc.hostId];
      if (!disc.alive || !record || disc.infall.active) continue;
      held++;
      expect(disc.iceLinesAu.water).toBeCloseTo(record.waterLineAu, 9);
      expect(disc.iceLinesAu.co).toBeCloseTo(record.coLineAu, 9);
      if (disc.companionCutAu === null) expect(disc.scaleAu).toBeCloseTo(record.scaleAu, 9);
      expect(disc.gasMassKg).toBeLessThanOrEqual(record.massKg);
    }
    expect(held).toBeGreaterThan(5);
  });
});

describe('worlds keep one unbroken place while the system forms', () => {
  it('moves every lane by its own period from one day to the next, while discs, stars and lanes change', () => {
    let checked = 0;
    for (const seed of [1, 7, 19, 42, 79, 108]) {
      const s: Spec = { seed, mass: 1, age: 4.6, metals: 0.2 };
      const birth = snap(s, 0n).birthMoment;
      for (const ageMyr of [0.2, 0.9, 1.7, 12, 60]) {
        const from = momentAtAgeMyr(birth, ageMyr), dt = 0.001 * DAY;
        const before = snap(s, from), after = snap(s, from + steps(dt));
        for (const b of before.system.bodies) {
          const next = after.system.bodies.find(x => x.id === b.id);
          if (!b.orbit || !b.about || !next?.orbit || b.id.includes('x')) continue;
          const periodS = periodOf(before.system, b.id), expected = dt / periodS;
          if (expected > 0.2) continue;
          let moved = phaseOf(after.system, b.id, next.orbit, from + steps(dt)) - phaseOf(before.system, b.id, b.orbit, from);
          moved -= Math.round(moved);
          expect(Math.abs(moved - expected), `seed ${seed} ${b.id} at ${ageMyr} Myr`).toBeLessThan(0.02 * expected + 1e-6);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(60);
  }, 60000);

  it('ends on the finished lanes to the bit', () => {
    const today = snap(spec, 0n), later = atAge(spec, 4000);
    for (const b of later.system.bodies) if (b.kind === 'planet') expect(b.orbit!.phase).toBe(today.system.bodies.find(x => x.id === b.id)!.orbit!.phase);
  });
});

describe('a ring has one age', () => {
  it('is absent before the dated forming of it and there after', () => {
    let checked = 0;
    for (let seed = 1; seed <= 60 && checked < 4; seed++) {
      const s: Spec = { seed, mass: 1, age: 4.6, metals: 0.1 };
      const today = snap(s, 0n), ringed = today.matureSystem.bodies.find(b => b.ring);
      if (!ringed) continue;
      const formed = today.events.find(e => e.id === `ring:${ringed.id}`);
      if (!formed) continue;
      checked++;
      expect(formed.ageMyr).toBe(ringFormedMyr(today.matureSystem, ringed));
      const has = (ageMyr: number) => causalRingsOf(today.matureSystem, 0n, ageMyr).some(r => r.hostBodyId === ringed.id);
      expect(has(formed.ageMyr * 0.99)).toBe(false);
      expect(has(formed.ageMyr * 1.01)).toBe(true);
      expect(today.rings.find(r => r.hostBodyId === ringed.id)!.ageMyr).toBeCloseTo(today.ageMyr - formed.ageMyr, 6);
    }
    expect(checked).toBe(4);
  });
});

describe('pairs, jets, light and what people ask', () => {
  it('counts both stars for the room a pair of worlds has round both', () => {
    const base = { primaryMassKg: EARTH_KG, primaryRadiusM: EARTH_M, secondaryMassKg: EARTH_KG, secondaryRadiusM: EARTH_M, separationM: 60000e3,
      hostStarMassKg: SUN_KG, hostLuminosityWatts: 3.8e26, heliocentricOrbitM: 1.2 * AU };
    const round = evaluateDoublePlanet({ ...base, binaryStarMode: 'circumbinary', binaryStarSeparationM: 0.1 * AU, binaryStarSecondaryMassKg: SUN_KG });
    expect(round.hillRadiusM / evaluateDoublePlanet(base).hillRadiusM).toBeCloseTo(0.5 ** (1 / 3), 9);
  });

  it('lets a jet knot fly on at its own speed when the next one is born', () => {
    const young: Spec = { seed: 79, mass: 1, age: 0.0003, metals: 0, stars: 1 };
    let rolls = 0, before = snap(young, 0n).discs[0]!.jet.knots.filter(k => k.lobe === 1);
    const spacing = 0.5 * 31557600;
    for (let i = 1; i <= 240; i++) {
      const now = snap(young, steps(i * spacing)).discs[0]!.jet.knots.filter(k => k.lobe === 1);
      for (const k of now.filter(x => x.index >= 5)) {
        const same = before.find(x => x.index >= 5 && Math.abs(x.ageYears + 0.5 - k.ageYears) < 1e-3);
        // The star under it grows meanwhile, by parts in a million; two knots' speeds differ by parts in a hundred.
        if (same) expect(k.speedKmPerS / same.speedKmPerS).toBeCloseTo(1, 4);
        if (same && same.index !== k.index) rolls++;
      }
      before = now;
    }
    expect(rolls).toBeGreaterThan(0);
  }, 60000);

  it('gives a disc no more light to scatter and reradiate than its star sheds', () => {
    for (const d of atAge(spec, 0.2).levels.filter(l => l.kind === 'disc')) {
      const lum = atAge(spec, 0.2).discs.find(x => x.hostId === d.hostId)?.totalLuminosityWatts;
      if (lum === undefined) continue;
      expect(d.glow.scatteredWatts + d.glow.thermalWatts).toBeLessThan(0.5 * lum);
      expect(d.glow.thermalWatts / d.glow.scatteredWatts).toBeCloseTo(0.65 / 0.35, 9);
    }
  });

  it('tells the calendar the dated steps, forwards and back', () => {
    const today = snap(spec, 0n), calendar = new HappeningCalendar([formations('here', () => today.events)]);
    const last = calendar.last(0n, { kind: 'formation' });
    expect(last.ok && last.value.why.length > 0).toBe(true);
    const first = calendar.next(today.birthMoment - 1_000_000n * steps(31557600), { kind: 'formation' });
    expect(first.ok && first.value.id).toBe('here|birth:collapse');
  });

  it('is a verb: parsed, answered for the visited spec, at a named age', () => {
    const asked = parse(['births', 'why', '--ageMyr', '1.2']);
    expect(asked.flags.ageMyr).toBe('1.2');
    const told = answerBirths({ args: asked.args, flags: asked.flags, address: spec });
    expect(told.ok && (told.value as { stage: string }).stage).toBe('disc');
  });

  it('gives few dead suns worlds of their own', () => {
    let dead = 0, hosts = 0;
    for (let seed = 1; seed <= 1500; seed++) {
      const found = snap({ seed, mass: 1, age: 4, metals: 0, dead: 12, stars: 1 }, 0n);
      dead++;
      if (found.company.deadSunWorlds.some(w => w.origin === 'fallback-disc')) hosts++;
    }
    expect(hosts / dead).toBeGreaterThan(0.002);
    expect(hosts / dead).toBeLessThan(0.025);
  }, 60000);
});
