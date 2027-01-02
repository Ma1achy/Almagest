import { describe, expect, it } from 'vitest';
import { findPlace } from '../../../../../src/app/measure/routes/places.dev';
import { failed } from '../../../../../src/core/result';
import interiors from '../../../../../src/makers/cosmos/interiors/plug';
import agesPlug from '../../../../../src/session/ages/plug';
import deepFieldPlug from '../../../../../src/session/deep-field/plug';
import type { Plug, VerbAsk } from '../../../../../src/session/plug/contract';
import { facesFor } from '../../../../../src/session/plug/faces';
import stuffsPlug from '../../../../../src/session/substances/plug';
import mineralsPlug from '../../../../../src/session/world-fields/minerals/plug';
import { mineralsVerb } from '../../../../../src/session/world-fields/minerals/ask';
import type { OpenHillReport, WorldMineralMap } from '../../../../../src/session/world-fields/minerals/survey';
import { parse } from '../../../../../src/ui/verbs.mjs';
import birthsPlug from '../../../../../src/universe/births/plug';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { keyOf } from '../../../../../src/universe/catalogue';
import { NONE } from '../../../../../src/universe/common';
import { makeSystem } from '../../../../../src/universe/systems/make';
import { AU, type Body, type StarSystem } from '../../../../../src/universe/systems/record';

const noTake: VerbAsk['take'] = async face => failed({ kind: 'not-in-yet', face: String(face), asker: 'test' });

const expectValidMineralAnswer = (value: unknown, bodyId: string) => {
  const row = value as { body?: string; minerals?: Record<string, number> };
  expect(row.body).toBe(bodyId);
  const shares = Object.values(row.minerals ?? {});
  expect(shares.length).toBeGreaterThan(0);
  expect(shares.every(v => Number.isFinite(v) && v > 0)).toBe(true);
  expect(Math.abs(shares.reduce((s, v) => s + v, 0) - 1)).toBeLessThan(1e-6);
};

const askFor = (
  system: StarSystem,
  args: readonly string[],
  flags: Readonly<Record<string, string>> = {},
  extra: Partial<VerbAsk> = {},
): VerbAsk => ({
  args,
  flags,
  seed: system.spec.seed,
  how: NONE,
  moment: 0n,
  address: null,
  system,
  take: noTake,
  ...extra,
});

