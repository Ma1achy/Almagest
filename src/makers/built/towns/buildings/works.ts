import { byName } from '../../../../core/random/chain';
import { failed, succeeded } from '../../../../core/result';
import type { LaidScene } from '../../../shared/laid/scene';
import type { Answer, Face, PlaceAsked, Spot, Take, UniverseAsked } from '../../../../universe/address/faces';
import { seconds } from '../../../../universe/time/clock';
import { BUILDING } from '../architecture/buildings/practice';
import { Hands } from '../architecture/buildings/solid';
import { Scene } from '../ground/kit';
import { worksLaid } from '../scenes/laid';
import { moor } from './boat/mooring';
import { localPoint } from './footprint';
import type { BuildingSite, PlotFrame, WorkMesh } from './gives';
import { quayside } from './quayside';
import { surveyAt } from './survey';
import { well } from './well';

async function workAt(take: Take, seed: number, asked: PlaceAsked): Promise<Answer<WorkMesh>> {
  const survey = await surveyAt(take, asked, '/work/');
  if (!survey.ok) return survey;
  const { record, abandoned, centreDir, town, world, builtAt, directionAt } = survey.value;
  const occupied = abandoned === undefined || asked.moment < abandoned;
  const work = town.works.find(candidate => candidate.id === asked.address);
  if (!work) return failed({ kind: 'nothing-there', address: asked.address, what: 'a work in this town survey' });
  const built = builtAt(work.builtYear);
  if (built > asked.moment) return failed({ kind: 'nothing-there', address: work.id, what: 'the works before construction' });
  const site: BuildingSite = { centreDir: [...centreDir], radiusM: record.causes.radiusM, land: record.causes.land };
  const spot = (at: readonly [number, number], cellM: number): Spot => ({
    direction: [...directionAt(centreDir, ...at, site.radiusM)], cellM,
  });
  const individual = byName(seed, 'individual', work.id);
  const boats: ReturnType<typeof moor>[] = [];
  let placement: PlotFrame;
  let put: (hands: Hands) => void;
  if (work.kind === 'well-house') {
    const face = await take('ground');
    if (!face.ok) return face;
    const ground = await face.value.of(world);
    if (!ground.ok) return ground;
    const sample = ground.value.at(spot(work.at, record.baseRecord.body.stepRiseM));
    if (!sample.ok) return sample;
    placement = { originM: [...work.at, sample.value.reliefM], along: [1, 0] };
    put = hands => well(hands, work.wellDepthM, occupied);
  } else if (work.kind === 'quay') {
    const [end, start] = work.frontM, lengthM = work.lengthM;
    placement = { originM: [...start, work.elevationM], along: [(end[0] - start[0]) / lengthM, (end[1] - start[1]) / lengthM] };
    if (!(work.bedM < work.elevationM && Number.isFinite(work.lowWaterM))) {
      return failed({ kind: 'outside-law', law: 'quay', says: 'Survey low water and a bed below the quay.' });
    }
    if (occupied) {
      const waterFace = await take('waters');
      if (!waterFace.ok) return waterFace;
      const waters = await waterFace.value.of(world);
      if (!waters.ok) return waters;
      const climateFace = await take('climate');
      if (!climateFace.ok) return climateFace;
      const climate = await climateFace.value.of(world);
      if (!climate.ok) return climate;
      for (const [index, berth] of work.berths.entries()) {
        const here = spot(berth.atM, berth.maxHullM);
        const water = waters.value.at(here);
        if (!water.ok) return water;
        const air = climate.value.at(here);
        if (!air.ok) return air;
        const { windEastMS, windNorthMS, windSpeedMS } = air.value;
        boats.push(moor({ seed: byName(individual, 'individual', String(index)), address: work.id,
          design: berth.design, maxHullM: berth.maxHullM, atM: localPoint(placement, berth.atM), deckM: work.elevationM,
          water: water.value, gravityMS2: record.causes.gravityMs2, timeS: seconds(asked.moment - built),
          wind: { to: Math.atan2(windNorthMS, windEastMS) - berth.turnRad, v: windSpeedMS } }));
      }
    }
    put = hands => quayside(hands, work, placement, occupied);
  } else return failed({ kind: 'part-not-in-yet', what: 'the mesh for ' + work.kind });
  return succeeded({
    work, placement, site, built: String(built), occupied,
    berths: boats.map(boat => {
      if (!boat.ok) return boat;
      const { design, atM, draughtM, clearanceM } = boat.value;
      return succeeded({ design, atM, draughtM, clearanceM });
    }),
    at({ cellM }): Answer<LaidScene> {
      if (!(cellM > 0 && Number.isFinite(cellM))) return failed({ kind: 'outside-law', law: 'town work detail',
        says: 'Give a positive cell size in metres.' });
      const scene = new Scene(), hands = new Hands(scene, individual, () => cellM, BUILDING);
      put(hands);
      for (const boat of boats) if (boat.ok) boat.value.put(hands);
      hands.put();
      return succeeded(worksLaid(scene));
    },
  });
}

export async function openWorks(take: Take, { seed }: UniverseAsked): Promise<Face<WorkMesh>> {
  return { of: asked => workAt(take, seed, asked) };
}
