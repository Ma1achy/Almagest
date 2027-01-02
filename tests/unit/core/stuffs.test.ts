import { GROWN_SINCE } from './grown-since';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { broken } from '../../../src/core/result';
import { RGB_EDGES_UM } from '../../../src/core/physics/light/colour/crossing';
import { SUBSTANCES } from '../../../src/core/physics/matter/substances/index';
import { NONE } from '../../../src/universe/common';
import { formulaElements, parseChemicalFormula } from '../../../src/core/physics/matter/substances/tables/elements';
import { EXPANSION_PER_K } from '../../../src/core/physics/matter/substances/expansion';
import { allStuffs, stuffById, stuffNumbers } from '../../../src/core/physics/matter/substances/face';
import { bedOf, type Stuff } from '../../../src/core/physics/matter/substances/tables/numbers';
import plug from '../../../src/session/substances/plug';
import { stuffAsked } from '../../../src/session/substances/verb';
import { MINERALS } from '../../../src/makers/land/minerals/catalogue';
import { STONES } from '../../../src/makers/land/terrain/history/stone';

const stuff = (id: string): Stuff => { const s = stuffById(id); if (!s.ok) throw new Error(s.error.id); return s.value; };
const LIGHT_ROWS_BEFORE = 2341;

describe('the one table of stuffs', () => {
  // source: the list as it stood at ed266daa0; 598977234 and 0b336ac74 then set edges between the colours that are given as three numbers
  // source: 697bd5d7a6 and 953b74ea09, of these 986 rows three alone send other light since then, 'highland', 'lunar plain' and 'fresh rock': the measured soils of the Moon
  it('sends light back as the engine\'s own list did before the two were one, and a colour given as three numbers still does so within each of the three', () => {
    const digits = (list: readonly number[] = []) => list.map(x => x.toPrecision(9)), digest = (rows: unknown) => createHash('sha256').update(JSON.stringify(rows)).digest('hex').slice(0, 16);
    const edges = RGB_EDGES_UM.flat(), rows = SUBSTANCES.filter(({ id }) => !GROWN_SINCE.test(id)).slice(0, LIGHT_ROWS_BEFORE), ofThree = rows.filter(({ um }) => edges.every(edge => um.includes(edge)));
    const measured = rows.filter(s => !ofThree.includes(s)).map(s => [s.id, s.index, digits(s.um), digits(s.sent), digits(s.metal?.n), digits(s.metal?.k), digits(s.lossPerM), digits([s.scatterPerM ?? 0])]);
    expect([measured.length, digest(measured)]).toEqual([986, 'f66d6bbe1f204865']);
    const within = ofThree.map(({ id, index, um, sent, lossPerM = [], scatterPerM = 0 }) => {
      const places = [0, ...[edges[0], edges[2], edges[3]].map(edge => um.indexOf(edge!)), ...um.flatMap((x, i) => x >= 1 ? [i] : [])], at = (list: readonly number[]) => list.length ? digits(places.map(i => list[i]!)) : [];
      return [id, index, at(sent), at(lossPerM), digits([scatterPerM])];
    });
    expect([within.length, digest(within)]).toEqual([1355, '3e88acf2f1386364']);
  });

  it('is what light, sound and ground read, row for row', () => {
    expect(SUBSTANCES.map(({ id, index, inertia, body: b }) => [id, index, inertia, b.densityKgM3, b.youngPa, b.poisson, b.lossFactor, b.flowResistivityPaSM2, b.heat.heldJKgK, b.heat.ledWMK, b.heat.expansionPerK, b.bed?.bearingPa, b.bed?.pieceM, b.bed?.rattleShare, b.bed?.softensAtK]))
      .toEqual(allStuffs().map(({ id, optics, thermal, density, stiffness, sound, bed }) => { const { flowResistancePaSM2: flow } = sound, { expansionPerK: grows } = thermal; return [id, optics.index.value, thermal.inertiaJm2Ks05.value, density.value, stiffness.youngPa.value, stiffness.poisson.value, sound.loss.value, flow.known ? flow.value : undefined, thermal.heatHeldJKgK.value, thermal.heatLedWMK.value, grows.known ? grows.value : undefined, ...[bed.bearingPa, bed.pieceM, bed.rattleShare, bed.softensAtK].map(n => n.known ? n.value : undefined)]; }));
  });

  it('gives every number a unit, a source and its place in its range, and calls nothing measured that nobody measured', () => {
    const bad = allStuffs().flatMap(s => stuffNumbers(s).filter(({ entry: e }) => !e.unit || !e.source || e.measured || (e.known ? !(e.range[0] <= e.value && e.value <= e.range[1]) : !e.why)).map(n => `${s.id} ${n.name}`));
    expect(bad).toEqual([]);
  });

  it('holds heat by one law: thermal inertia squared is conductivity times density times heat held', () => {
    const off = allStuffs().filter(s => Math.abs(s.thermal.inertiaJm2Ks05.value ** 2 / (s.thermal.heatLedWMK.value * s.density.value * s.thermal.heatHeldJKgK.value) - 1) > 1e-9);
    expect(off.map(s => s.id)).toEqual([]);
  });

  it('lets no loose or living stuff lead heat better than solid rock does', () => {
    const off = allStuffs().filter(s => (s.structure.looseHeap || s.kind === 'plant' || s.kind === 'animal') && !s.id.startsWith('metallic') && s.thermal.heatLedWMK.value > 1);
    expect(off.map(s => `${s.id} ${s.thermal.heatLedWMK.value.toFixed(2)}`)).toEqual([]);
  });

  it('gives expansion where it was looked up and says so where not', () => {
    expect(Object.keys(EXPANSION_PER_K).filter(id => !stuffById(id).ok)).toEqual([]);
    expect(stuff('aluminium').thermal.expansionPerK).toMatchObject({ known: true, value: 23.1e-6, unit: '1/K' });
    expect(stuff('pumice').thermal.expansionPerK.known).toBe(false);
    expect(SUBSTANCES.find(s => s.id === 'steel')!.body.heat).toEqual({ heldJKgK: 480, ledWMK: 45, expansionPerK: 12e-6 });
  });

  it('says of all that lies loose what it bears and what breaks free, and only of what is frozen together where it softens', () => {
    const beds = SUBSTANCES.flatMap(({ id, body: { bed, looseHeap } }) => bed || looseHeap ? [{ id, looseHeap, bed }] : []);
    expect(beds.filter(b => !b.bed).map(b => b.id)).toEqual([]);
    expect(beds.filter(b => !b.looseHeap).map(b => b.id)).toEqual(['dead leaf']);
    expect(beds.filter(b => b.bed?.softensAtK).map(b => b.id).sort()).toEqual(['comet ice-dust', 'dry ice', 'fine snow', 'old snow', 'snow']);
    expect(SUBSTANCES.find(s => s.id === 'granite')!.body.bed).toBeNull();
    expect(['dead leaf', 'old snow', 'dirt'].map(id => stuff(id).bed.rattleShare)).toMatchObject([{ value: 1e-3 }, { value: 1e-3 }, { value: 1e-2 }]);
    for (const id of ['dirt', 'stained soil']) expect(stuff(id).bed.pieceM).toMatchObject({ value: 4e-3, unit: 'm' });
    expect(() => bedOf({ id: 'ash', looseHeap: true })).toThrow('does not say what it bears');
    expect(() => bedOf({ id: 'rime', bed: { bearingPa: 1, pieceM: 1, frozenTogether: true } })).toThrow('where it melts');
  });

  it('refuses a name it does not have, and a formula that is none', () => {
    expect(stuffById('phlogiston')).toEqual({ ok: false, error: { kind: 'unknown-stuff', id: 'phlogiston' } });
    expect(parseChemicalFormula('Xx2 O')).toMatchObject({ ok: false, error: { kind: 'unknown-element' } });
    expect(formulaElements('H2 O').O).toBeCloseTo(0.888, 3);
  });

  it('is not contradicted by the densities that the land\'s stones and minerals say again', () => {
    const elsewhere = [...Object.entries(STONES).map(([id, s]) => [id, s.rho] as const), ...Object.entries(MINERALS).map(([id, m]) => [id, 1000 * m.densityGCm3] as const)];
    const both = elsewhere.flatMap(([id, kgM3]) => { const f = stuffById(id); return f.ok ? [{ id, kgM3, here: f.value.grainDensity.value, lying: f.value.density.value }] : []; });
    expect(both.length).toBeGreaterThan(30);
    expect(both.filter(b => Math.min(Math.abs(b.kgM3 / b.here - 1), Math.abs(b.kgM3 / b.lying - 1)) > 0.01).map(b => `${b.id} ${b.kgM3} ${b.here}`)).toEqual([]);
  });


  it('answers who asks: kinds, names, one stuff with its sources, and what it does not know', () => {
    expect(stuffAsked(['list'])).toMatchObject({ ok: true, value: { stuffs: allStuffs().length, kinds: { metal: expect.any(Number) } } });
    expect(stuffAsked(['list', 'granite'])).toMatchObject({ ok: true, value: { named: expect.arrayContaining(['granite']) } });
    expect(stuffAsked(['show', 'window', 'glass'])).toMatchObject({ ok: true, value: { numbers: { density: { value: 2500, unit: 'kg/m3', measured: false }, 'thermal.expansionPerK': { value: 9e-6 } } } });
    expect(stuffAsked(['show', 'pumice'])).toMatchObject({ ok: true, value: { numbers: { 'thermal.expansionPerK': { unknown: 'not looked up yet' } } } });
    expect(stuffAsked(['show', 'air'])).toEqual({ ok: false, error: { kind: 'unknown-stuff', id: 'air' } });
    expect(stuffAsked(['weigh'])).toEqual({ ok: false, error: { kind: 'no-such-question', action: 'weigh' } });
  });

  it('answers through its plug on the page, in words when it cannot', async () => {
    const ask = (...args: string[]) => plug.verbs[0]!.answer({ args, flags: {}, seed: 0, how: NONE, moment: 0n, address: null, take: () => broken('a stuff needs no world') });
    expect(await ask('show', 'steel')).toMatchObject({ ok: true, value: { id: 'steel' } });
    expect(await ask('show', 'air')).toEqual({ ok: false, error: { kind: 'usage', say: "No stuff 'air'. Use stuff list TEXT" } });
    expect(await ask('weigh')).toMatchObject({ ok: false, error: { say: "stuff has no 'weigh'. Use list or show" } });
  });
});
