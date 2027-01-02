import { PC_PER_KM } from '../../core/physics/frames/coordinates';
import { broken, failed, succeeded, type Result } from '../../core/result';
import { cameraPlace, defaultCamera } from '../../engine/render/camera/flight/state';
import type { BareRequest } from '../../engine/render/frame/choice';
import { makeForecast } from '../../engine/render/frame/foresight';
import { galaxyJobs } from '../../engine/render/web/galaxy-work';
import { DEBUG } from '../../engine/run/config/debug-overlay';
import { Jobs, type JobSource } from '../../engine/run/jobs/queue';
import { Shelf, type Note, type Room } from '../../engine/run/memory/shelf';
import { KEPT_MS, Memory, memoryBytes } from '../../engine/run/memory/usage';
import { groundOf } from '../../engine/simulate/surface/frame';
import { webTileJobs } from '../../engine/simulate/web/work';
import { systemFrames } from '../../engine/simulate/worlds/scene';
import { pageMaker } from '../../kinds/land/planet/land/page/maker';
import { groundJobs, loadClimateJobs } from '../../kinds/land/planet/land/page/work';
import { planetPlan } from '../../kinds/land/planet/requests';
import { letGlobesGo } from '../../makers/land/planet-sites/living/ground/relief';
import { makeSystem } from '../../universe/systems/make';
import { FlatBodies } from '../bodies';
import { OpenGalaxies } from '../galaxy/galaxies';
import { galaxyPicture } from '../galaxy/picture-time';
import { BareSelection } from '../selection';
import { placed, systemFrame } from '../star-systems/scene';
import { SIDE } from '../things/ground';
import { EndlessWeb, workedTiles } from '../web/stream';
import { openAddress } from '../workers/address';
import { OpenUniverse } from '../world';
import { StandingDesigns } from '../worlds/design/standing';
import { ClockedCrew, turn } from './clocked-crew';

export type Visit = 'cold' | 'warm' | 'reload';
export interface FlownMaker { maker: string; made: number; kept: number; hits: number; wasted: number; latePxS: number }
export interface FlownVisit extends Omit<FlownMaker, 'maker'> { visit: Visit; frames: number; holes: number; swapped: { patches: number; share: number }; lateAtRest: number; makers: readonly FlownMaker[] }
export type FlownFault = { kind: 'opening'; why: string } | { kind: 'making'; faults: readonly string[] };

// source: some 70 tiles instead of 2,000, so that a flight is counted within a minute
const NEAR_REACH = [.5, .5, .5, .5, .5, .5, 1];
interface FlownPage { fly(visit: Visit): Promise<FlownVisit>; faults(): string[]; close(): void }
const HANDS = 6, FRAME_MS = 50, TITLE_FRAMES = 60, FLIGHT_FRAMES = 400, REST_FRAMES = 60;
const FROM_M = 12e6 * 1000 / PC_PER_KM, LANDING_M = 12_000;
// source: the Sun's place in the home galaxy, 8 kpc from its middle
const STAR_AT = [1.6, .4, .01] as const;

export function memoryRoom(): Room {
  const all = new Map<string, { note: Note; made: object }>();
  return {
    get: name => Promise.resolve(all.has(name) ? structuredClone(all.get(name)!.made) : undefined),
    put: (note, made) => { all.set(note.name, { note, made }); return Promise.resolve(); },
    touch: (name, used) => { const had = all.get(name); if (had) had.note = { ...had.note, used }; return Promise.resolve(); },
    drop: names => { for (const name of names) all.delete(name); return Promise.resolve(); },
    notes: () => Promise.resolve([...all.values()].map(({ note }) => note)),
  };
}

const makersOf = (jobs: Jobs) => {
  const all = new Map<string, FlownMaker>();
  for (const { maker, made, kept, hits, guesses, used, latePxS } of jobs.measures.report().makers) {
    const sum = all.get(maker) ?? { maker, made: 0, kept: 0, hits: 0, wasted: 0, latePxS: 0 };
    all.set(maker, { maker, made: sum.made + made, kept: sum.kept + kept, hits: sum.hits + hits, wasted: sum.wasted + guesses - used, latePxS: sum.latePxS + latePxS });
  }
  return all;
};

function rockySystem(seed: number) {
  for (let n = 0; n < 64; n++) {
    const system = makeSystem({ seed: seed * 17 + 3 + n, mass: 1, age: 4.6, metals: 0 });
    const rock = system.bodies.find(b => b.kind === 'planet' && b.make === 'rock');
    if (rock) return { system, rock };
  }
  return broken('Find a rocky planet round one of 64 stars like the Sun');
}

