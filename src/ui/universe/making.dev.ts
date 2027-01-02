import { catalogueOf } from '../../universe/catalogue/shared';
import { record, type StatePicture, type Step } from '../../core/tape/record.dev';
import { tape } from '../../core/tape/writer';
import { CELLS, direction, nodeAt, texelM } from '../../core/math/geometry/cube';
import { formSystem } from '../../universe/systems/make';
import type { Body, Spec, StarSystem } from '../../universe/systems/record';
import { surfaceOf } from '../../session/star-systems/scene';
import { geologySoon } from '../../makers/land/terrain/geology/index';
import { world, sheet, matter, DRY, listOf } from '../../makers/land/planet-sites/land/ground/relief';
import { steep } from '../../kinds/land/planet/land/page/index';
import { globe } from '../../makers/land/planet-sites/living/globe';
import { globeOf, hold, type LivingSheet } from '../../makers/land/planet-sites/living/ground/relief';
import { keyOf } from '../../makers/land/planet-sites/living/globe';
import { growing } from '../../makers/land/planet-sites/living/ground/growing';
import { livingMatter } from '../../makers/land/planet-sites/living/ground/soils';
import { TREES } from '../../makers/life/flora/trees/all';
import { grow } from '../../makers/life/flora/growth/grow';
import { NOW } from '../../universe/catalogue/index';
import { HOME } from '../../universe/address/home';
import { drawnSeed } from '../../universe/address/index';
import { galaxyScene } from '../../session/galaxy/scene';
import { catalogueAddress } from '../../universe/catalogue/address';
import { ARMS } from '../../makers/cosmos/galaxy/physics/gas/flow/arms/response';
import { makeGalaxyPopulation } from '../../makers/cosmos/galaxy/presets/procedural/index';
import { STELLAR_POINT_FLOATS } from '../../makers/cosmos/galaxy/types';
import { base64Of, pngOf } from '../picture/png.dev';
import { againOf, faultsOf, firstParting, summary } from './making-faults.dev';
import { usage } from '../verbs.mjs';

export const THINGS = [
  { thing: 'system', address: 'system:SEED', inputs: 'seed mass age metals' },
  { thing: 'body', address: 'system:SEED/BODY', inputs: 'seed mass age metals' },
  { thing: 'ground, its material and biome', address: 'ground:SEED/BODY/FACE/LEVEL/X/Y', inputs: 'seed mass age metals gravity oldestGyr water warmth pressure' },
  { thing: 'plant', address: 'plant:SPECIES/SEED', inputs: 'seed age crowd' },
  { thing: 'galaxy of the web', address: 'galaxy or galaxy:ADDRESS', inputs: 'seed (universe), or any value of the scene such as arms' },
];

type Changes = Record<string, number>;
export function changesOf(text = '') {
  const inputs: Changes = {}, draws = new Map<string, number>();
  for (const part of text.split(',').filter(Boolean)) {
    const at = part.lastIndexOf('='), name = part.slice(0, at), value = Number(part.slice(at + 1));
    if (at < 1 || !Number.isFinite(value)) usage('Use --change name=value, or draw:STREAM#N=value');
    if (name.startsWith('draw:')) draws.set(name.slice(5), value); else inputs[name] = value;
  }
  return { inputs, draws };
}

const number = (text: string | undefined, what: string) => Number.isFinite(Number(text)) && text ? Number(text) : usage('Give ' + what + ' as a number');

let here: Spec | undefined;
function systemFor(seed: string | undefined, inputs: Changes): StarSystem {
  if (seed === 'here' && !here) usage('No star is visited. Use go star first, or give a seed');
  // source: Engine.loadScene, system:SEED
  const spec = seed === 'here' ? here! : { seed: number(seed, 'SEED'), mass: 1, age: 4.6, metals: 0 };
  const given = Object.fromEntries(['seed', 'mass', 'age', 'metals'].flatMap(k => inputs[k] !== undefined ? [[k, inputs[k]]] : []));
  return formSystem({ ...spec, ...given, ...inputs.metals !== undefined && { elements: undefined } });
}
const bodyOf = (s: StarSystem, id: string): Body => s.bodies.find(b => b.id.toLowerCase() === id.toLowerCase())
  ?? usage('No body ' + id + ' here. It has ' + s.bodies.map(b => b.id).join(', '));

