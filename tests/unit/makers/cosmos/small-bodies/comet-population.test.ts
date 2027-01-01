import { valueOf } from '../../../names/value';
import { describe, expect, it } from 'vitest';
import type { Vector3 } from '../../../../../src/core/physics/light/sunlight';
import { filmMoment, moment, steps } from '../../../../../src/universe/time/clock';
import { makeSystem } from '../../../../../src/universe/systems/make';
import { places } from '../../../../../src/universe/systems/orbits/orbit';
import { AU, massOf, SUN_KG, type Body, type StarSystem } from '../../../../../src/universe/systems/record';
import { gravityM3KgS2 as G } from '../../../../../src/core/physics/orbits/period';
import { boltzmannJK } from '../../../../../src/core/physics/constants';
import { carbonMonoxideIce, sublimation } from '../../../../../src/core/physics/matter/sublimation';
import { sceneFrame } from '../../../../../src/universe/time/scene-frames';
import { placed, systemFrame } from '../../../../../src/session/star-systems/scene';
import { outward } from '../../../../../src/universe/systems/orbits/outward';
import { cometActivity, iceGives, openIce, patches, sunlit, TALL, turnsBack, WIDE, type CometState } from '../../../../../src/makers/cosmos/small-bodies/comet';
import { cometNow, cometStateOf } from '../../../../../src/makers/cosmos/small-bodies/comet-now';
import { formOf, waysRound } from '../../../../../src/makers/cosmos/small-bodies/form';
import { movingBody, roundHost } from '../../../../../src/makers/cosmos/small-bodies/moving';
import { beltMember, beltNear, beltSummary, isSmallBody, ringNear, ringPiece, ringPiecesSummary, smallBodyOf } from '../../../../../src/makers/cosmos/small-bodies/population';
import { STUFF } from '../../../../../src/makers/cosmos/small-bodies/substance';
import { fieldAnswer } from '../../../../../src/search/fields';
import { FieldSource } from '../../../../../src/search/field/site';

const S0 = 1361, R = 2500, len = (v: readonly number[]) => Math.hypot(...v);
const systems = Array.from({ length: 24 }, (_, i) => makeSystem({ seed: i + 1, mass: 1, age: 4.6, metals: 0.05 }));
const value = <T>(x: { ok: true; value: T } | { ok: false; error: unknown }): T => { if (!x.ok) throw Error(JSON.stringify(x.error)); return x.value; };

