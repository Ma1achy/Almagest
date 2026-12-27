/**
 * The camera's node graph as data an interface can edit: stages, the cables between them, and what may be plugged into what. Every
 * edit gives back a new chain and says in words what is wrong with it; a chain without faults is written into the state the engine
 * draws from (lower). chainOf reads that state back, so a link, an undo and the graph never disagree.
 *
 *   let c = chainOf(session.obs);
 *   c = add(c, 'Numbers').chain;               // at its place at the end
 *   c = move(c, 'Drawing', 'Numbers').chain;   // the drawing first, then the numbers over it
 *   const wrong = faults(c);                   // [] or [{ stage, text }]
 *   if (!wrong.length) lower(c)(session.obs);
 *
 * The six or seven stages of the device (observe.ts) are always there: a camera without a lens or a sensor is another device. What can
 * come and go are the lens in the sky (Propagation) and the stages of OPTIONAL.
 */
import type { ObsState } from '../../../makers/galaxy/types';
import type { NumberId } from '../observe/numbers/read';
import { compile, currentGraph, graph, type Device, type Stage } from './observe';

export type Port = 'Radiance' | 'Irradiance' | 'Filtered' | 'Dose' | 'Charge' | 'Density' | 'Colour' | 'Encoded';
export type OptionalId = 'Artefacts' | 'DarkMatter' | 'Numbers' | 'WorldMap' | 'Senses' | 'Drawing';
export type StageId = Stage | OptionalId;
export interface Link {
  id: StageId; name: string;
  /** The stage whose output comes in here; null: nothing is plugged in. */
  source: StageId | null;
  input: Port | null; output: Port;
  /** Names of its controls (ui/schema.ts). */
  controls: readonly string[];
  /** May be taken out. */
  loose: boolean;
}
export interface Chain { device: Device; links: Link[] }
export interface Fault { stage: StageId; text: string }
export interface Edited { chain: Chain; faults: Fault[] }

interface Kind { name: string; port: Port; film: boolean; controls: readonly string[]; on(o: ObsState): boolean; put(o: ObsState): void; take(o: ObsState): void; after: StageId }
/** Stages that hand on what they are given, changed. They sit after `after`, or after one another where the port is the same. */
export const OPTIONAL: Record<OptionalId, Kind> = {
  Artefacts: { name: 'Artefacts', port: 'Charge', film: false, after: 'Medium', controls: ['artefactMode', 'ccdBleed'],
    on: o => !!o.artefactMode && o.artefactMode !== 'none', put: o => { if (!o.artefactMode || o.artefactMode === 'none') o.artefactMode = 'cosmic'; }, take: o => { o.artefactMode = 'none'; } },
  DarkMatter: { name: 'Dark matter', port: 'Encoded', film: true, after: 'Display',
    controls: ['darkMatterMix', 'darkMatterRange', 'darkMatterQuantity', 'darkMatterPlace', 'darkMatterClumps', 'darkMatterGas', 'darkMatterLegend'],
    on: o => !!o.darkMatter, put: o => { o.darkMatter = true; }, take: o => { delete o.darkMatter; } },
  Numbers: { name: 'Numbers', port: 'Encoded', film: false, after: 'Display',
    controls: ['numbers', 'numbersElement', 'numbersForm', 'numbersPhase', 'numbersRamp', 'numbersLight', 'numbersDetail', 'numbersLegend'],
    on: o => !!o.numbers, put: o => { o.numbers ??= 'gas' satisfies NumberId; }, take: o => { delete o.numbers; } },
  WorldMap: { name: 'Map of a world', port: 'Encoded', film: true, after: 'Display', controls: ['worldMap'],
    on: o => !!o.worldMap, put: o => { o.worldMap ??= { id: 'height' }; }, take: o => { delete o.worldMap; } },
  Senses: { name: 'Other senses', port: 'Encoded', film: false, after: 'Display', controls: ['sense', 'senseAt', 'senseCold', 'senseWarm', 'senseLegend', 'night'],
    on: o => !!o.sense, put: o => { o.sense ??= 'sound'; }, take: o => { delete o.sense; delete o.night; delete o.senseCold; delete o.senseWarm; } },
  Drawing: { name: 'Drawn by hand', port: 'Encoded', film: true, after: 'Display', controls: ['drawn', 'drawnLines', 'drawnDots', 'drawnSketch', 'drawnPen', 'drawnSlip'],
    on: o => !!o.drawn, put: o => { o.drawn ??= { mode: 'ink' } as ObsState['drawn']; }, take: o => { delete o.drawn; } },
};
/** Stages laid over the finished picture, in the order the engine takes when nothing is said (ObsState.overlays). */
export const OVERLAYS: readonly OptionalId[] = ['DarkMatter', 'Numbers', 'WorldMap', 'Senses', 'Drawing'];
const isOptional = (id: StageId): id is OptionalId => id in OPTIONAL;
const NAMES: Partial<Record<StageId, string>> = { Propagation: 'Lens in the sky' };
const nameOf = (id: StageId) => isOptional(id) ? OPTIONAL[id].name : NAMES[id] ?? id;
const isFilm = (d: Device) => 'film' in d;
const linkOf = (id: OptionalId, source: StageId | null): Link => ({ id, name: OPTIONAL[id].name, source, input: OPTIONAL[id].port, output: OPTIONAL[id].port, controls: OPTIONAL[id].controls, loose: true });
const copy = (c: Chain): Chain => ({ device: c.device, links: c.links.map(l => ({ ...l })) });
const at = (c: Chain, id: StageId) => c.links.find(l => l.id === id);
const readers = (c: Chain, id: StageId) => c.links.filter(l => l.source === id);
const done = (chain: Chain): Edited => ({ chain, faults: faults(chain) });

