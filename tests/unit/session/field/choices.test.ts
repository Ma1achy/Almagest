import { valueOf } from '../../names/value';
import { broken } from '../../../../src/core/result';
import { UniverseChanges } from '../../../../src/names/change/updates';
import { beforeAll, expect, it, vi } from 'vitest';
import { findPlace } from '../../../../src/app/measure/routes/places.dev';
import { resolveStar } from '../../../../src/search/distance/far';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import { universeFrame } from '../../../../src/core/physics/frames/coordinates';
import { WebTree } from '../../../../src/engine/render/web/tree';
import { workerCrew } from '../../../../src/engine/run/jobs/crew';
import { SCREEN } from '../../../../src/engine/render/debug-picture/scene';
import { Jobs } from '../../../../src/engine/run/jobs/queue';
import { STELLAR_POINT_FLOATS, Word } from '../../../../src/makers/cosmos/galaxy/types';
import { chooseFields, fieldList, findFields, sciences } from '../../../../src/search/field/list.dev';
import { addressedFieldService, type FieldRequest } from '../../../../src/search/field/service';
import { fields } from '../../../../src/search/fields';
import { samplePatch, type Patch } from '../../../../src/kinds/land/planet/land/ground/patch';
import type { PageMaker } from '../../../../src/kinds/land/planet/land/page/maker';
import { world as landWorld } from '../../../../src/makers/land/planet-sites/land/ground/relief';
import { FlatBodies } from '../../../../src/session/bodies';
import { SIDE } from '../../../../src/session/things/ground';
import { FieldViews } from '../../../../src/session/field/view';
import { OpenGalaxies } from '../../../../src/session/galaxy/galaxies';
import { OpenUniverse } from '../../../../src/session/world';
import { galaxyIn } from '../../../../src/session/galaxy/frame';
import { BareSelection } from '../../../../src/session/selection';
import type { BareSession } from '../../../../src/session/index';
import { BareTravel } from '../../../../src/session/flight/travel';
import { LEAST } from '../../../../src/universe/catalogue/hosts';
import { wordOf } from '../../../../src/universe/address/index';
import { keyOf, NOW, openCatalogue } from '../../../../src/universe/catalogue/index';
import { UniverseClock } from '../../../../src/universe/time/clock';
import { NONE } from '../../../../src/universe/common';
import { fieldCommand } from '../../../../src/ui/commands/fields.dev';

it('lists every field once, by scale and science, and takes a choice of up to six', () => {
  expect(fieldList.map(f => f.id)).toEqual(fields.map(f => f.id));
  for (const science of sciences) expect(fieldList.some(f => f.science === science)).toBe(true);
  expect(fieldList.filter(f => f.why)).toHaveLength(fields.filter(f => f.state === 'not in yet').length);
  expect(findFields('climate planet wind').map(f => f.id)).toContain('planet.wind');
  expect(findFields('life things trees').map(f => f.id)).toContain('things.trees');
  expect(valueOf(chooseFields('planet.height, ground.height height'))).toMatchObject({ layout: 'height', list: [{ id: 'planet.height' }, { id: 'ground.height' }] });
  expect(valueOf(chooseFields('off'))).toBeUndefined();
  expect(chooseFields('planet.hight')).toMatchObject({ ok: false, error: { message: expect.stringContaining('No field planet.hight') } });
  expect(chooseFields(Array(7).fill('planet.height').join(' '))).toMatchObject({ ok: false, error: { message: expect.stringContaining('1 to 6') } });
  expect(fieldList.find(f => f.id === 'galaxy.magnetic')!.why).toBe('No local catalogue reading');
});

it('answers the console and the command line by one verb', () => {
  const debug = { ...DEBUG }, shown: string[] = [];
  const engine = { session: { debug, obs: { shaderDebugMode: 0 }, anticipate() {}, markDirty: () => {} }, changed: () => shown.push('changed') };
  expect(fieldCommand(engine as never, 'field galaxy.HI,planet.height height')).toBe('Fields: galaxy.HI, planet.height');
  expect(debug.system).toBe('bare');
  expect(debug.fields!.layout).toBe('height');
  expect(fieldCommand(engine as never, 'fields geology planet')).toContain('planet.height');
  expect(fieldCommand(engine as never, 'field nothing.here')).toContain('No field nothing.here');
  fieldCommand(engine as never, 'field off');
  expect(debug.fields).toBeUndefined();
  expect(shown).toHaveLength(2);
});