describe('comets', () => {
  const form = formOf({ seed: 777, massKg: 4 / 3 * Math.PI * R ** 3 * 500, radiusM: R, dayS: 2e4, ageGyr: 4, from: 'comet', icy: true });
  const state: CometState = { address: 'c', seed: 777, form, radiusM: R, dayS: 2e4, way: 1, starWatts: 3.828e26, starKg: SUN_KG, fromStarM: [AU, 0, 0], velocityMs: [0, 35000, 0], bodyAxes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] };
  const near = cometActivity(state);

  it('has no sublimation or escaping gas without absorbed light', () => {
    const dark = cometActivity({ ...state, starWatts: 0 });
    expect(dark.iceK).toBe(0);
    expect(dark.gasKgS).toBe(0);
    expect(dark.gasDensityAt([2 * R, 0, 0])).toBe(0);
  });

  it('give water by the balance of their ice with the sun, steeply less past three au', () => {
    const at = (au: number) => iceGives(0.96 * S0 / au ** 2);
    expect(at(1).kelvin).toBeGreaterThan(190);
    expect(at(1).kelvin).toBeLessThan(215);
    expect(at(1).kg / 2.9915e-26).toBeGreaterThan(5e21);
    expect(at(1).kg / 2.9915e-26).toBeLessThan(3e22);
    expect(Math.log2(at(0.5).kg / at(1).kg)).toBeLessThan(2.4);
    expect(Math.log(at(4).kg / at(5).kg) / Math.log(5 / 4)).toBeGreaterThan(5);
    expect(turnsBack(4 * S0, R) / turnsBack(S0, R)).toBeCloseTo(0.25, 9);
  });

  it('uses one system frame for the coma, the dust boundary and the tails', () => {
    const bodyAxes: [Vector3, Vector3, Vector3] = [[0, 1, 0], [-1, 0, 0], [0, 0, 1]];
    const rotatedState = { ...state, fromStarM: [0, -15 * AU, 0] as Vector3, bodyAxes };
    const comet = cometActivity(rotatedState);
    const r = 2 * comet.tails.standoffM;
    expect(comet.tails.antiSun).toEqual([0, -1, 0]);
    expect(comet.dustDensityAt([0, r, 0])).toBe(0);
    expect(comet.dustDensityAt([r, 0, 0])).toBeGreaterThan(0);
    const original = cometActivity({ ...state, fromStarM: [-15 * AU, 0, 0] });
    const gas = original.gasDensityAt([2 * R, R, 0]);
    expect(gas).toBeGreaterThan(0);
    expect(comet.gasDensityAt([-R, 2 * R, 0]) / gas).toBeCloseTo(1, 10);
  });

  it('keeps distant CO outgassing directional and uses the speed and lifetime of CO', () => {
    const comet = cometActivity({ ...state, fromStarM: [35 * AU, 0, 0] });
    const co = sublimation(carbonMonoxideIce, 0.96 * comet.wattsWm2, 0.95);
    const speedMs = Math.sqrt(8 * boltzmannJK * co.temperatureK / (Math.PI * carbonMonoxideIce.moleculeKg));
    expect(comet.composition.co).toBeCloseTo(1, 10);
    expect(comet.gasMs / speedMs).toBeCloseTo(1, 9);
    expect(comet.gasLivesM / (speedMs * 35 ** 2)).toBeCloseTo(1.5e6, 3);
    const lit = sunlit({ form, watts: comet.wattsWm2 }, [1, 0, 0]);
    expect(lit.near[TALL / 2 * WIDE]).toBeGreaterThan(8 * lit.near[TALL / 2 * WIDE + WIDE / 2]!);
  });

  it('let as much through every ball round them as their ground gives', () => {
    const quiet = cometActivity({ ...state, dayS: 1e9 }), dirs = waysRound(1500);
    for (const comet of [near, quiet]) for (const radii of [6, 40]) {
      const r = radii * R, through = (density: (at: Vector3) => number, speed: number) =>
        dirs.reduce((sum, d) => sum + density([d[0] * r, d[1] * r, d[2] * r]), 0) / dirs.length * 4 * Math.PI * r * r * speed;
      expect(Math.abs(through(comet.gasDensityAt, comet.gasMs) / comet.gasKgS - 1)).toBeLessThan(0.05);
      expect(Math.abs(through(comet.dustDensityAt, comet.dustMs) / comet.dustKgS - 1)).toBeLessThan(0.05);
    }
  });

  it('have open ice of their share, more given by day, nothing inside or past where light turns grains back', () => {
    const share = openIce(777), p = patches({ seed: 777, share }), area = (k: number) => Math.cos(Math.PI * ((Math.floor(k / WIDE) + 0.5) / TALL - 0.5));
    const mean = (m: Float64Array) => m.reduce((a, x, k) => a + x * area(k), 0) / m.reduce((a, _, k) => a + area(k), 0);
    expect(Math.abs(mean(p.near) / share - 1)).toBeLessThan(0.25);
    const lit = sunlit({ form, watts: S0 }, [1, 0, 0]);
    expect(lit.near[TALL / 2 * WIDE]).toBeGreaterThan(8 * lit.near[TALL / 2 * WIDE + WIDE / 2]!);
    expect(near.gasDensityAt([0, 0, 0])).toBe(0);
    expect(near.dustDensityAt([-1.2 * near.tails.standoffM, 0, 0])).toBe(0);
  });

  it('trail dust as grains let go under light and pull truly fly', () => {
    expect(near.tails.ionAxis[0]).toBeGreaterThan(0.99);
    expect(near.tails.ionAxis[1]).toBeLessThan(0);
    const mu = G * SUN_KG, omega = Math.sqrt(mu / AU ** 3), v = omega * AU, grainM = 5e-6, ageS = 5 * 86400;
    const round = cometActivity({ ...state, velocityMs: [0, v, 0] }), beta = 3 * 3.828e26 / (16 * Math.PI * 299792458 * mu * 800 * grainM);
    const fly = (push: number) => {
      let p = [AU, 0], q = [0, v];
      const dt = 60;
      const pull = (x: number[]) => { const d = Math.hypot(x[0]!, x[1]!); return x.map(c => -mu * (1 - push) * c / d ** 3); };
      for (let t = 0; t < ageS; t += dt) { const a = pull(p); p = p.map((c, i) => c + q[i]! * dt + a[i]! * dt * dt / 2); const b = pull(p); q = q.map((c, i) => c + (a[i]! + b[i]!) * dt / 2); }
      return p;
    };
    const grain = fly(beta), nucleus = fly(0), turned = omega * ageS, off = [grain[0]! - nucleus[0]!, grain[1]! - nucleus[1]!];
    const outward = off[0]! * Math.cos(turned) + off[1]! * Math.sin(turned), behind = -off[0]! * Math.sin(turned) + off[1]! * Math.cos(turned);
    const told = round.dustTailAt(grainM, ageS);
    expect(Math.abs(told[0] / outward - 1)).toBeLessThan(0.05);
    expect(Math.abs(told[1] / behind - 1)).toBeLessThan(0.05);
  });
});

