import { describe, it, expect } from 'vitest';
import { type Spec, AU } from '../../../../../src/universe/systems/record';
import { systemAt, momentAtAgeMyr } from '../../../../../src/universe/births/face';
import { makeSystem } from '../../../../../src/universe/systems/make';
import { steps, YEAR_S, UniverseClock } from '../../../../../src/universe/time/clock';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { GLYPHS } from '../../../../../src/engine/render/glyphs/dots';
import { systemFrame } from '../../../../../src/session/star-systems/scene';
import { universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { drawSystemBirth, drawBirthTimeline } from '../../../../../src/engine/render/births/draw';
import { answerBirths } from '../../../../../src/engine/simulate/births/verb';
import { fieldOf, readField } from '../../../../../src/search/fields';
import { fieldList } from '../../../../../src/search/field/list.dev';
import { FieldSource, fieldSite } from '../../../../../src/search/field/site';
import { HOME } from '../../../../../src/universe/address/home';
import { add, len, sub } from '../../../../../src/core/math/vec';
import { formOf } from '../../../../../src/makers/cosmos/small-bodies/form';
import { roundHost } from '../../../../../src/makers/cosmos/small-bodies/moving';
import { ringNear, ringPiece } from '../../../../../src/makers/cosmos/small-bodies/population';

it('follows one seeded disc to settled planets and resolves an icy ring piece at close range', () => {
  const spec = { seed: 17, mass: 1, age: 4.6, metals: 0.05 };
  const settled = systemAt(spec, 0n);
  if (!settled.ok) throw Error(settled.error.kind);
  const today = settled.value;
  const early = systemAt(spec, momentAtAgeMyr(today.birthMoment, 1));
  if (!early.ok) throw Error(early.error.kind);
  const young = early.value;
  expect(young.stage).toBe('disc');
  const ring = today.rings.find(ring => ring.hostBodyId === 'A3')!;
  expect(ring.matter.waterIceShare).toBeGreaterThan(0.5);
  const host = today.system.bodies.find(body => body.id === ring.hostBodyId)!;
  expect(young.discs.some(disc => disc.alive)).toBe(true);
  expect(today.stage).toBe('finished');
  expect(today.system.bodies.some(body => body.kind === 'planet')).toBe(true);
  expect(today.discs.some(disc => disc.alive)).toBe(false);
  const frame = systemFrame(today.system, universeFrame(), [0, 0, 0]);
  expect(drawSystemBirth(new FlatScene(GLYPHS), frame, young).linesAdded).toBeGreaterThan(20);
  expect(drawSystemBirth(new FlatScene(GLYPHS), frame, today).linesAdded).toBeGreaterThan(20);

  const found = ringPiece(today.system, host, 5000);
  if (!found.ok) throw Error(found.error.kind);
  const piece = found.value;
  expect(piece.small.icy).toBe(true);
  const form = formOf(piece.small);
  expect(form.eggs.length).toBeGreaterThan(0);
  const positionM = roundHost(today.system, host.id, today.moment)(piece.orbit, 0).posM;
  const eyeM = add(positionM, [0, 0, 2 * piece.small.radiusM]);
  const near = ringNear(today.system, host, eyeM, today.moment, 1);
  if (!near.ok) throw Error(near.error.kind);
  expect(near.value.members[0]?.index).toBe(piece.index);
  const angularDiameterRad = 2 * Math.asin(piece.small.radiusM / len(sub(positionM, eyeM)));
  expect(angularDiameterRad * 180 / Math.PI).toBeCloseTo(60, 5);
  console.log('Disc to ice', today.system.spec.seed, host.id, piece.index, piece.small.radiusM, young.moment.toString(), eyeM);
});

describe('systemAt closed-form lifecycle and today bit-exactness', () => {
  it('progresses from cloud to falling gas, disc, belts, and equals makeSystem to the last bit today', () => {
    const spec: Spec = { seed: 79, mass: 1.0, age: 4.6, metals: 0.12 };
    const todayRes = systemAt(spec, 0n);
    expect(todayRes.ok).toBe(true);
    if (!todayRes.ok) return;
    const today = todayRes.value;
    expect(today.stage).toBe('finished');
    expect(today.system).toEqual(makeSystem(spec));

    const cloudRes = systemAt(spec, momentAtAgeMyr(today.birthMoment, -0.35));
    const infallRes = systemAt(spec, momentAtAgeMyr(today.birthMoment, 0.08));
    const discLife = today.discs[0]!.lifetimeMyr;
    const discRes = systemAt(spec, momentAtAgeMyr(today.birthMoment, Math.min(1.1, 0.55 * discLife)));
    const beltsRes = systemAt(spec, momentAtAgeMyr(today.birthMoment, discLife + 6));

    expect(cloudRes.ok && infallRes.ok && discRes.ok && beltsRes.ok).toBe(true);
    if (!cloudRes.ok || !infallRes.ok || !discRes.ok || !beltsRes.ok) return;

    expect(cloudRes.value.stage).toBe('cloud');
    expect(cloudRes.value.system.bodies).toHaveLength(0);
    expect(infallRes.value.stage).toBe('falling-gas');
    expect(infallRes.value.discs[0]!.infall.active).toBe(true);
    expect(infallRes.value.discs[0]!.jet.active).toBe(true);
    expect(discRes.value.stage).toBe('disc');
    expect(discRes.value.discs[0]!.alive).toBe(true);
    expect(beltsRes.value.stage).toBe('belts');
    expect(beltsRes.value.discs[0]!.alive).toBe(false);

    if (today.system.belts.length > 0 && beltsRes.value.debrisBelts.length > 0) {
      expect(beltsRes.value.debrisBelts[0]!.currentMassKg).toBeGreaterThan(today.system.belts[0]!.mass * 2);
    }

    for (const seed of [1, 7, 19, 42, 108, 333]) {
      const s: Spec = { seed, mass: 0.5 + (seed % 7) * 0.2, age: 1.5 + (seed % 5), metals: ((seed % 5) - 2) * 0.15 };
      const snap = systemAt(s, 0n);
      expect(snap.ok).toBe(true);
      if (snap.ok) expect(snap.value.system).toEqual(makeSystem(s));
    }
  });

  it('gives identical bits when jumped to, played at 30 or 240 fps, or asked backwards', () => {
    const spec: Spec = { seed: 42, mass: 1.05, age: 0.0012, metals: 0.05 };
    const start = -steps(120 * YEAR_S);
    const target = start + steps(60 * YEAR_S);

    const jumped = systemAt(spec, target);
    const clock30 = new UniverseClock(start);
    for (let i = 0; i < 30 * 10; i++) clock30.pass(1 / 30, 6 * YEAR_S);
    const played30 = systemAt(spec, clock30.now);

    const clock240 = new UniverseClock(start);
    for (let i = 0; i < 240 * 10; i++) clock240.pass(1 / 240, 6 * YEAR_S);
    const played240 = systemAt(spec, clock240.now);

    expect(clock30.now).toBe(target);
    expect(clock240.now).toBe(target);
    expect(played30).toEqual(jumped);
    expect(played240).toEqual(jumped);

    const times = [-0.5, 0.05, 0.4, 1.2, 8.0, 120.0, 4600.0];
    if (!jumped.ok) return;
    const b0 = jumped.value.birthMoment;
    const forward = times.map(t => systemAt(spec, momentAtAgeMyr(b0, t)));
    const backward = [...times].reverse().map(t => systemAt(spec, momentAtAgeMyr(b0, t))).reverse();
    expect(backward).toEqual(forward);
  });
});

describe('mass conservation from cloud to planets, star and loss', () => {
  it('conserves total mass at every epoch with non-negative components and monotonic wind loss', () => {
    for (const seed of [3, 14, 29, 79, 144, 256, 512]) {
      const spec: Spec = { seed, mass: 0.4 + (seed % 9) * 0.2, age: 4.5, metals: 0.05 };
      const base = systemAt(spec, 0n);
      expect(base.ok).toBe(true);
      if (!base.ok) continue;
      const b0 = base.value.birthMoment;
      let prevLoss = 0;
      for (const ageMyr of [-0.8, -0.01, 0.01, 0.15, 0.6, 1.8, 5.0, 25.0, 200.0, 4500.0]) {
        const res = systemAt(spec, momentAtAgeMyr(b0, ageMyr));
        expect(res.ok).toBe(true);
        if (!res.ok) continue;
        const L = res.value.ledger;
        const parts = [
          L.starsKg, L.envelopeKg, L.discGasKg, L.discDustKg,
          L.boundWorldsKg, L.beltsAndRingsKg, L.ejectedWorldsKg, L.windAndEvaporationLostKg,
        ];
        for (const v of parts) {
          expect(Number.isFinite(v)).toBe(true);
          expect(v).toBeGreaterThanOrEqual(0);
        }
        const sum = parts.reduce((a, b) => a + b, 0);
        expect(Math.abs(sum - L.initialCloudKg) / L.initialCloudKg).toBeLessThan(1e-11);
        expect(Math.abs(L.totalAccountedKg - L.initialCloudKg) / L.initialCloudKg).toBeLessThan(1e-11);
        if (ageMyr < 0) expect(L.windAndEvaporationLostKg).toBe(0);
        expect(L.windAndEvaporationLostKg + 1e-6 * L.initialCloudKg).toBeGreaterThanOrEqual(prevLoss);
        prevLoss = L.windAndEvaporationLostKg;
      }
    }
  });
});

describe('LOD conservation, FlatScene debug drawing, verb, failure handling, and register fields', () => {
  it('conserves dust mass and scattered/thermal light across glow, bands, and pieces LODs', () => {
    for (const ageGyr of [0.001, 0.025]) {
      const low = systemAt({ seed: 79, mass: 1.0, age: ageGyr, metals: 0.12 }, 0n, { radiusPx: 2 });
      const mid = systemAt({ seed: 79, mass: 1.0, age: ageGyr, metals: 0.12 }, 0n, { radiusPx: 18 });
      const high = systemAt({ seed: 79, mass: 1.0, age: ageGyr, metals: 0.12 }, 0n, { radiusPx: 80 });
      expect(low.ok && mid.ok && high.ok).toBe(true);
      if (!low.ok || !mid.ok || !high.ok) continue;
      expect(low.value.levels[0]!.chosenLevel).toBe('glow');
      expect(mid.value.levels[0]!.chosenLevel).toBe('bands');
      expect(high.value.levels[0]!.chosenLevel).toBe('pieces');

      for (const bundle of high.value.levels) {
        const bandDust = bundle.bands.reduce((s, b) => s + b.dustMassKg, 0);
        const pieceDust = bundle.pieces.reduce((s, p) => s + p.dustMassKg, 0);
        const bandScat = bundle.bands.reduce((s, b) => s + b.scatteredWatts, 0);
        const pieceScat = bundle.pieces.reduce((s, p) => s + p.scatteredWatts, 0);
        expect(Math.abs(bandDust - bundle.glow.totalDustMassKg) / Math.max(bundle.glow.totalDustMassKg, 1)).toBeLessThan(1e-10);
        expect(Math.abs(pieceDust - bundle.glow.totalDustMassKg) / Math.max(bundle.glow.totalDustMassKg, 1)).toBeLessThan(1e-10);
        expect(Math.abs(bandScat - bundle.glow.scatteredWatts) / Math.max(bundle.glow.scatteredWatts, 1)).toBeLessThan(1e-10);
        expect(Math.abs(pieceScat - bundle.glow.scatteredWatts) / Math.max(bundle.glow.scatteredWatts, 1)).toBeLessThan(1e-10);
      }
    }
  });

  it('draws 3D birth rings/lines/marks and screen timeline, answers every births verb action, and surfaces typed faults', () => {
    const out = new FlatScene(GLYPHS);
    const frame = systemFrame(makeSystem({ seed: 79, mass: 1, age: 4.6, metals: 0.12 }), universeFrame(), [0, 0, 0]);
    const young = systemAt('system:79?age=0.0002&mass=1&metals=0.12', 0n);
    expect(young.ok).toBe(true);
    if (!young.ok) return;

    const drawn = drawSystemBirth(out, frame, young.value);
    expect(drawn.linesAdded).toBeGreaterThan(20);
    expect(drawn.marksAdded).toBeGreaterThan(5);
    const tl = drawBirthTimeline(out, young.value, { widthPx: 1280, heightPx: 720, writeLabels: true });
    expect(tl.ticksDrawn).toBe(8);
    expect(tl.cursorXPx).toBeGreaterThan(tl.x0Px);
    expect(tl.cursorXPx).toBeLessThan(tl.x1Px);
    expect(out.letters.count).toBeGreaterThan(0);

    for (const action of ['at', 'timeline', 'disc', 'rings', 'company', 'levels', 'why'] as const) {
      const res = answerBirths({ args: [action, 'system:79?age=0.001'] });
      expect(res.ok, action).toBe(true);
    }
    const dbl = answerBirths({ args: ['double', '1', '1', '60000', '1', '1'] });
    expect(dbl.ok).toBe(true);

    expect(answerBirths({ args: ['at', 'bad-address'] })).toMatchObject({ ok: false, error: { kind: 'invalid-address' } });
    expect(answerBirths({ args: ['unknown-subcommand'] })).toMatchObject({ ok: false, error: { kind: 'usage' } });
    expect(systemAt({ seed: 1, mass: 1, age: 0.001, metals: 0, birth: 'class-0' }, 0n)).toMatchObject({ ok: false, error: { kind: 'kept-record' } });
  });

  it('registers system.grains (no longer missing) and disc pebble/lifetime fields in the field register', () => {
    const grainsField = fieldOf('system.grains');
    expect(grainsField.state).toBe('used');
    expect(fieldList.find(f => f.id === 'system.grains')?.why).toBeUndefined();

    const source = new FieldSource(1);
    const host = source.host({ ticks: '0', galaxy: HOME, star: [0, 0, 0, 0, 5] });
    const site = fieldSite(host, { systemM: [2.5 * AU, 0, 0] });

    const maxMm = readField(grainsField, site);
    expect(typeof maxMm).toBe('number');
    expect(maxMm as number).toBeGreaterThan(0);

    const mix = grainsField.mix!(site);
    expect(mix).toBeDefined();
    const totalShare = Array.from(mix!.share).reduce((a, b) => a + b, 0);
    expect(totalShare).toBeCloseTo(1, 10);

    for (const id of ['system.birthStage', 'system.discLifetime', 'system.maxGrain', 'system.pebbleShare', 'system.pebbleHeight']) {
      const val = readField(fieldOf(id), site);
      expect(val, id).not.toBeNull();
    }
  });
});