function ground(words: string[], inputs: Changes) {
  const [seed, id, face, level, x, y] = words;
  const system = systemFor(seed, inputs), body = bodyOf(system, id ?? usage('Use ground:SEED/BODY/FACE/LEVEL/X/Y'));
  const surface = surfaceOf(system, body, 0n);
  if (!surface.land) usage('This body has no ground. Choose a rocky or icy one');
  const land = { ...surface.land, ...inputs.gravity !== undefined && { gravity: inputs.gravity }, ...inputs.oldestGyr !== undefined && { oldestGyr: inputs.oldestGyr } };
  if (land.planet) land.planet = { ...land.planet, ...Object.fromEntries(['water', 'warmth', 'pressure'].flatMap(k => inputs[k] !== undefined ? [[k, inputs[k]]] : [])) };
  tape?.step('surface of the body', { body: body.id }, { land, radiusM: surface.radiusM });
  const R = surface.radiusM;
  if (land.planet && !land.planet.giant) hold(keyOf(land.planet, R), globe(land.planet, R));
  const w = world(land, R);
  tape?.step('world: inside, widest basins, weathering', { seed: land.seed }, { inside: w.inside, basins: w.basins?.length, weathered: w.weathered });
  const f = number(face, 'FACE'), l = number(level, 'LEVEL'), n = 65, x0 = number(x, 'X') * CELLS, y0 = number(y, 'Y') * CELLS;
  if (!(f >= 0 && f < 6)) usage('Give a face from 0 to 5');
  const s = sheet(w, f, l, x0, y0, n, n), texel = texelM(R, l), mid = (n >> 1) * n + (n >> 1);
  const at = direction(f, nodeAt(l, x0 + (n >> 1)), nodeAt(l, y0 + (n >> 1))), rise = steep(w, f, l, s, n >> 1, n >> 1);
  const living = w.living;
  if (living && 'water' in s) {
    const grows = growing(living, at, s as LivingSheet, mid, rise, texel);
    tape?.step('biome at the middle', { heightM: s.h[mid] }, grows);
    const out = { share: new Float64Array(listOf(land).length), loose: 0, cover: [0, 0, 0, 0] as [number, number, number, number] };
    livingMatter(living, at, s as LivingSheet, mid, rise, texel, out);
    tape?.step('material at the middle', { substances: listOf(land).map(m => typeof m === 'string' ? m : (m as { name?: string }).name) }, out);
  } else if (!w.made) {
    const out = { share: new Float64Array(DRY.length), loose: 0, cover: [0, 0, 0, 0] as [number, number, number, number] };
    matter(w, at, s, mid, rise, texel, out);
    tape?.step('material at the middle', { substances: DRY }, out);
  }
  return { heights: s.h };
}

function sideLines(P: number[][], up: number[], ord: number[], most: number) {
  return P.flatMap((p, i) => up[i]! >= 0 && ord[i]! <= most ? [P[up[i]!]![0]!, P[up[i]!]![2]!, p[0]!, p[2]!] : []);
}

function plant(words: string[], inputs: Changes) {
  const [name, seed] = words, species = TREES[name ?? ''] ?? usage('Use plant:SPECIES/SEED with one of ' + Object.keys(TREES).slice(0, 12).join(', '));
  const K = grow(species, { seed: inputs.seed ?? number(seed, 'SEED'), age: inputs.age ?? 0.8, crowd: inputs.crowd ?? 0 });
  const views: { order: number; lines: number[] }[] = [];
  for (let order = 0; order <= Math.min(6, Math.max(...K.ord)); order++) views.push({ order, lines: sideLines(K.P, K.up, K.ord, order) });
  return { views, corners: K.n };
}