describe('belts and rings', () => {
  const withBelt = systems.find(s => s.belts.length)!, belt = withBelt.belts[0]!, summary = beltSummary(withBelt, belt);
  const ringed = systems.flatMap(s => s.bodies.filter(b => b.ring && b.ring.depth > 0.05).map(b => ({ s, b })))[0]!;

  it('hold the mass and the light of the belt they are told of, body by body', () => {
    let kg = 0, area = 0;
    const all = Array.from({ length: Math.min(summary.count, 40000) }, (_, i) => value(beltMember(withBelt, belt, i)));
    for (const m of all) { kg += m.small.massKg / STUFF[m.stuff].densityKgM3 * (summary.icy ? 1100 : 2300); area += Math.PI * m.small.radiusM ** 2; }
    const named = withBelt.bodies.filter(b => b.kind === 'dwarf' && b.about === belt.about && b.orbit!.a > belt.inner && b.orbit!.a < belt.outer).reduce((a, b) => a + b.mass, 0);
    expect(summary.count).toBeGreaterThan(1e6);
    expect(kg / summary.totalMassKg).toBeGreaterThan(0.9);
    expect(kg / summary.totalMassKg).toBeLessThanOrEqual(1.0001);
    expect(summary.totalMassKg + named).toBeCloseTo(Math.max(belt.mass, named + belt.mass * 0.1), -18);
    expect(area).toBeLessThan(summary.totalAreaM2);
    const over = (m: number) => all.filter(x => x.small.radiusM > m).length;
    expect(over(summary.largestM / 20) / over(summary.largestM / 10)).toBeCloseTo(2 ** 2.5, 0);
  });

  it('are the same by address in any order, and say so when there is none', () => {
    const last = value(beltMember(withBelt, belt, summary.count - 1));
    expect(value(beltMember(withBelt, belt, 12))).toEqual(value(beltMember(withBelt, belt, 12)));
    expect(last.small.radiusM).toBeGreaterThanOrEqual(149.9);
    expect(beltMember(withBelt, belt, summary.count)).toEqual({ ok: false, error: { kind: 'no-such-member', of: belt.id, index: summary.count, count: summary.count } });
    expect(beltMember(withBelt, belt, 1.5).ok).toBe(false);
    const bare = withBelt.bodies.find(b => !b.ring)!;
    expect(ringPiece(withBelt, bare, 0)).toEqual({ ok: false, error: { kind: 'no-ring', body: bare.id } });
    expect(ringPiecesSummary(bare).ok).toBe(false);
  });

  it('stand where the clock puts them, however it was reached', () => {
    const eye: Vector3 = [belt.inner, 0, 0], t = moment(steps(3600)), found = beltNear(withBelt, belt, eye, t, 8);
    expect(beltNear(withBelt, belt, eye, filmMoment(0n, 3600 * 240, 1 / 240), 8)).toEqual(found);
    expect(filmMoment(0n, 3600 * 30, 1 / 30)).toBe(t);
    expect(found.members).toHaveLength(8);
    expect(found.count).toBe(summary.count);
    const own = found.members[3]!;
    expect(beltNear(withBelt, belt, own.posM, t, 1).members[0]!.address).toBe(own.address);
  });

  it('put into a ring as many moonlets as its breadth and depth bear', () => {
    const { s, b } = ringed, { count, largestM } = value(ringPiecesSummary(b)), first = value(ringPiece(s, b, 0));
    expect(first.small.radiusM).toBeCloseTo(largestM, 6);
    expect(first.orbit.a).toBeGreaterThanOrEqual(b.ring!.inner);
    expect(first.orbit.a).toBeLessThanOrEqual(b.ring!.outer);
    const seen = value(ringNear(s, b, places(s, 0n).get(b.id)!, 0n, 5));
    expect(seen.count).toBe(count);
    for (const p of seen.members) expect(Math.abs(p.distanceM / p.orbit.a - 1)).toBeLessThan(1e-3);
  });

  it('finds a belt member and a ring piece at their own positions beyond the largest 4096', () => {
    const index = 5000;
    const member = value(beltMember(withBelt, belt, index));
    const { s, b } = ringed;
    const piece = value(ringPiece(s, b, index));
    for (const date of [0n, steps(-2e15), steps(3e15)]) {
      const memberEye = roundHost(withBelt, belt.about, date)(member.orbit, 0).posM;
      const pieceEye = roundHost(s, b.id, date)(piece.orbit, 0).posM;
      const nearBelt = beltNear(withBelt, belt, memberEye, date, 1);
      const nearRing = value(ringNear(s, b, pieceEye, date, 1));
      expect(nearBelt.members[0]?.index).toBe(index);
      expect(nearRing.members[0]?.index).toBe(index);
      expect(nearBelt.lookedAt).toBeLessThan(summary.count / 100);
      expect(nearRing.lookedAt).toBeLessThan(nearRing.count / 100);
    }
  });

  it('passes over what spans too little, and gives the largest first while rails are still to be drawn', () => {
    const eye = value(beltMember(withBelt, belt, 300)), at = roundHost(withBelt, belt.about, 0n)(eye.orbit, 0).posM, all = beltNear(withBelt, belt, at, 0n, 40), leastRad = all.members[20]!.angularRad;
    expect(beltNear(withBelt, belt, at, 0n, { most: 40, leastRad }).members).toEqual(all.members.filter(({ angularRad }) => angularRad >= leastRad));
    // source: OURS, a frame near a belt may look closely at a few hundred orbits; the rest are passed over by two numbers each
    for (const turn of [0, .1, .37, .71]) {
      const inBelt: Vector3 = [Math.cos(6.28 * turn), Math.sin(6.28 * turn), 0].map(x => x * (belt.inner + belt.outer) / 2) as Vector3, near = beltNear(withBelt, belt, inBelt, 0n, { most: 16, leastRad: .3 / 900 });
      expect(near.railsTried + near.lookedAt).toBeLessThan(300);
    }
    const thinner = { ...belt, thick: belt.thick * 1.01 }, search = { most: 40, leastRad, newRails: 1000 };
    let found = beltNear(withBelt, thinner, at, 0n, search), calls = 1;
    expect(found.partial).toBe(true);
    for (; found.partial && calls < 1000; calls++) found = beltNear(withBelt, thinner, at, 0n, search);
    expect(found.partial).toBeUndefined();
    expect(found).toEqual(beltNear(withBelt, thinner, at, 0n, { most: 40, leastRad }));
  });

  it('agrees with an exhaustive ring search across a partially filled size band', () => {
    const { s, b } = ringed;
    const originalCount = value(ringPiecesSummary(b)).count;
    const host = { ...b, ring: { ...b.ring!, depth: b.ring!.depth * 723.5 / originalCount } };
    const { count } = value(ringPiecesSummary(host));
    expect(count).toBe(723);
    const time = steps(-3e15);
    const move = roundHost(s, host.id, time);
    const all = Array.from({ length: count }, (_, index) => {
      const member = value(ringPiece(s, host, index));
      return { ...member, ...move(member.orbit, 0) };
    });
    const centre = places(s, time).get(host.id)!;
    const eyes = [centre, all[711]!.posM, all[508]!.posM.map((x, i) => x + all[508]!.velMs[i]!) as Vector3];
    for (const eye of eyes) {
      const ranked = all.map(({ index, posM, small }) => {
        const distance = len(posM.map((x, i) => x - eye[i]!));
        return { index, distance, angle: Math.min(1, small.radiusM / distance) };
      }).sort((a, b) => b.angle - a.angle || a.distance - b.distance || a.index - b.index);
      expect(value(ringNear(s, host, eye, time, 12)).members.map(p => p.index)).toEqual(ranked.slice(0, 12).map(p => p.index));
    }
  });
});

