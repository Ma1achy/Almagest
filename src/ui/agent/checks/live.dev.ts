import { attempt } from '../../../core/result';
import type { HostState } from '../../../engine/render/frame/hosts';
import type { Refusal } from '../../../engine/run/jobs/refusals';
import type { Scanned } from '../../../engine/render/picture/scan/index.gpu';
import { heldBack, hitsBehind, lackingSays, layingSays } from '../../../session/inquiry/follow/judge.dev';
import { homeSays } from '../../../session/inquiry/survey/homes';
import type { Survey } from '../../../session/inquiry/survey/index';
import type { DoctorLine } from '../../../session/plug/cards';

export interface LiveFacts {
  readonly survey: Survey | null;
  readonly without: readonly string[];
  readonly refusals: readonly Refusal[];
  readonly hosts: Readonly<Record<string, HostState>>;
  readonly soils: readonly string[];
  readonly lit: boolean;
  readonly scan?: Scanned;
  readonly counts: Readonly<Record<string, number>>;
  readonly layers?: readonly string[];
  readonly view: string;
  readonly nowMs: number;
}

// source: OURS, what is not there by its nature or by a setting is no fault
const MEANT = new Set(['nothing-there', 'off']);
const NOT_YET = new Set(['not-in-yet', 'part-not-in-yet']);
// source: ESTIMATE, a tenth of the height of a page shows as a step at its border; a twentieth of its shore as another coast
const MOST_MOVED = 0.1, MOST_SHORE = 0.05, SEEN_M = 0.05;
// source: OURS, the choice of levels allows one pixel
const MOST_PX = 1;

// source: ESTIMATE, where more than half of the ground in the choice lies under water some of it is in the picture, whichever way the eye looks; water whose light is mostly laid between rays shows its bed
const MOST_DRY = 0.5, MOST_UNMET = 0.5;

// source: OURS, triangles alone coarsen the forms of things to 16 px at most (gather.ts), beyond that it is for want of bytes and forms lose their shape
const MOST_COARSE_PX = 16, MB = 1 << 20;

const number = (value: number) => String(Number(value.toPrecision(3)));
const line = (of: string, state: DoctorLine['state'], says: string, more: Partial<DoctorLine> = {}): DoctorLine => ({ of, state, says, ...more });

function refused({ survey, refusals }: LiveFacts): DoctorLine[] {
  const groups = new Map<string, { row: Refusal; count: number; times: number }>();
  for (const row of [...survey?.refusals ?? [], ...refusals]) if (!MEANT.has(row.kind)) {
    const key = `${row.maker} ${row.why}`, had = groups.get(key);
    groups.set(key, { row, count: (had?.count ?? 0) + 1, times: (had?.times ?? 0) + row.times });
  }
  const jobs = [...groups.values()].sort((a, b) => b.count - a.count).map(({ row, count, times }) => line('refused work', NOT_YET.has(row.kind) ? 'late' : 'fails',
    `${row.maker}: ${row.why} (${count} pieces, ${times} times)`, { address: row.key.slice(0, 160), value: count, limit: 0, next: 'why-late --all' }));
  const pages = (survey?.ground ?? []).map(({ key, why, tries, againMs }) => line('refused ground', 'fails', `${key}: ${why.split('\n', 1)[0]} (${tries} times, again in ${number(againMs / 1000)} s)`, { address: key, value: tries, limit: 0, next: `why ${key}` }));
  return [...jobs, ...pages, ...survey?.refusalsDropped ? [line('refused work', 'fails', `${survey.refusalsDropped} more refusals than are kept`, { value: survey.refusalsDropped, limit: 0, next: 'why-late --all' })] : []];
}

function unlit({ hosts, soils, lit }: LiveFacts): DoctorLine[] {
  const { surface } = hosts;
  if (!lit || !surface) return [];
  return soils.filter(address => !surface.laid.includes(address)).map(address => {
    const why = surface.refused.find(text => text.includes(address)), coming = surface.coming.includes(address) || Object.values(surface.shaders).includes('coming');
    return line('chosen, not lit', !why && coming ? 'late' : 'fails', `The ground of ${address} is chosen but not laid for the light: ${why ?? (coming ? 'its light, materials or shaders are on their way' : 'nobody says why')}`,
      { address, value: 1, limit: 0, next: `why ${address}` });
  });
}