function galaxy(words: string[], inputs: Changes) {
  // source: core/random/universe.ts USUAL_UNIVERSE
  const universe = inputs.seed ?? 1;
  const destination = words.length ? catalogueAddress(words.join('/')) : undefined;
  if (destination && !destination.ok) usage('Choose a galaxy in the catalogue');
  const address = destination?.value ?? HOME;
  const found = catalogueOf(universe).recordNow(address, NOW.etaNow);
  if (!found.ok) usage(found.error.message);
  const entry = found.value;
  tape?.step('web: the record at this address', { universe, address }, entry);
  const params = galaxyScene(entry.galaxy, drawnSeed(universe, address));
  const changed = { ...params, ...Object.fromEntries(Object.entries(inputs).filter(([k]) => k !== 'seed' && k in params)) };
  tape?.step('halo and galaxy: values of the scene', { record: entry.galaxy }, changed);
  const made = makeGalaxyPopulation(changed);
  const at: number[] = [], stride = STELLAR_POINT_FLOATS;
  const foreground = made.foreground, count = (foreground?.length ?? 0) / stride;
  if (foreground) for (let i = 0; i < count; i += Math.max(1, Math.floor(count / 20000))) at.push(foreground[i * stride]!, foreground[i * stride + 1]!);
  tape?.step('galaxy: stars, gas and dust', { seed: changed.seed }, { count, foreground }, { kind: 'points', at });
  return { count };
}

export const visiting = (spec: Spec | undefined) => { here = spec; };

export function make(address: string, change?: string) {
  const [kind, ...rest] = address.split(':'), tail = rest.join(':'), words = tail ? tail.split('/') : [];
  const { inputs, draws } = changesOf(change);
  const makers: Record<string, () => unknown> = {
    system() {
      const system = systemFor(words[0], inputs);
      if (words[1]) {
        const body = bodyOf(system, words[1]);
        tape?.step('body ' + body.id, { seed: system.spec.seed }, { body, ...surfaceOf(system, body, 0n) });
        return body;
      }
      return system;
    },
    ground: () => ground(words, inputs),
    plant: () => plant(words, inputs),
    galaxy: () => galaxy(words, inputs),
  };
  const maker = makers[kind!] ?? usage(`${kind} is not in yet. Ask gen things for what can be taken apart`);
  // source: universe/ages/system.ts makes the star system again for its past and keeps it, so the first tape of a body would hold steps that no later one has
  if ((kind === 'ground' || kind === 'system') && words[1]) {
    const system = systemFor(words[0], inputs);
    surfaceOf(system, bodyOf(system, words[1]), 0n);
  }
  const run = record(maker, draws);
  const { views } = (run.made ?? {}) as { views?: { order: number; lines: number[] }[] };
  if (views) for (const v of views) run.steps.push({ name: 'view: axes up to order ' + v.order, causes: {}, output: { segments: v.lines.length / 4 }, draws: {}, ms: 0, bytes: v.lines.length * 8, picture: { kind: 'lines', ends: v.lines } });
  return run;
}