const place = valueOf(findPlace('ground'));
const sky = openCatalogue({ seed: place.seed }), star = resolveStar(place, sky, NONE)!;
const address = keyOf(place.where.galaxy);

function world(asked: FieldRequest[], failures: string[] = []) {
  const camera = defaultCamera(640, 480), record = new Float32Array(STELLAR_POINT_FLOATS);
  record.set(star.at);
  new Uint32Array(record.buffer)[Word.seed_id] = wordOf(star.in!);
  Object.assign(camera, { mode: 'fly', flyQuat: [0, 0, 0, 1], flyPos: [star.at[0], star.at[1], star.at[2] + 1] });
  const { frame: scene, params, record: { place: stands } } = valueOf(galaxyIn(sky, universeFrame(), place.where.galaxy)), tree = new WebTree([...stands.cell]);
  sky.around(stands, .1, NOW, LEAST[2], (key, rows) => { tree.addTile(key, rows); });
  const galaxies = new OpenGalaxies(sky, universeFrame());
  const session = { camera, clock: new UniverseClock(), params, address, changes: new UniverseChanges({ seed: place.seed }),
    flightFrames: () => ({ scene, known: [scene] }), gpu: { bodies: null }, flat: { heldStars: () => [record] }, anticipate() {}, markDirty: () => {},
    notice(message: string) { failures.push(message); } };
  const trip = new BareTravel(session as unknown as BareSession, place.seed);
  const jobs = new Jobs(workerCrew(() => { throw Error('No worker of the crew samples fields'); }, 2));
  const service = addressedFieldService(session.changes);
  const views = new FieldViews(() => jobs, async request => {
    asked.push(request);
    const reply = await service(structuredClone(request));
    if (!reply.ok) failures.push(request.field + ': ' + reply.error.message);
    return reply;
  }, () => {});
  const maker: PageMaker<Patch> = { stop() {}, ask: (job, done) =>
    queueMicrotask(() => done(samplePatch(landWorld(job.land, job.radiusM), job, SIDE), 0)) };
  const selection = new BareSelection(new FlatBodies(() => {}, () => maker), undefined, views, new OpenUniverse({ tree, space: { frame: universeFrame(), cell: stands.cell } }, galaxies));
  let first = true, sent: unknown;
  const frame = (text: string | undefined, bodies = false) => {
    const data = { camera, frames: trip.flightFrames(), debug: { ...DEBUG, system: 'bare', fields: text ? valueOf(chooseFields(text)) : undefined },
      address, time: session.clock.now, viewChanged: true, seed: place.seed, ...bodies && sent !== trip.stars.scene && { bodies: trip.stars.scene },
      ...first && { afresh: true } };
    first = false;
    if (bodies) sent = trip.stars.scene;
    let { result } = selection.answer(data);
    while (galaxies.make(Infinity)) ({ result } = selection.answer({ ...data, afresh: undefined }));
    return result;
  };
  const settle = async (text: string, bodies = false) => {
    let result = frame(text, bodies), still = 0, lastPatches = selection.out.patches.count;
    for (let turn = 0; turn < 400; turn++) {
      await new Promise(resolve => setTimeout(resolve, 0));
      const before = asked.length;
      result = frame(text, bodies);
      const groundLate = bodies && result.reading.late.some(what => what.startsWith('ground') || what === 'globes');
      const count = selection.out.patches.count;
      if (!views.waiting && asked.length === before && !groundLate && count === lastPatches) {
        if (++still >= 2) return result;
      } else still = 0;
      lastPatches = count;
    }
    throw Error('Pages did not stop coming');
  };
  const triangles = () => selection.out.patches.count / 3;
  const letters = () => selection.out.letters.count;
  return { failures, trip, frame, settle, triangles, letters, selection, views, camera };
}

let asked: FieldRequest[], at: ReturnType<typeof world>, bare: number, plain: number;
beforeAll(() => {
  asked = [];
  at = world(asked);
  at.frame(undefined);
  plain = at.triangles();
  bare = at.letters();
});

it('asks and draws nothing while no field is chosen', () => {
  expect(asked).toHaveLength(0);
  expect(bare).toBe(0);
});