/** The chain in force. */
export function chainOf(o: ObsState): Chain {
  const g = currentGraph(o), direct = g.nodes.find(n => n.id === 'Optics')!.source === 'Scene', links: Link[] = [];
  for (const n of g.nodes) {
    if (n.id === 'Propagation' && direct) continue;
    links.push({ id: n.id, name: nameOf(n.id), source: n.source, input: n.input, output: n.output, controls: n.controls, loose: n.id === 'Propagation' });
  }
  let c: Chain = { device: g.device, links };
  const order = [...new Set([...(o.overlays ?? []).filter(x => OVERLAYS.includes(x)), ...OVERLAYS])];
  for (const id of ['Artefacts', ...order] as OptionalId[]) if (OPTIONAL[id].on(o) && !at(c, id)) c = insert(c, id, end(c, id));
  return c;
}
/** Where a stage of this kind goes when nobody says: behind all of its kind. */
function end(c: Chain, id: OptionalId): StageId {
  let here: StageId = OPTIONAL[id].after;
  for (let n = 0; n <= c.links.length; n++) { const next = readers(c, here).find(l => isOptional(l.id) && OPTIONAL[l.id].port === OPTIONAL[id].port); if (!next) break; here = next.id; }
  return here;
}
function insert(c: Chain, id: StageId, after: StageId, link: Link = linkOf(id as OptionalId, after)): Chain {
  const out = copy(c), k = out.links.findIndex(l => l.id === after);
  for (const l of out.links) if (l.source === after) l.source = id;
  out.links.splice(k + 1, 0, { ...link, source: after });
  return out;
}

/** What could be added now, with a name to show. */
export const addable = (c: Chain): { id: StageId; name: string }[] =>
  [...(at(c, 'Propagation') ? [] : ['Propagation' as const]), ...(Object.keys(OPTIONAL) as OptionalId[]).filter(id => !at(c, id) && (OPTIONAL[id].film || !isFilm(c.device)))].map(id => ({ id, name: nameOf(id) }));

/** Add a stage behind another (unset: at its usual place) and lead the light through it. */
export function add(c: Chain, id: StageId, after?: StageId): Edited {
  if (at(c, id)) return { chain: c, faults: [{ stage: id, text: `${nameOf(id)} is in the chain already.` }, ...faults(c)] };
  if (id === 'Propagation') {
    const n = graph(c.device).nodes.find(x => x.id === 'Propagation')!;
    return done(insert(c, id, after ?? 'Scene', { id, name: nameOf(id), source: null, input: n.input, output: n.output, controls: n.controls, loose: true }));
  }
  if (!isOptional(id)) return { chain: c, faults: [{ stage: id, text: `${nameOf(id)} belongs to the camera; choose another camera to change it.` }, ...faults(c)] };
  const behind = after ?? end(c, id);
  if (!at(c, behind)) return { chain: c, faults: [{ stage: id, text: `There is no ${nameOf(behind)} to put it behind.` }, ...faults(c)] };
  return done(insert(c, id, behind));
}
/** Take a stage out; what it was given goes on to those behind it. */
export function remove(c: Chain, id: StageId): Edited {
  const l = at(c, id);
  if (!l) return done(c);
  if (!l.loose) return { chain: c, faults: [{ stage: id, text: `${l.name} is part of the camera and cannot be taken out.` }, ...faults(c)] };
  const out = copy(c);
  for (const x of out.links) if (x.source === id) x.source = l.source;
  out.links = out.links.filter(x => x.id !== id);
  return done(out);
}
/** Plug the output of `from` into `to`; null pulls the cable out. Nothing else moves: the chain may be faulty until the next cable is in. */
export function connect(c: Chain, from: StageId | null, to: StageId): Edited {
  const out = copy(c), l = at(out, to);
  if (!l) return done(c);
  l.source = from;
  return done(out);
}
/** Take a stage from its place and put it behind another. */
export function move(c: Chain, id: StageId, after: StageId): Edited {
  const l = at(c, id);
  if (!l || id === after || !at(c, after)) return done(c);
  if (!l.loose) return { chain: c, faults: [{ stage: id, text: `${l.name} is part of the camera and keeps its place.` }, ...faults(c)] };
  return done(insert(remove(c, id).chain, id, after, l));
}
/** The stages the light goes through, first to last, from the end backwards; what is not among them does nothing. */
export function route(c: Chain): StageId[] {
  // The end: the last stage behind the display.
  let here: StageId = 'Display';
  for (let n = 0; n <= c.links.length; n++) { const next: Link | undefined = readers(c, here).find(l => l.id !== here); if (!next) break; here = next.id; }
  const out: StageId[] = [];
  for (let id: StageId | null = here; id && !out.includes(id); id = at(c, id)?.source ?? null) out.unshift(id);
  return out;
}