const SIDE = 256;
export function pictureOf(step: Step): { data: Uint8Array; width: number; height: number } | null {
  let picture: StatePicture | undefined = step.picture;
  const output = step.output as { bodies?: Body[]; seeds?: { a: number }[] } | undefined;
  const orbits = output?.bodies?.flatMap(b => b.orbit ? [Math.log10(b.orbit.a) - 8] : []) ?? output?.seeds?.map(s => Math.log10(s.a) + 3);
  if (!picture && orbits?.length) {
    const ends: number[] = [];
    for (const r of orbits) for (let i = 0; i < 64; i++) {
      const a = i / 64 * 2 * Math.PI, b = (i + 1) / 64 * 2 * Math.PI;
      ends.push(r * Math.cos(a), r * Math.sin(a), r * Math.cos(b), r * Math.sin(b));
    }
    picture = { kind: 'lines', ends };
  }
  if (!picture) return null;
  const width = picture.kind === 'faces' ? SIDE * 3 / 2 : SIDE;
  const rgba = new Uint8Array(width * SIDE * 4);
  for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255;
  const set = (x: number, y: number, v: number) => { if (x >= 0 && y >= 0 && x < width && y < SIDE) rgba.fill(v, (y * width + x) * 4, (y * width + x) * 4 + 3); };
  const reach = (values: ArrayLike<number>, from: number, stride: number) => {
    let least = Infinity, most = -Infinity;
    for (let i = from; i < values.length; i += stride) if (Number.isFinite(values[i]!)) { least = Math.min(least, values[i]!); most = Math.max(most, values[i]!); }
    return [least, Math.max(most - least, 1e-9)] as const;
  };
  if (picture.kind === 'faces') {
    const [least, span] = reach(picture.values, 0, 1), face = SIDE / 2, n = picture.side;
    for (let f = 0; f < 6; f++) for (let y = 0; y < face; y++) for (let x = 0; x < face; x++) {
      const v = picture.values[f * n * n + Math.floor(y * n / face) * n + Math.floor(x * n / face)]!;
      set((f % 3) * face + x, Math.floor(f / 3) * face + y, Number.isFinite(v) ? Math.round(20 + 235 * (v - least) / span) : 0);
    }
  } else if (picture.kind === 'height') {
    const [least, span] = reach(picture.values, 0, 1);
    for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
      const v = picture.values[Math.floor(y * picture.height / SIDE) * picture.width + Math.floor(x * picture.width / SIDE)]!;
      set(x, y, Number.isFinite(v) ? Math.round(20 + 235 * (v - least) / span) : 0);
    }
  } else {
    const v = picture.kind === 'lines' ? picture.ends : picture.at;
    const [x0, w] = reach(v, 0, 2), [y0, h] = reach(v, 1, 2), scale = (SIDE - 16) / Math.max(w, h);
    const px = (x: number) => Math.round(SIDE / 2 + (x - x0 - w / 2) * scale), py = (y: number) => Math.round(SIDE / 2 - (y - y0 - h / 2) * scale);
    if (picture.kind === 'points') for (let i = 0; i < v.length; i += 2) set(px(v[i]!), py(v[i + 1]!), 255);
    else for (let i = 0; i < v.length; i += 4) {
      const ax = px(v[i]!), ay = py(v[i + 1]!), bx = px(v[i + 2]!), by = py(v[i + 3]!), n = Math.max(1, Math.abs(bx - ax), Math.abs(by - ay));
      for (let k = 0; k <= n; k++) set(Math.round(ax + (bx - ax) * k / n), Math.round(ay + (by - ay) * k / n), 255);
    }
  }
  return { data: rgba, width, height: SIDE };
}
const pngFor = async (rgba: Uint8Array, width: number, height: number) => ({ png: base64Of(await pngOf(rgba, width, height)), width, height });
async function beside(a: NonNullable<ReturnType<typeof pictureOf>>, b: NonNullable<ReturnType<typeof pictureOf>>) {
  const gap = 4, width = a.width + gap + b.width, height = Math.max(a.height, b.height), rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    rgba.set(a.data.subarray(y * a.width * 4, (y + 1) * a.width * 4), y * width * 4);
    for (let i = 0; i < gap; i++) rgba.set([255, 0, 0, 255], (y * width + a.width + i) * 4);
    rgba.set(b.data.subarray(y * b.width * 4, (y + 1) * b.width * 4), (y * width + a.width + gap) * 4);
  }
  return pngFor(rgba, width, height);
}

const row = (s: Step, i: number) => ({ index: i, name: s.name, causes: summary(s.causes, 2), draws: s.draws, ms: Math.round(s.ms * 100) / 100, bytes: s.bytes, output: summary(s.output, 2) });
const line = (s: Step, i: number) => ({ ...row(s, i), causes: summary(s.causes, 1), output: summary(s.output, 1), draws: Object.fromEntries(Object.entries(s.draws).map(([k, d]) => [k, d.count])) });
async function compared(a: Step[], b: Step[]) {
  const at = firstParting(a, b);
  if (!at) return { same: true, steps: a.length };
  const x = a[at.index] && pictureOf(a[at.index]!), y = b[at.index] && pictureOf(b[at.index]!);
  return { same: false, parting: at, ...x && y && await beside(x, y) };
}

