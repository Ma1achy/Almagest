import { failed, succeeded } from '../../../../core/result';
import type { Answer, PlaceAsked, Take } from '../../../../universe/address/faces';
import { passagesOf } from './passages';

type Visit = Pick<PlaceAsked, 'moment'> & { readonly address: string | null };
interface BuildingAsk extends Visit {
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly take: Take;
}

export async function buildingAsked(ask: BuildingAsk): Promise<Answer<unknown>> {
  const address = ask.args[0] ?? ask.address;
  if (!address) return failed({ kind: 'outside-law', law: 'building', says: 'Give a building address from a town plan.' });
  if (address.includes('/work/')) {
    const works = await ask.take('town-works');
    if (!works.ok) return works;
    const work = await works.value.of({ address, moment: ask.moment });
    if (!work.ok) return work;
    const { at, ...info } = work.value;
    if (ask.flags.cell === undefined) return succeeded(info);
    const cellM = Number(ask.flags.cell);
    const mesh = at({ direction: info.site.centreDir, cellM });
    return mesh.ok ? succeeded({ ...info, cellM, triangles: mesh.value.meshes.reduce((n, part) => n + part.triangles, 0) }) : mesh;
  }
  const face = await ask.take('buildings');
  if (!face.ok) return face;
  const answer = await face.value.of({ address, moment: ask.moment });
  if (!answer.ok) return answer;
  const { at, ...record } = answer.value;
  let data: typeof record & { passagesM?: ReturnType<typeof passagesOf>; contactDoors?: typeof record.doors } =
    ask.flags.passages === undefined ? record : { ...record, passagesM: passagesOf(record) };
  if (ask.flags.contact !== undefined) {
    const given = await ask.take('building-contact');
    if (!given.ok) return given;
    const contact = await given.value.of({ address, moment: ask.moment });
    if (!contact.ok) return contact;
    data = { ...data, contactDoors: contact.value.doors };
  }
  const cellM = ask.flags.cell;
  if (cellM === undefined) return succeeded(data);
  const made = at({ direction: [0, 0, 1], cellM: Number(cellM) });
  return made.ok ? succeeded({ ...data, cellM: Number(cellM), triangles: made.value.meshes.reduce((sum, mesh) => sum + mesh.triangles, 0) }) : made;
}

export async function buildingsDoctor(ask: Visit, take?: Take) {
  const of = 'buildings';
  const next = 'building ADDRESS';
  if (!take || !ask.address?.includes('/bldg/')) return { of, state: 'late' as const, says: 'Choose a building address.', next };
  const face = await take('buildings');
  if (!face.ok) return { of, state: 'late' as const, says: face.error.kind, next };
  const answer = await face.value.of({ address: ask.address, moment: ask.moment });
  return answer.ok
    ? { of, state: 'healthy' as const, says: 'Dated building is ready.', next }
    : { of, state: 'late' as const, says: answer.error.kind, next };
}

export async function buildingPlotsAsked(ask: BuildingAsk): Promise<Answer<unknown>> {
  const address = ask.flags.address ?? ask.address;
  if (!address) return failed({ kind: 'outside-law', law: 'building plots', says: 'Give a world address with --address.' });
  const face = await ask.take('networks');
  if (!face.ok) return face;
  const networks = await face.value.of({ address, moment: ask.moment });
  if (!networks.ok) return networks;
  const world = networks.value.infrastructure?.('ground');
  if (!world) return failed({ kind: 'part-not-in-yet', what: 'dated town plots' });
  if (!world.ok) return world;
  const [site] = ask.args;
  const towns = world.value.regions.flatMap(region => region.towns)
    .filter(town => site === undefined || site === town.town.address);
  return succeeded(towns.flatMap(({ town, houses }) => {
    const streetByPlot = new Map(houses.map(house => [house.plotId, house.streetId]));
    return town.plots.map(plot => ({ address: plot.building.id, use: plot.use, storeys: plot.storeys,
      elevationM: plot.building.baseElevationM, street: streetByPlot.get(plot.id) }));
  }));
}