async function openPage(seed: number, sources: readonly JobSource[], makers: Map<string, object>, room: Room): Promise<Result<FlownPage, FlownFault>> {
  const found = await openAddress({ at: null, seed });
  if (!found.ok) return failed({ kind: 'opening', why: found.error.message } as const);
  letGlobesGo();
  const { opened, sky, root, near, now, emissionEtaMpc } = found.value, galaxy = opened.frames.scene;
  const crew = new ClockedCrew(HANDS, sources, makers), clock = () => crew.nowMs;
  const shelf = new Shelf(room), memory = new Memory(memoryBytes(false), KEPT_MS, clock);
  const jobs = new Jobs(crew, undefined, shelf, memory, clock);
  const galaxies = new OpenGalaxies(sky, root, jobs, undefined, clock, now);
  const web = new EndlessWeb(workedTiles(jobs, seed), undefined, { population: epoch => sky.standPopulation(epoch), reach: NEAR_REACH }, seed, () => { jobs.turned(); });
  const ground = new FlatBodies(() => {}, () => pageMaker(SIDE, jobs), () => jobs);
  const universe = new OpenUniverse(web, galaxies);
  universe.designs = new StandingDesigns(wish => galaxies.placeOfWish(wish));
  const selection = new BareSelection(ground, undefined, undefined, universe);
  web.prime(near.key, near, now);
  galaxies.useEpoch(now);
  galaxies.hold(galaxy, opened.params, 0, near.key, emissionEtaMpc);

  const { system, rock } = rockySystem(seed), frame = systemFrame(system, galaxy, [...STAR_AT]);
  const scene = placed(system, frame, 0n, null, undefined, rock.id), { known } = systemFrames(scene);
  const own = known.find(f => f.id === groundOf(scene, rock.id)) ?? broken('Supply the ground frame of the planet');
  const { radiusM } = scene.spheres.find(s => s.id === rock.id)!;
  const frames = { scene: own, known: [galaxy, ...known] }, forecast = makeForecast(), camera = defaultCamera(640, 360);
  camera.mode = 'fly';
  camera.flyQuat = [0, 0, 0, 1];
  let tick = 0, holes = 0, before = makersOf(jobs), swappedBefore = { patches: 0, share: 0 }, workMs: number | undefined;

  async function look(upM: number) {
    const nowS = ++tick * FRAME_MS / 1000;
    await crew.until(nowS * 1000);
    jobs.stamp(nowS * 1000);
    const viewChanged = camera.flyPos?.[2] !== radiusM + upM;
    camera.flyPos = [0, 0, radiusM + upM];
    const request: BareRequest = { address: opened.address, time: 0n, nowS, viewChanged, camera, frames, debug: DEBUG, ...tick === 1 && { bodies: scene } };
    const ahead = forecast.next(camera, frames, nowS, viewChanged, workMs);
    if (ahead.length) request.ahead = ahead;
    const picture = galaxyPicture(galaxies, request, scene);
    web.look(cameraPlace(camera, frames), { ahead: ahead.map(then => cameraPlace(then.camera, then.frames)), epoch: now, nowS, seen: { camera, frames } });
    const selected = selection.select(picture.request);
    selected.finish();
    holes += ground.unmade;
    while (galaxies.make(4));
    workMs = jobs.shown();
    await turn();
    return selected.reading.late.length;
  }

  return succeeded({
    async fly(visit: Visit): Promise<FlownVisit> {
      holes = 0;
      let lateAtRest = 0, frames = 0;
      if (visit !== 'warm') for (; frames < TITLE_FRAMES; frames++) await look(FROM_M);
      for (let i = 0; i <= FLIGHT_FRAMES; i++, frames++) await look(FROM_M * (LANDING_M / FROM_M) ** (i / FLIGHT_FRAMES));
      for (let i = 0; i < REST_FRAMES; i++, frames++) lateAtRest = await look(LANDING_M);
      await shelf.settled();
      const now = ground.swapped, swapped = { patches: now.patches - swappedBefore.patches, share: now.share - swappedBefore.share };
      swappedBefore = now;
      const after = makersOf(jobs), total = { made: 0, kept: 0, hits: 0, wasted: 0, latePxS: 0 }, own: FlownMaker[] = [];
      for (const [maker, row] of after) {
        const had = before.get(maker), one = { ...row };
        for (const name of ['made', 'kept', 'hits', 'wasted', 'latePxS'] as const) total[name] += one[name] -= had?.[name] ?? 0;
        own.push(one);
      }
      before = after;
      return { visit, frames, holes, swapped, lateAtRest, ...total, makers: own.sort((a, b) => b.latePxS - a.latePxS) };
    },
    faults: () => [...ground.faults, ...galaxies.faults, ...web.faults],
    close() { web.destroy(); jobs.stop(); },
  });
}

export async function flyVisits(seed: number, visits: readonly Visit[] = ['cold', 'warm', 'reload']): Promise<Result<FlownVisit[], FlownFault>> {
  const sources: JobSource[] = [galaxyJobs, webTileJobs, { id: planetPlan.id, jobs: { ...groundJobs, ...await loadClimateJobs() } }];
  const makers = new Map<string, object>(), room = memoryRoom(), out: FlownVisit[] = [];
  let page: Awaited<ReturnType<typeof openPage>> | undefined;
  try {
    for (const visit of visits) {
      if (visit !== 'warm' || !page) {
        if (page?.ok) page.value.close();
        page = await openPage(seed, sources, makers, room);
      }
      if (!page.ok) return page;
      out.push(await page.value.fly(visit));
      const faults = page.value.faults();
      if (faults.length) return failed({ kind: 'making', faults });
    }
    return succeeded(out);
  } finally { if (page?.ok) page.value.close(); }
}
