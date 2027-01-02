import { texelM } from '../../core/math/geometry/cube';
import { failed, succeeded, unhandled } from '../../core/result';
import type { Answer, FaceFault, PlaceAsked, Take } from '../../universe/address/faces';
import { placeKey, placeParts, WHOLE_UNIVERSE, type PlaceParts } from '../../universe/address/place-key';
import { galaxyAddrKey } from '../../names/change/address';
import type { ChangeRecord } from '../../names/change/record';
import { HOME } from '../../universe/address/home';
import { writtenSight, type Sight } from '../../universe/time/sight';
import { groundTileDirection } from './changes';
import { designsFromRecords, type SavedDesign } from './designs';
import { groundTileStats, type GroundTileStats } from './ground-edit';
import { routesFromRecords, type SavedRoute } from './routes';
import { parseSavingField, savingGroupKey, SIGHT_FIELD } from './schema';
import { describeSight, sightFromRecords } from './sight';

export const SCOPE_COLOUR = { galaxy: '#ffd166', star: '#ffb703', body: '#ff8c42', ground: '#00f5d4', thing: '#72efdd' } as const;

export function canonicalSavingAddress(address: string | null | undefined): string {
  return !address || address === WHOLE_UNIVERSE ? placeKey({ galaxy: galaxyAddrKey(HOME) }) : address;
}

function availability(fault: FaceFault): string {
  switch (fault.kind) {
    case 'not-in-yet': return 'not in yet';
    case 'off': return 'off';
    case 'circle': return `cycle: ${fault.path.join(' -> ')}`;
    case 'not-loaded': return fault.why;
    default: return unhandled(fault);
  }
}

interface PlaceChangesSnapshot {
  readonly address: string;
  readonly parsed: PlaceParts;
  readonly version: number;
  readonly active: readonly ChangeRecord[];
  readonly sight: Sight;
  readonly routes: readonly SavedRoute[];
  readonly designs: readonly SavedDesign[];
  readonly groundTiles: readonly ({ readonly ground: NonNullable<PlaceParts['ground']>; readonly since: string } & GroundTileStats)[];
}

async function readPlaceChanges(take: Take, asked: PlaceAsked): Promise<Answer<PlaceChangesSnapshot>> {
  const address = canonicalSavingAddress(asked.address);
  const parsed = placeParts(address);
  if (!parsed.ok) return failed({ kind: 'nothing-there' as const, address, what: 'place address' });
  const face = await take('changes');
  if (!face.ok) return face;
  const answer = await face.value.of({ address, moment: asked.moment });
  if (!answer.ok) return answer;
  const allRecords = answer.value.records;
  const active = allRecords.filter(record => BigInt(record.since) <= asked.moment);
  const sight = sightFromRecords(allRecords, asked.moment);
  if (!sight.ok) return sight;
  const routes = routesFromRecords(allRecords, asked.moment);
  if (!routes.ok) return routes;
  const designs = designsFromRecords(allRecords, asked.moment);
  if (!designs.ok) return designs;
  const groundTiles: ({ readonly ground: NonNullable<typeof parsed.value.ground>; readonly since: string } & GroundTileStats)[] = [];
  if (parsed.value.ground) {
    const g = parsed.value.ground;
    const tile = answer.value.tile(g.face, g.level, g.i, g.j);
    if (tile && (tile.since === undefined || BigInt(tile.since) <= asked.moment)) {
      groundTiles.push({ ground: g, since: tile.since ?? '0', ...groundTileStats(tile) });
    }
  }
  return succeeded({
    address,
    parsed: parsed.value,
    version: answer.value.version,
    active,
    sight: sight.value,
    routes: routes.value,
    designs: designs.value,
    groundTiles,
  });
}

