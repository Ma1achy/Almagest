import { failed, succeeded, attemptAsync, type Result } from '../../../core/result';
import { encodePng } from '../../../names/picture/png';
import { commonIn } from '../../../universe/common';
import { sayFault, type FaceName, type Take } from '../../../universe/address/faces';
import { moment, steps, seconds, type Moment } from '../../../universe/time/clock';
import { plugs } from '../../plug/cards';
import type { VerbAsk, VerbFault } from '../../plug/contract';
import { facesFor } from '../../plug/faces';
import { giverOf } from '../../plug/register';
import { drawGrid } from './grid';
import { directionAt, isSampled, leavesOf, readPath, unwrapped, type Value } from './leaves';

const use = (say: string): Result<never, VerbFault> => failed({ kind: 'usage', say });
// source: OURS, fine enough to show a continent, coarse enough to ask a face for every spot in a second or two
const ACROSS = 48, DOWN = 24;
const DAY_S = 86400;
// source: OURS, the middle of a season of an Earth year
const SEASON_DAYS = 91;
// source: OURS, a spot as wide as a large town
const CELL_M = 10_000;

export const faceNames = () => plugs.flatMap(plug => Object.keys(plug.gives ?? {})).sort() as FaceName[];

interface Opened { readonly face: string; readonly address: string; readonly at: Moment; readonly value: unknown }

async function openAt(take: Take, name: string, address: string, at: Moment): Promise<Result<Opened, VerbFault>> {
  if (!faceNames().includes(name as FaceName)) return use(`No face ${name}. Run face list`);
  const face = await take(name as FaceName);
  if (!face.ok) return use(sayFault(face.error));
  const asked = await attemptAsync(async () => (face.value as { of(a: object): Promise<unknown> }).of({ address, moment: at }), why => ({ kind: 'usage' as const, say: `${name} failed: ${String(why)}` }));
  if (!asked.ok) return asked;
  const told = unwrapped(asked.value);
  return told.why === undefined ? succeeded({ face: name, address, at, value: told.value }) : use(`${name}: ${told.why}`);
}

function sampleAt(opened: Opened, latitude: number, longitude: number, cellM: number): { readonly value?: unknown; readonly why?: string } {
  if (!isSampled(opened.value)) return { why: 'it has no places to sample' };
  return unwrapped(opened.value.at({ direction: directionAt(latitude, longitude), cellM }));
}

function readout(opened: Opened, spot: readonly [number, number] | undefined, cellM: number) {
  const whole = leavesOf(opened.value);
  const here = spot && isSampled(opened.value) ? sampleAt(opened, spot[0], spot[1], cellM) : undefined;
  const there = here?.value === undefined ? undefined : leavesOf(here.value);
  return {
    face: opened.face, from: giverOf(plugs, opened.face as FaceName)?.id, address: opened.address, moment: String(opened.at),
    readings: whole.leaves, lists: whole.lists, asks: whole.asks,
    ...spot && { spot: { latitudeDeg: spot[0], longitudeDeg: spot[1], cellM }, ...there ? { here: there.leaves, hereLists: there.lists } : { hereNot: here?.why ?? 'it has no places to sample' } },
  };
}

function gridOf(opened: Opened, cellM: number) {
  const samples: unknown[] = [];
  let why: string | undefined;
  for (let row = 0; row < DOWN; row++) for (let column = 0; column < ACROSS; column++) {
    const told = sampleAt(opened, 90 - (row + .5) * 180 / DOWN, -180 + (column + .5) * 360 / ACROSS, cellM);
    why ??= told.why;
    samples.push(told.value);
  }
  return { samples, why };
}

const picture = async (values: readonly (Value | undefined)[], unit: string, change: boolean) => {
  const drawn = drawGrid(values, ACROSS, unit, change), png = await encodePng({ width: drawn.width, height: drawn.height, data: new Uint8ClampedArray(drawn.rgba.buffer) });
  let binary = '';
  if (png.ok) for (const byte of png.value) binary += String.fromCharCode(byte);
  return { width: drawn.width, height: drawn.height, scale: drawn.scale, ...png.ok ? { png: btoa(binary) } : { pictureNot: png.error.message } };
};

const unitAt = (samples: readonly unknown[], path: string) => {
  const first = samples.find(s => s !== undefined);
  return first === undefined ? '' : leavesOf(first).leaves.find(leaf => leaf.path === path)?.unit ?? '';
};

async function mapOf(opened: Opened, path: string | undefined, cellM: number): Promise<Result<unknown, VerbFault>> {
  const { samples, why } = gridOf(opened, cellM);
  const first = samples.find(s => s !== undefined);
  if (first === undefined) return use(`${opened.face} has no map here: ${why ?? 'nothing was sampled'}`);
  const paths = leavesOf(first).leaves.map(leaf => leaf.path);
  if (!path || !paths.includes(path)) return use(`Name one of these after the face: ${paths.join(', ')}`);
  const values = samples.map(sample => sample === undefined ? undefined : readPath(sample, path));
  return succeeded({ face: opened.face, address: opened.address, moment: String(opened.at), path, across: ACROSS, down: DOWN,
    projection: 'latitude and longitude, north at the top, longitude -180 at the left', ...await picture(values, unitAt(samples, path), false) });
}