it('draws a field of the disc on the galaxy node, coarse first, and lets it go when off', async () => {
  const result = await at.settle('galaxy.density');
  expect(result.error).toBe('');
  expect(asked[0]!.view.side).toBe(5);
  expect(asked.map(r => r.view.side)).toContain(17);
  expect(asked.every(r => r.address.galaxy && !r.address.star)).toBe(true);
  expect(at.triangles()).toBeGreaterThan(plain + 2 * 4 * 4);
  expect(at.letters()).toBeGreaterThan(0);
  const n = asked.length;
  at.frame(undefined);
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(at.triangles()).toBe(plain);
  expect(at.letters()).toBe(0);
  expect(asked).toHaveLength(n);
});

it('says of a field not in yet that it is not, and asks nothing for it', async () => {
  const n = asked.length;
  await at.settle('galaxy.magnetic');
  expect(asked).toHaveLength(n);
  expect(at.triangles()).toBe(plain + 2);
  expect(at.letters()).toBeGreaterThan(0);
  at.frame(undefined);
});

it('hangs numbers, orbits and a ball\'s own field on the nodes of an opened system', async () => {
  at.trip.stars.open({ ...star, star: true, mass: 1 });
  const ready = await at.trip.stars.ready;
  if (!ready) broken('An opened star has a date');
  valueOf(ready);
  expect(at.trip.go(place.where.body!)).toBe(true);
  expect(at.trip.stars.scene?.of).toEqual(star.in);
  const landed = () => at.trip.stars.scene?.spheres.find(({ id }) => id === place.where.body)?.land;
  await vi.waitFor(() => { at.frame(undefined, true); expect(landed(), 'the land of a world comes after its star').toBeDefined(); }, { timeout: 300_000, interval: 50 });
  const before = at.triangles(), lines = at.selection.out.lines.count, n = asked.length;
  const result = await at.settle('star.mass,system.axis,planet.range,planet.height', true);
  expect(result.error).toBe('');
  const made = asked.slice(n), of = (id: string) => made.filter(r => r.field === id);
  expect(of('star.mass').every(r => r.address.sun && r.address.star)).toBe(true);
  expect(of('planet.height').some(r => r.address.body === place.where.body && r.view.face === 5)).toBe(true);
  expect(at.triangles()).toBeGreaterThan(before);
  expect(at.selection.out.lines.count).toBeGreaterThan(lines);
  const screen = at.selection.out.letters;
  expect(screen.words.slice(0, screen.count * 16).some((word, i) => i % 16 === 7 && word !== SCREEN)).toBe(true);
  at.frame(undefined, true);
}, 600000);

it('colours the ground\'s own patches by a field of the ground, and by a second one as height', async () => {
  const flat = await at.settle('planet.radius', true);
  expect(flat.error).toBe('');
  expect(flat.patches).toBeGreaterThan(0);
  const patches = at.selection.out.patches, colours = () => new Set(Array.from({ length: patches.count }, (_, i) => patches.words[i * 8 + 3]));
  const asGround = colours().size, count = patches.count, n = asked.length;
  const result = await at.settle('ground.height', true);
  expect(result.error).toBe('');
  const made = asked.slice(n);
  expect(made.length).toBeGreaterThan(0);
  expect(made.every(r => r.field === 'ground.height' && r.view.side === 5 && r.view.centre!.groundLevel !== undefined && r.address.body === place.where.body)).toBe(true);
  expect(patches.count).toBe(count);
  expect(colours().size).toBeGreaterThan(asGround);
  const place0 = () => Array.from(patches.floats.slice(0, patches.count * 8));
  const level = place0();
  await at.settle('ground.height,ground.broken height', true);
  expect(place0()).not.toEqual(level);
}, 900000);

it('takes a field of every other shape to its node and samples it without a fault', async () => {
  const sampled = async (ids: string, bodies: boolean) => {
    const n = asked.length;
    await at.settle(ids, bodies);
    for (const id of ids.split(',')) expect(asked.slice(n).map(r => r.field), id).toContain(id);
  };
  await sampled('universe.density,galaxy.stars,nebula.photons,universe.growth', false);
  await sampled('system.beltMass,system.flux,system.age', true);
  expect(at.failures).toEqual([]);
}, 900000);

it('draws first-light microwave power opened through the light face', async () => {
  const before = asked.length, id = 'universe.firstLightMicrowave';
  await at.settle(id);
  expect(asked.slice(before).some(request => request.field === id)).toBe(true);
  expect(at.letters()).toBeGreaterThan(bare);
  expect(at.failures).toEqual([]);
}, 900000);