async function why(address: string, species: string | undefined, change?: string) {
  const [kind, tail = ''] = address.split(':'), [seed, id, face, level, x, y] = tail.split('/');
  if (kind !== 'ground' || y === undefined) usage('Use gen why ground:SEED/BODY/FACE/LEVEL/X/Y [SPECIES]');
  const { inputs } = changesOf(change), system = systemFor(seed, inputs), surface = surfaceOf(system, bodyOf(system, id!), 0n);
  const planet = surface.land?.planet ?? usage('Nothing grows here: a dry world or a ball of gas. Choose a wet one');
  const [{ growthOf }, { whyAt }] = await Promise.all([import('../../makers/life/flora/sites/grown'), import('../../makers/life/flora/sites/why.dev')]);
  const radiusM = surface.radiusM, growth = growthOf({ planet, radiusM, globe: globeOf(planet, radiusM) });
  const f = number(face, 'FACE'), l = number(level, 'LEVEL'), at = (node: string) => nodeAt(l, number(node, 'X and Y') * CELLS + 32);
  const [xM, yM] = growth.causes.onFace(f, at(x!), at(y));
  const all = whyAt(growth, f, xM, yM);
  if (species === undefined) return { address, ...all, trees: all.trees.slice(0, 6), plants: all.plants.slice(0, 6) };
  const found = [...all.trees, ...all.plants].find(r => r.name.toLowerCase() === species.toLowerCase())
    ?? usage('Not a kind that was weighed here: ' + [...all.trees, ...all.plants].map(r => r.name).join(', '));
  return { address, species: found.name, ...found, under: all.under };
}

export async function making([action, ...args]: string[], flags: Record<string, string>) {
  if (action === 'things') return THINGS;
  const address = args[0] ?? usage('Give an address. Ask gen things for the forms');
  if (address.startsWith('galaxy')) {
    const arms = await ARMS.soon();
    if (!arms.ok) usage(arms.error.message);
  }
  if ([address, args[1]].some(asked => asked?.startsWith('ground:'))) {
    const ready = await geologySoon();
    if (!ready.ok) usage(ready.error.message);
  }
  if (action === 'why') return why(address, args.slice(1).join(' ') || undefined, flags.change);
  if (action === 'steps') {
    const { steps } = make(address, flags.change);
    if (args[1] === undefined) {
      const again = againOf(steps);
      return { address, steps: steps.map(line), faults: faultsOf(steps), drawnAgain: { count: again.length, first: again.slice(0, 4) } };
    }
    const i = number(args[1], 'the step'), step = steps[i] ?? usage('Choose a step from 0 to ' + (steps.length - 1));
    const rgba = pictureOf(step);
    return { address, ...row(step, i), output: summary(step.output, 5), causes: summary(step.causes, 5), of: steps.length, ...rgba && await pngFor(rgba.data, rgba.width, rgba.height) };
  }
  if (action === 'again') {
    if (!flags.change) usage('Say what to change with --change name=value or draw:STREAM#N=value');
    return { address, change: flags.change, ...await compared(make(address).steps, make(address, flags.change).steps) };
  }
  if (action === 'part') return { a: address, b: args[1], ...await compared(make(address).steps, make(args[1] ?? usage('Give two addresses')).steps) };
  if (action === 'diff') {
    const second = args[1] ?? usage('Use gen diff SEED SEED or gen diff A.json B.json');
    const toAddress = (word: string) => word.includes(':') ? word : 'system:' + word;
    return { a: address, b: second, ...await compared(make(toAddress(address)).steps, make(toAddress(second)).steps) };
  }
  if (action === 'twice') {
    const first = make(address).steps;
    make(args[1] ?? (address.includes('here') ? 'system:1' : address.replace(/(\d+)(?!.*\d)/, n => String(+n + 1))));
    const second = make(address).steps;
    return { address, ...await compared(first, second), faults: faultsOf(first), drawnAgain: { count: againOf(first).length, first: againOf(first).slice(0, 4) } };
  }
  usage('Choose things, steps, again, part, diff, twice or why');
}