interface Changed { readonly path: string; readonly unit: string; readonly before: Value | null; readonly after: Value | null; readonly change?: number }

function changedLeaves(before: unknown, after: unknown): Changed[] {
  const a = new Map(leavesOf(before).leaves.map(l => [l.path, l])), b = new Map(leavesOf(after).leaves.map(l => [l.path, l]));
  return [...new Set([...a.keys(), ...b.keys()])].flatMap(path => {
    const x = a.get(path)?.value, y = b.get(path)?.value;
    if (x === y || Object.is(x, y)) return [];
    return [{ path, unit: (a.get(path) ?? b.get(path))!.unit, before: x ?? null, after: y ?? null, ...typeof x === 'number' && typeof y === 'number' && { change: y - x } }];
  });
}

async function differenceOf(first: Opened, second: Opened, path: string | undefined, spot: readonly [number, number] | undefined, cellM: number) {
  const whole = changedLeaves(first.value, second.value);
  const here = spot ? changedLeaves(sampleAt(first, spot[0], spot[1], cellM).value, sampleAt(second, spot[0], spot[1], cellM).value) : undefined;
  const map = path && isSampled(first.value) && isSampled(second.value) ? await (async () => {
    const one = gridOf(first, cellM).samples, other = gridOf(second, cellM).samples;
    const values = one.map((sample, i) => {
      const x = sample === undefined ? undefined : readPath(sample, path), y = other[i] === undefined ? undefined : readPath(other[i], path);
      return typeof x === 'number' && typeof y === 'number' ? y - x : x === undefined && y === undefined ? undefined : String(x) === String(y) ? 'same' : `${String(x)} to ${String(y)}`;
    });
    return { path, ...await picture(values, unitAt(one, path), true) };
  })() : undefined;
  return { face: first.face, changed: whole, ...here && { spot: { latitudeDeg: spot![0], longitudeDeg: spot![1] }, here }, ...map, same: !whole.length && !here?.length };
}

function listed() {
  return faceNames().map(name => ({ face: name, from: giverOf(plugs, name)!.id, system: giverOf(plugs, name)!.name }));
}

function spotAsked(words: readonly string[]): Result<readonly [number, number] | undefined, VerbFault> {
  if (!words.length) return succeeded(undefined);
  const [latitude, longitude] = words.map(Number);
  if (words.length !== 2 || !(Math.abs(latitude!) <= 90) || !Number.isFinite(longitude!)) return use('Give latitude and longitude in degrees');
  return succeeded([latitude!, longitude!]);
}

export async function faceVerbAsked(ask: VerbAsk): Promise<Result<unknown, VerbFault>> {
  const [action = 'list', name, ...rest] = ask.args;
  if (action === 'list') return succeeded({ count: faceNames().length, faces: listed() });
  if (!['read', 'map', 'diff'].includes(action) || !name) return use('Use face list | read NAME [LAT LON] | map NAME PATH | diff NAME [PATH] [LAT LON]');
  const address = ask.flags.address ?? ask.address;
  if (address === null) return use('Visit a place, or give --address');
  const cellM = Number(ask.flags.cell ?? CELL_M);
  if (!(cellM > 0)) return use('Give --cell as a width in metres above zero');
  const path = action === 'map' || action === 'diff' && rest.length % 2 ? rest[0] : undefined;
  const spot = spotAsked(path === undefined ? rest : rest.slice(1));
  if (!spot.ok) return spot;
  const first = await openAt(ask.take, name, address, ask.moment);
  if (!first.ok) return first;
  if (action === 'read') return succeeded(readout(first.value, spot.value, cellM));
  if (action === 'map') return mapOf(first.value, path, cellM);

  const seed = ask.flags.against === undefined ? undefined : Number(ask.flags.against);
  if (seed !== undefined && !Number.isSafeInteger(seed)) return use('Give --against as a whole-number seed');
  const days = Number(ask.flags.days ?? (seed === undefined ? SEASON_DAYS : 0));
  if (!Number.isFinite(days)) return use('Give --days as a number of days');
  const later = moment(ask.moment + steps(days * DAY_S));
  const take = seed === undefined ? ask.take : allFaces(seed, ask.how);
  const second = await openAt(take, name, address, later);
  if (!second.ok) return second;
  return succeeded({ from: { seed: ask.seed, seconds: seconds(ask.moment) }, to: { seed: seed ?? ask.seed, seconds: seconds(later) },
    ...await differenceOf(first.value, second.value, path, spot.value, cellM) });
}

function allFaces(seed: number, how: VerbAsk['how']): Take {
  const take = facesFor(plugs, { seed, how: commonIn(how) });
  return take({ id: 'inquiry', name: 'Questions', ticket: 'debug', reads: faceNames() });
}