describe('small bodies of generated systems', () => {
  const smalls = systems.slice(0, 12).flatMap(s => s.bodies.filter(isSmallBody).map(b => ({ s, b })));

  it('move as the system says, at the speed that it moves them', () => {
    for (const { s, b } of smalls.filter(x => x.b.kind !== 'moon').slice(0, 20)) {
      const t = steps(4e6), h = 50, at = (seconds: number) => { const w = places(s, steps(4e6 + seconds)), a = w.get(b.about!)!; return w.get(b.id)!.map((v, i) => v - a[i]!); };
      const now = movingBody(s, b.id, t), a = at(-h), c = at(h), host = places(s, t).get(b.about!)!;
      expect(len(now.posM.map((v, i) => v - host[i]! - at(0)[i]!))).toBeLessThan(1e-9 * b.orbit!.a);
      expect(len(now.velMs.map((v, i) => v - (c[i]! - a[i]!) / (2 * h)))).toBeLessThan(1e-3 * Math.sqrt(G * massOf(s, b.about!) / b.orbit!.a));
    }
  });

  it('stand with their centre of mass on their orbit, far and near, on ground of their own', () => {
    expect(smalls.length).toBeGreaterThan(15);
    for (const { s, b } of smalls) {
      const frame = systemFrame(s, sceneFrame(3), [1, 2, 0.1]), own = smallBodyOf(s, b), mid = outward(s)(places(s, 0n).get(b.id)!);
      const seen = (radii: number) => placed(s, frame, 0n, [mid[0] + radii * b.radius, mid[1], mid[2]], 16).spheres.find(x => x.id === b.id);
      const close = seen(8)!, far = seen(900);
      expect(close.land?.small?.body).toEqual(own.small);
      if (b.kind === 'comet') {
        const state = cometStateOf(s, b, 0n)!;
        expect(state.bodyAxes.flatMap(outward(s))).toEqual(close.spin!.axes);
        expect(state.way).toBe(close.spin!.way);
      }
      if (far) { expect(far.land).toBe(close.land); expect(far.position).toEqual(close.position); expect(far.reflects).toBe(close.reflects); }
      const axes = close.spin!.axes!, middle = [0, 1, 2].map(q => close.position[q]! + [0, 1, 2].reduce((sum, k) => sum + own.form.mass[k]! * b.radius * axes[3 * k + q]!, 0));
      middle.forEach((x, q) => expect(Math.abs(x - mid[q]!)).toBeLessThan(1e-3 * b.radius + 1e-4));
    }
  });

  it('answer the register on their own shape', () => {
    const { s, b } = smalls.find(x => x.b.kind === 'comet')!, belt = s.belts[0];
    const host = { ...new FieldSource(1).host({ ticks: '0' }), system: () => s as StarSystem, where: () => places(s, 0n), body: () => b as Body, planet: () => undefined, land: () => ({}), mix: () => undefined };
    const read = (id: string, dir?: Vector3) => valueOf(fieldAnswer({ ...host, address: { seed: 1, ticks: '0', body: b.id, belt: belt?.id } } as never, id, dir ? { dir } : {})).value;
    expect(read('planet.smallSort')).toBe(smallBodyOf(s, b).form.sort);
    expect(read('ground.pull', [1, 0, 0])).toBeGreaterThan(0);
    expect(read('planet.comaRate')).toBeCloseTo(cometNow(s, b, 0n)!.gasKgS, 9);
    if (belt) expect(read('system.beltBodies')).toBe(beltSummary(s, belt).count);
  });
});
