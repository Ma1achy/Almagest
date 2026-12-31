import { expect, it, vi } from 'vitest';
import { openWeb } from '../../engine/render/web/open';
import { cameraIn } from '../../../../src/engine/render/camera/flight/view-axes';
import { facingRows } from '../../../../src/engine/render/camera/flight/orientation';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { FlatScene } from '../../../../src/engine/render/debug-picture/scene';
import type { BareRequest } from '../../../../src/engine/render/frame/choice';
import { GLYPHS } from '../../../../src/engine/render/glyphs/dots';
import { visibleBands } from '../../../../src/engine/render/matter/surface/answers';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import { Jobs } from '../../../../src/engine/run/jobs/queue';
import { slices } from '../../../../src/engine/run/memory/slices';
import { childFrame } from '../../../../src/core/physics/frames/coordinates';
import { succeeded } from '../../../../src/core/result';
import { groundJobs } from '../../../../src/kinds/land/planet/land/page/work';
import { pageMaker } from '../../../../src/kinds/land/planet/land/page/maker';
import { planetPlan } from '../../../../src/kinds/land/planet/requests';
import { thingJobs } from '../../../../src/kinds/shared/registry/thing-jobs';
import { WORLD_KINDS } from '../../../../src/kinds/shared/registry/world';
import { PRESETS } from '../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { UniverseChanges } from '../../../../src/names/change/updates';
import { FlatBodies } from '../../../../src/session/bodies';
import { BareTravel } from '../../../../src/session/flight/travel';
import type { BareSession } from '../../../../src/session/index';
import { BareSelection } from '../../../../src/session/selection';
import { FlatThings } from '../../../../src/session/things/index';
import { designNamed } from '../../../../src/session/worlds/design';
import { UniverseClock } from '../../../../src/universe/time/clock';
import { flightFrames } from '../../../../src/universe/time/scene-frames';

const HOME = '10/273/448/247/0';

function standingIn(name: string) {
  const design = designNamed(name)!, { look, frame } = design.scene, camera = defaultCamera(320, 200), scene = { ...flightFrames(1).scene, id: HOME };
  let find: (axes: unknown) => void = () => {};
  const session = { camera, clock: new UniverseClock(), changes: new UniverseChanges({ seed: 1 }), params: PRESETS.spiral, address: HOME,
    flightFrames: () => session.travel?.flightFrames() ?? { scene, known: [scene] }, gpu: { bodies: null as unknown }, flat: { heldStars: () => [] }, markDirty() {}, notice: vi.fn(),
    travel: undefined as BareTravel | undefined,
    axesNear: () => new Promise(done => { find = done; }),
    useAxes: ({ frame: galaxy }: { frame: typeof scene }) => {
      Object.assign(camera, cameraIn(camera, session.flightFrames(), galaxy));
      session.address = galaxy.id;
      session.travel!.inScene({ scene: galaxy, known: [galaxy] });
    } };
  const trip = session.travel = new BareTravel(session as unknown as BareSession, 1);
  trip.openDesign(design);
  trip.put({ at: look!.eye, rows: facingRows(look!.fwd, look!.up).flat() }, frame);
  const run = slices([...thingJobs(WORLD_KINDS), { id: planetPlan.id, jobs: groundJobs }]);
  const asked: string[] = [];
  let id = 0, running = 0;
  const jobs = new Jobs({ size: 4, stop() {}, async run(source, job, data) {
    asked.push(source + '|' + job + '|' + JSON.stringify(data));
    running++;
    await new Promise(done => setImmediate(done));
    const answer = await run({ id: ++id, source, job, data } as never);
    running--;
    if (!answer || !('made' in answer.reply)) throw Error(answer && 'error' in answer.reply ? answer.reply.error : 'no answer');
    return answer.reply.made as object;
  } });
  const things = new FlatThings(jobs, () => {}), thingsOut = new FlatScene(GLYPHS), late = new Set<string>();
  const selection = new BareSelection(new FlatBodies(() => {}, () => pageMaker(undefined, jobs), () => jobs), undefined, undefined, openWeb());
  let sent: unknown;
  const places = new Set<string>();
  const turn = () => {
    const bodies = session.gpu.bodies === sent ? undefined : structuredClone(session.gpu.bodies);
    sent = session.gpu.bodies;
    const request = { address: session.address, seed: 1, time: session.clock.now, viewChanged: true, picture: true, pictureBands: visibleBands, debug: { ...DEBUG },
      camera: structuredClone(camera), frames: session.flightFrames(), ...bodies ? { bodies } : {} } as unknown as BareRequest;
    const { reading } = selection.answer(request).result, eye = { address: request.address, frames: request.frames } as never;
    const level = things.level(selection.scene, request.camera, request, true);
    late.clear(); places.clear();
    for (const { level, address } of reading.choices) if (level === 'ground' || level === 'systems') places.add(address);
    for (const cell of level.here(eye, eye)) {
      places.add(cell.address);
      for (const what of level.flat(cell, eye, thingsOut, 0, 0) ?? []) late.add(what);
    }
    for (const what of reading.late) if (what.startsWith('ground')) late.add(what);
  };
  const settle = async () => {
    for (let quiet = 0; quiet < 3;) {
      turn();
      quiet = late.size || running || jobs.active ? 0 : quiet + 1;
      for (let i = 0; i < 20 && running; i++) await new Promise(done => setImmediate(done));
      await new Promise(done => setImmediate(done));
    }
    return [...places].sort();
  };
  return { asked, settle, jobs, seat: async (n: number) => {
    const galaxy = childFrame(scene.parent!, { id: `10/${n}/354/264/0`, kind: 'galaxy', unitPc: 1800, cell: [30 * n, 1, 2], rotation: [Math.cos(n), 0, Math.sin(n), 0, 1, 0, -Math.sin(n), 0, Math.cos(n)], radius: 40 });
    find(succeeded({ frame: galaxy, params: session.params }));
    await vi.waitFor(() => expect(trip.stars.frame!.parent!.parent!.id).toBe(galaxy.id));
  } };
}

it.each(['made-moon'])('keeps every address and asks for nothing of %s twice when its galaxy is found', async name => {
  const { asked, settle, seat, jobs } = standingIn(name);
  const places = await settle(), before = asked.length;
  await seat(3);
  const after = await settle();
  expect(before).toBeGreaterThan(0);
  expect(after).toEqual(places);
  expect(asked.slice(before)).toEqual([]);
  expect(new Set(asked).size).toBe(asked.length);
  expect(jobs.faults).toEqual([]);
  jobs.stop();
}, 120_000);