export async function changesOverlay(take: Take, asked: PlaceAsked): Promise<Answer<object>> {
  const read = await readPlaceChanges(take, asked);
  if (!read.ok) return read;
  const { address, parsed, version, active, sight, routes, designs, groundTiles } = read.value;
  const scope = parsed.thing ? 'thing' : parsed.ground ? 'ground' : parsed.body ? 'body' : parsed.star ? 'star' : 'galaxy';
  const logical = new Set<string>();
  for (const record of active) {
    const group = savingGroupKey(address, record.field);
    if (!group) logical.add(`${record.op}:${record.field}`);
  }
  const logicalTotal = logical.size + (sight.mode !== 'everywhere' ? 1 : 0) + routes.length + designs.length + groundTiles.length;

  return succeeded({
    viewId: 'saving/marks',
    address,
    moment: String(asked.moment),
    version,
    scope,
    colour: SCOPE_COLOUR[scope],
    counts: {
      total: logicalTotal,
      records: active.length,
      routes: routes.length,
      designs: designs.length,
      groundTiles: groundTiles.length,
      hasCustomSight: sight.mode !== 'everywhere',
    },
    sight: { mode: sight.mode, encoded: writtenSight(sight), words: describeSight(sight) },
    routes: routes.map(route => ({ id: route.id, name: route.name, mode: route.mode, to: route.to, depart: String(route.departMoment), pushMps2: route.pushMps2, durationS: route.durationS })),
    designs: designs.map(design => ({ id: design.id, name: design.name, base: design.recipe.base, blended: design.recipe.blended, loans: design.recipe.lent.length })),
    groundTiles: groundTiles.map(({ since: _since, ...rest }) => { void _since; return rest; }),
  });
}

export async function changesWhy(take: Take, asked: PlaceAsked): Promise<Answer<object>> {
  const read = await readPlaceChanges(take, asked);
  if (!read.ok) return read;
  const { address, parsed, active, sight, routes, designs, groundTiles } = read.value;

  const [groundFace, agesFace, journeysFace] = await Promise.all([take('ground'), take('ages'), take('journeys')]);
  const groundState = groundFace.ok ? 'ready' : availability(groundFace.error);
  const agesState = agesFace.ok ? 'ready' : availability(agesFace.error);
  const journeysState = journeysFace.ok ? 'ready' : availability(journeysFace.error);

  const reasons: { readonly kind: string; readonly since: string; readonly says: string; readonly heightM?: number }[] = [];
  if (sight.mode !== 'everywhere') {
    const earliest = active.find(record => record.field === SIGHT_FIELD)?.since ?? '0';
    reasons.push({ kind: 'sight', since: earliest, says: `Time seen as ${describeSight(sight)} (ages face: ${agesState})` });
  }
  for (const route of routes) {
    const earliest = active.find(record => record.field.startsWith(`@saving.route.${route.id}.`))?.since ?? '0';
    reasons.push({ kind: 'route', since: earliest, says: `Saved ${route.mode} route ${route.name ?? route.id} to ${route.to} departing ${String(route.departMoment)} ticks (journeys face: ${journeysState})` });
  }
  for (const design of designs) {
    const earliest = active.find(record => record.field.startsWith(`@saving.design.${design.id}.`))?.since ?? '0';
    reasons.push({ kind: 'design', since: earliest, says: `Saved variant ${design.name} from ${design.recipe.base} (${design.recipe.lent.length} loans)` });
  }
  for (const record of active) {
    if (parseSavingField(record.field)) continue;
    reasons.push({
      kind: record.field.startsWith('@') ? 'registered' : 'record',
      since: record.since,
      says: `${record.op} ${record.field || 'item'}${record.value !== undefined ? ` = ${String(record.value)}` : ''}`,
    });
  }
  for (const tile of groundTiles) {
    const g = tile.ground;
    let measuredNote = `ground face: ${groundState}`;
    let heightM: number | undefined;
    if (groundFace.ok && parsed.body) {
      const bodyAddr = placeKey({ galaxy: parsed.galaxy, star: parsed.star, body: parsed.body });
      const opened = await groundFace.value.of({ address: bodyAddr, moment: asked.moment });
      if (opened.ok) {
        const spot = opened.value.at({ direction: groundTileDirection(g), cellM: texelM(opened.value.radiusM, g.level) });
        if (spot.ok) {
          heightM = spot.value.reliefM;
          measuredNote = `surface height ${spot.value.reliefM.toFixed(2)} m`;
        } else {
          measuredNote = `ground sample: ${spot.error.kind === 'part-not-in-yet' ? 'not in yet' : spot.error.kind}`;
        }
      } else {
        measuredNote = `ground face: ${opened.error.kind === 'not-in-yet' || opened.error.kind === 'part-not-in-yet' ? 'not in yet' : opened.error.kind}`;
      }
    }
    reasons.push({
      kind: 'ground',
      since: tile.since,
      says: `Ground tile (${g.face}/${g.level}/${g.i}/${g.j}): ${tile.editedPoints} points changed, ${tile.minDeltaM} to ${tile.maxDeltaM} m (${measuredNote})`,
      ...(heightM !== undefined ? { heightM } : {}),
    });
  }

  return succeeded({
    address,
    moment: String(asked.moment),
    faces: { ground: groundState, ages: agesState, journeys: journeysState },
    count: reasons.length,
    reasons,
  });
}