/** Everything that keeps the chain from being drawn, in words. Empty: it can be. */
export function faults(c: Chain): Fault[] {
  const out: Fault[] = [], seen = new Set<StageId>(), film = isFilm(c.device);
  for (const l of c.links) {
    if (seen.has(l.id)) out.push({ stage: l.id, text: `${l.name} is in twice.` });
    seen.add(l.id);
    if (isOptional(l.id) && film && !OPTIONAL[l.id].film) out.push({ stage: l.id, text: `${l.name} does not go with film.` });
    if (l.id === 'Scene') { if (l.source) out.push({ stage: 'Scene', text: 'The scene is where the light begins; nothing goes into it.' }); continue; }
    if (!l.source) { out.push({ stage: l.id, text: `Nothing goes into ${l.name}. It needs ${words(l.input)}.` }); continue; }
    const from = at(c, l.source);
    if (!from) out.push({ stage: l.id, text: `${l.name} is fed by ${nameOf(l.source)}, which is not there.` });
    else if (from.output !== l.input) out.push({ stage: l.id, text: `${l.name} needs ${words(l.input)}; ${from.name} gives ${words(from.output)}.` });
    const others = readers(c, l.source);
    if (others.length > 1 && others[0] === l) out.push({ stage: l.source, text: `${nameOf(l.source)} feeds ${others.map(x => x.name).join(' and ')}. One picture has one way through; splitting it is not possible yet.` });
  }
  for (const n of graph(c.device).nodes) if (n.id !== 'Propagation' && !at(c, n.id)) out.push({ stage: n.id, text: `${nameOf(n.id)} is missing.` });
  for (const l of c.links) {
    const way = new Set<StageId>([l.id]);
    for (let id = l.source; id; id = at(c, id)?.source ?? null) { if (way.has(id)) { if (!out.some(f => f.text.startsWith('The light goes in a circle'))) out.push({ stage: l.id, text: `The light goes in a circle at ${l.name}.` }); break; } way.add(id); }
  }
  if (!out.length) { const on = new Set(route(c)); for (const l of c.links) if (!on.has(l.id)) out.push({ stage: l.id, text: `The light does not go through ${l.name}.` }); }
  if (!out.length && at(c, 'DarkMatter') && at(c, 'Numbers')) out.push({ stage: 'Numbers', text: 'Dark matter and Numbers would cover each other. Take one out.' });
  if (!out.length && at(c, 'Senses') && (at(c, 'DarkMatter') || at(c, 'Numbers'))) out.push({ stage: 'Senses', text: `Other senses and ${at(c, 'Numbers') ? 'Numbers' : 'Dark matter'} would cover each other. Take one out.` });
  return out;
}
const words = (p: Port | null) => p ? { Radiance: 'light from the sky', Irradiance: 'light on the sensor', Filtered: 'filtered light', Dose: 'exposed light', Charge: 'a sensor\'s signal', Density: 'a film\'s density', Colour: 'colours', Encoded: 'a finished picture' }[p] : 'nothing';

/** Write a chain into the engine's state. Throws on a faulty one: ask faults first. The device itself is chosen by observe.ts compile().install. */
export function lower(c: Chain): (o: ObsState) => void {
  const wrong = faults(c);
  if (wrong.length) throw Error(wrong[0]!.text);
  const plain = graph(c.device, !at(c, 'Propagation')), plan = compile(plain), ways = route(c);
  return o => {
    plan.route(o);
    for (const id of Object.keys(OPTIONAL) as OptionalId[]) if (at(c, id)) OPTIONAL[id].put(o); else if (OPTIONAL[id].on(o)) OPTIONAL[id].take(o);
    const order = ways.filter((id): id is OptionalId => (OVERLAYS as readonly StageId[]).includes(id)), usual = OVERLAYS.filter(id => order.includes(id));
    if (order.join() === usual.join()) delete o.overlays; else o.overlays = order as NonNullable<ObsState['overlays']>;
  };
}