function undrawn({ hosts, lit, scan, nowMs }: LiveFacts): DoctorLine[] {
  const { solid } = hosts, out: DoctorLine[] = [];
  if (!solid) return out;
  const held = heldBack(solid);
  if (held) out.push(line('things held back', 'fails', held, { value: solid.lacking?.[0]?.of ?? 1, limit: 0, next: 'why X Y' }));
  else for (const { what, says, count, frames } of lackingSays(solid)) if (what !== 'items')
    out.push(line('things held back', what === 'space' || what === 'near space' ? 'fails' : 'late', says, { address: frames[0], value: count, limit: 0, next: 'why X Y' }));
  const programs = new Set(Object.keys(solid.shaders).map(name => name.split(' ')[0]!)), shows = lit ? 'hit' : 'see';
  for (const program of programs) {
    const state = solid.shaders[`${program} ${shows}`], known = (['shade', 'depth'] as const).filter(stage => solid.shaders[`${program} ${stage}`] === 'ready');
    if (state === 'ready' || !known.length) continue;
    const refused = typeof state === 'object';
    out.push(line('drawn in part', refused ? 'fails' : 'late', `${program} ${known.map(stage => stage === 'shade' ? 'casts shade' : 'stands in depth').join(' and ')} but is not drawn: its shader ${refused ? `was refused, ${state.why}` : `is ${state ?? 'not asked for'}`}`,
      { address: program, value: 1, limit: 0, next: 'why X Y' }));
  }
  const behind = lit ? hitsBehind(solid) : undefined;
  if (behind) out.push(line('drawn in part', 'fails', behind + (solid.counts.shade ? '. Their shade is drawn' : ''), { value: solid.counts.placed, limit: 0, next: 'why X Y' }));
  if (lit && scan && solid.counts.drawnInstances && !scan.things.pixels)
    out.push(line('drawn in part', 'fails', `The chooser left ${solid.counts.drawnInstances} things in the picture${solid.counts.shade ? ' and they cast shade' : ''}, but the light met none of them in any pixel. ${layingSays(solid, nowMs)?.says ?? 'No laying is on record'}`, { value: solid.counts.drawnInstances, limit: 0, next: 'why X Y' }));
  const { placed = 0, drawnInstances, forms = 0, formsHere = 0 } = solid.counts;
  if (placed && formsHere < forms) out.push(line('forms of things', 'late', `${forms - formsHere} of ${forms} forms have no level on the chip`, { value: forms - formsHere, limit: 0, next: 'chip-memory' }));
  if (placed && drawnInstances === 0) out.push(line('forms of things', 'late', `${placed} things are placed and none is drawn`, { value: placed, limit: 0, next: 'crowds' }));
  return out;
}

const laying = ({ hosts, lit, nowMs }: LiveFacts): DoctorLine[] => {
  const told = lit ? layingSays(hosts.solid, nowMs) : undefined;
  return told?.times ? [line('things of a laying', told.empty ? 'fails' : 'late', told.says, { value: told.times, limit: 0, next: 'why X Y' })] : [];
};

// source: OURS, a few pixels at the edge of a shade may be this dark
const MOST_BLACK = 1e-4;
const black = ({ scan, counts }: LiveFacts): DoctorLine[] => {
  const all = counts.lightPixels ?? 0, { pixels, at } = scan?.['solids in light shown black'] ?? { pixels: 0 };
  return all && pixels > MOST_BLACK * all ? [line('black', 'fails', `${number(100 * pixels / all)}% of the picture is black where a solid stands in light, the last at ${at?.join(' ')}`,
    { address: at?.join(' '), value: pixels / all, limit: MOST_BLACK, next: `why ${at?.join(' ')}` })] : [];
};

const bright = ({ scan }: LiveFacts): DoctorLine[] => {
  const { pixels, at } = scan?.['light brighter than the star'] ?? { pixels: 0 };
  return pixels ? [line('too bright', 'fails', `${pixels} pixels of solids are brighter than the star that lights them, which no glint can be, the last at ${at?.join(' ')}`,
    { address: at?.join(' '), value: pixels, limit: 0, next: `why ${at?.join(' ')}` })] : [];
};