describe('minerals verb across all body kinds, iron map and open hill proof', () => {
  it('parses point, map and hill forms and rejects invalid flags', () => {
    expect(parse(['minerals', '10', '20'])).toMatchObject({ name: 'minerals', args: ['10', '20'], flags: {} });
    expect(parse(['minerals', 'map', 'iron', '--grid', '8', '--kind', 'A1'])).toMatchObject({
      name: 'minerals', args: ['map', 'iron'], flags: { grid: '8', kind: 'A1' },
    });
    expect(parse(['minerals', 'hill', 'iron', '--cell', '300'])).toMatchObject({
      name: 'minerals', args: ['hill', 'iron'], flags: { cell: '300' },
    });
    expect(() => parse(['minerals', '10', '20', '--cell', '0'])).toThrow('Give --cell as a positive size in metres');
    expect(() => parse(['minerals', '10', '20', '--depth', '2'])).toThrow('Give --depth from 0 to 1');
    expect(() => parse(['minerals', 'map', 'iron', '--grid', '120'])).toThrow('Give --grid between 2 and 90 latitude bands');
  });

  it('answers on airless rocky worlds, icy moons, comets and gas/ice giants (fault [12])', async () => {
    const system = makeSystem({ seed: 1, mass: 1, age: 4.6, metals: 0, stars: 1, crowd: 8 });
    const airless = system.bodies.find(b => b.kind !== 'star' && b.make !== 'giant' && b.make !== 'neptune' && b.air <= 0);
    const giant = system.bodies.find(b => b.make === 'giant' || b.make === 'neptune');
    const comet: Body = {
      id: 'C1', name: 'Comet', kind: 'comet', make: 'soot', about: 'A', orbit: { a: 3 * AU, e: 0.5, inc: 0, node: 0, peri: 0, phase: 0 },
      mass: 2e14, radius: 3200, temperature: 0, day: 36000, tilt: 0.1, lean: 0, turn: 0,
      locked: false, warmth: 58, air: 0, seed: 77,
    };
    const withComet: StarSystem = { ...system, bodies: [...system.bodies, comet] };

    expect(airless).toBeDefined();
    if (airless) {
      const res = await mineralsVerb(askFor(system, ['12', '-34'], { kind: airless.id }));
      expect(res.ok, airless.id).toBe(true);
      if (res.ok) {
        expectValidMineralAnswer(res.value, airless.id);
      }
    }

    if (giant) {
      const top = await mineralsVerb(askFor(system, ['0', '0'], { kind: giant.id, depth: '0' }));
      const core = await mineralsVerb(askFor(system, ['0', '0'], { kind: giant.id, depth: '0.96' }));
      expect(top.ok && core.ok).toBe(true);
      if (top.ok && core.ok) {
        expectValidMineralAnswer(top.value, giant.id);
        expect((core.value as { formation: { stratum: string } }).formation.stratum).toBe('core');
      }
    }

    const cometRes = await mineralsVerb(askFor(withComet, ['0', '0'], { kind: 'C1' }));
    expect(cometRes.ok).toBe(true);
    if (cometRes.ok) {
      expectValidMineralAnswer(cometRes.value, 'C1');
      expect((cometRes.value as { regime: string }).regime).toBe('comet');
    }
  });

  it('produces an iron map and locates the hill where iron ore stands open on a real seeded world', async () => {
    const found = findPlace('planet');
    expect(found.ok).toBe(true);
    if (!found.ok) return;
    const { where, seed } = found.value;
    const galaxy = keyOf(where.galaxy);
    const star = where.star!.in;
    const plugs: readonly Plug[] = [agesPlug, birthsPlug, deepFieldPlug, interiors, stuffsPlug, mineralsPlug];
    const reader: Plug = { id: 'proof-reader', name: 'Proof reader', ticket: 'minerals', reads: ['ages', 'minerals'] };
    const take = facesFor(plugs, { seed, how: NONE })(reader);

    const ages = await take('ages');
    expect(ages.ok).toBe(true);
    if (!ages.ok) return;
    const starAddress = placeKey({ galaxy, star });
    const aged = await ages.value.of({ address: starAddress, moment: 0n });
    expect(aged.ok).toBe(true);
    if (!aged.ok) return;
    const system = aged.value.system!.system;
    const target = system.bodies.find(b => b.kind !== 'star' && b.make !== 'giant' && b.make !== 'neptune' && b.air <= 0)
      ?? system.bodies.find(b => b.id === where.body)!;

    const address = placeKey({ galaxy, star, body: target.id });
    const point = parse(['minerals', '10', '20', '--address', address]);
    const sampled = await mineralsVerb({ ...askFor(system, [], {}, { take }), ...point, system: undefined });
    expect(sampled.ok, sampled.ok ? undefined : JSON.stringify(sampled.error)).toBe(true);
    if (sampled.ok) expectValidMineralAnswer(sampled.value, target.id);

    const mapped = await mineralsVerb(askFor(system, ['map', 'iron'], { kind: target.id, grid: '8' }, { address: starAddress, take }));
    expect(mapped.ok).toBe(true);
    if (!mapped.ok) return;
    const map = mapped.value as WorldMineralMap;
    expect(map.body).toBe(target.id);
    expect(map.what).toBe('iron');
    expect(map.rows).toBe(8);
    expect(map.cols).toBe(16);
    expect(map.cells.length).toBe(8);
    expect(map.max).toBeGreaterThan(map.min);
    expect(map.peak.ironShare).toBeGreaterThan(0);
    expect(map.peak.why.length).toBeGreaterThan(0);

    const hilled = await mineralsVerb(askFor(system, ['hill', 'iron'], { kind: target.id }, { address: starAddress, take }));
    expect(hilled.ok).toBe(true);
    if (!hilled.ok) return;
    const report = hilled.value as OpenHillReport;
    expect(report.body).toBe(target.id);
    expect(report.hill.ironShare).toBeGreaterThan(0);
    expect(report.scales.length).toBe(4);
    expect(report.scales[3]!.cellM).toBe(300);
    expect(report.scales[3]!.oreGrade).toBeGreaterThanOrEqual(report.scales[0]!.oreGrade);
    expect(report.transect.length).toBe(9);
    expect(report.transect[4]!.offsetKm).toBe(0);
  });
});