function scanned({ scan, counts }: LiveFacts): DoctorLine[] {
  const out: DoctorLine[] = [], unsound = counts.lightRaysUnsound ?? 0;
  if (unsound) out.push(line('no number', 'fails', `${unsound} rays gave light that is no number`, { value: unsound, limit: 0, next: 'light-picture status' }));
  if (!scan) return out;
  const solids = scan.solids.pixels;
  for (const [name, limit] of [['light that is no number', 0], ['solids that are no number', 0], ['solids known to depth but not to be seen', 0], ['solids that send no light', 0]] as const) {
    const { pixels, at } = scan[name];
    if (pixels > limit) out.push(line(name.includes('no number') ? 'no number' : 'solids', 'fails', `${name}: ${pixels} pixels${name.startsWith('solids') && solids ? `, ${number(100 * pixels / solids)}% of all with a solid` : ''}, the last at ${at?.join(' ')}`,
      { address: at?.join(' '), value: pixels, limit, next: `why ${at?.join(' ')}` }));
  }
  return out;
}

// source: OURS, picture/screen.gpu.ts lets matter in after 4 s, so what has stood longer than this waits for something that nobody ends
const MOST_OWED_MS = 5000;
const door = ({ counts, lit }: LiveFacts): DoctorLine[] => lit && (counts.lightOwedMs ?? 0) > MOST_OWED_MS
  ? [line('matter at the door', 'fails', `Newer matter, such as waters, air or clouds, has waited ${number(counts.lightOwedMs! / 1000)} s for the picture to take it, and the picture shows what stood before`, { value: counts.lightOwedMs, limit: MOST_OWED_MS, next: 'light-picture status' })] : [];

function seas({ scan, survey, counts, lit }: LiveFacts): DoctorLine[] {
  if (!lit || !scan) return [];
  const { pixels, at } = scan.water, unmet = scan['water that no ray has met'], chosen = counts.waterTriangles ?? 0, laid = counts.lightWaterTriangles ?? 0;
  if (pixels) return unmet.pixels > pixels * MOST_UNMET ? [line('water not lit', 'late', `${number(100 * unmet.pixels / pixels)}% of the ${pixels} pixels of water have no ray that met it, the last at ${unmet.at?.join(' ')}`,
    { address: unmet.at?.join(' ') ?? at?.join(' '), value: unmet.pixels / pixels, limit: MOST_UNMET, next: 'light-picture status' })] : [];
  const sea = [...survey?.wet ?? []].sort((a, b) => b.share - a.share)[0], wide = !!sea && sea.share > MOST_DRY;
  if (!wide && !chosen) return [];
  const lost = chosen ? laid ? 'are laid for the light, and no pixel is marked by them' : 'are in the scene, and none is laid for the light' : '';
  return [line('water not shown', wide ? 'fails' : 'late', `No pixel shows water${sea ? `, but ${number(100 * sea.share)}% of the ground of ${sea.of} lies under it` : ''}: ${chosen ? `${laid || chosen} triangles ${lost}` : `${survey?.chosen.waters ?? 0} tiles of water are chosen and none has a triangle`}`,
    { address: sea?.of, value: sea?.share ?? 0, limit: MOST_DRY, next: 'inspect kinds' })];
}

const coarse = ({ survey }: LiveFacts): DoctorLine[] => (survey?.coarse ?? []).map(({ level, count, address, errorPx }) =>
  line('too coarse', 'late', `${count} of ${level} are wrong by more than a pixel, the worst by ${number(errorPx)} px`, { address, value: errorPx, limit: MOST_PX, next: `why ${address}` }));

function dropped({ survey, counts }: LiveFacts): DoctorLine[] {
  return ([['entries of the lists of the tiles', counts.lightEntriesLost], ['points of light', counts.lightPointsLost], ['rays cut at their last step', counts.lightRaysCut], ['rays whose list of lights was full', counts.lightRaysFull],
    ['cells over the budget of the tree', survey?.over], ['things over the room of the picture', survey?.leftOut]] as const).flatMap(([what, count]) =>
    count ? [line('dropped', 'fails', `${count} ${what} are left out`, { value: count, limit: 0, next: 'lod' })] : []);
}

const home = ({ survey }: LiveFacts): DoctorLine[] => (survey?.homes ?? []).filter(({ from }) => from).slice(-3).map(move =>
  line('home of the eye', 'late', `${homeSays(move, `${number((survey!.nowMs - move.atMs) / 1000)} s ago`)}. What was open round the first is let go`, { address: move.to, value: 1, limit: 0, next: 'timeline' }));

function room({ survey }: LiveFacts): DoctorLine[] {
  const now = survey?.room;
  if (!now) return [];
  const { errorPx, bytes, roomBytes, asked, placed, things, dropped, forms, triangles } = now, wrong = errorPx > MOST_COARSE_PX || dropped > 0;
  const says = `Their forms may be wrong by ${number(errorPx)} px, ${number(bytes / MB)} of ${number(roomBytes / MB)} MB, ${asked === undefined ? '' : `${asked} copies asked, `}${placed} placed of ${things} things, ${forms} forms, ${number(triangles)} triangles, ${dropped} things dropped`;
  return [line('room for things', wrong ? 'fails' : errorPx > MOST_PX ? 'late' : 'healthy', says, { value: errorPx, limit: MOST_PX, next: 'crowds' })];
}

const capped = ({ survey }: LiveFacts): DoctorLine[] => (survey?.caps ?? []).map(({ of, field, unit, limit, side, share }) =>
  line('at a cap', 'fails', `The ${field} of ${of} stands at its ${side} of ${number(limit)} ${unit} over ${number(100 * share)}% of its places`, { address: of, value: share, limit, next: 'face list' }));

const moved = ({ survey }: LiveFacts): DoctorLine[] => (survey?.stages ?? []).flatMap(({ of, from, to, pages, medianM, reliefM, shoreShare, at }) => {
  const share = medianM / Math.max(reliefM, 1e-6), wrong = medianM > SEEN_M && share > MOST_MOVED || shoreShare > MOST_SHORE;
  return wrong ? [line('stages disagree', 'fails', `The ground of ${of} moved by ${number(medianM)} m in the median from ${from} to ${to}, ${number(100 * share)}% of the height of a page, and ${number(100 * shoreShare)}% changed between land and water (${pages} pages)`,
    { address: at, value: share, limit: MOST_MOVED, next: 'pops landing' })] : [];
});

const inside = ({ survey }: LiveFacts): DoctorLine[] => (survey?.inside ?? []).map(({ of, underM }) =>
  line('inside the ground', 'fails', `The eye stands ${number(underM)} m under the ground that is drawn on ${of}`, { address: of, value: underM, limit: 0, next: 'where' }));

const late = ({ survey }: LiveFacts): DoctorLine[] => (survey?.late ?? []).map(({ kind, names, blockedBy, longestMs }) => {
  const blocks = Object.entries(blockedBy).sort(([, a], [, b]) => b - a).map(([why, count]) => `${count} ${why}`).join(', ');
  return line('late', 'late', `${names.length} ${kind}: ${blocks}${longestMs ? `. The longest waits ${number(longestMs / 1000)} s` : ''}`, { address: names[0], value: names.length, limit: 0, next: 'why-late --all' });
});

function off({ without, layers, view }: LiveFacts): DoctorLine[] {
  return [...without.length ? [line('switched off', 'fails', `${without.join(', ')} left out of the picture, so ${view === 'none' ? 'the picture' : `the view ${view}`} shows nothing of it`, { value: without.length, limit: 0, next: 'without none' })] : [],
    ...layers ? [line('switched off', 'fails', `Only these layers are drawn: ${layers.join(', ') || 'none'}`, { value: layers.length, next: 'view' })] : []];
}

export const LIVE_CHECKS = { refused, unlit, undrawn, laying, scanned, black, bright, door, seas, coarse, dropped, home, room, capped, moved, inside, late, off };
const ORDER: Record<DoctorLine['state'], number> = { fails: 0, late: 1, healthy: 2 };
export const worstFirst = (lines: readonly DoctorLine[]) => [...lines].sort((a, b) => ORDER[a.state] - ORDER[b.state] || (b.value ?? 0) - (a.value ?? 0));
export const liveLines = (facts: LiveFacts, checks: Readonly<Record<string, (facts: LiveFacts) => DoctorLine[]>> = LIVE_CHECKS) => Object.entries(checks).flatMap(([name, check]) => {
  const told = attempt(() => check(facts), why => ({ kind: 'threw', why: String(why) } as const));
  return told.ok ? told.value : [line('the check ' + name, 'fails', `It broke: ${told.error.why}`, { next: 'doctor --quick' })];
});
