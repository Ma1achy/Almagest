import { enterFlyFromOrbit } from '../../engine/render/camera/flight/state';
import type { BareSteer } from '../../app/flight/steer';
import type { BareSession } from '../../session/index';
import { seedOf, USUAL_UNIVERSE } from '../../core/random/universe';
import { selectView, selectedView } from '../../engine/render/views/view-choice.dev';
import { commonIn, KINDS, LAW_KEYS } from '../../universe/common';
import { field, testCondition } from '../universe/conditions.dev';
import { goToPlace, poseOf, until } from '../flight/moves.dev';
import type { Waits } from './settled';
import { lateKinds } from '../../session/inquiry/survey/kinds';
import { nearest, usage } from '../verbs.mjs';

export function lod(s: BareSession, level: string | undefined) {
  const reading = s.flat?.answer?.reading, chosen: Record<string, number> = { ...reading?.chosen }, late = reading?.late ?? [];
  if (level !== undefined && !(level in chosen)) usage(`Nothing of ${level} is chosen here. There are ${Object.keys(chosen).join(', ')}`);
  const names = level === undefined ? Object.keys(chosen) : [level];
  return { groundLevels: s.flat?.answer?.groundLevels, levels: Object.fromEntries(names.map(n => [n, chosen[n]])), visitedCells: s.flat?.numbers.visited ?? 0, patches: s.flat?.numbers.patches ?? 0, things: s.flat?.numbers.things ?? 0,
    over: reading?.over ?? 0, leftOut: reading?.leftOut ?? 0, late: late.length, lateKinds: lateKinds(late), lateNames: late };
}

export function without(s: BareSession, names: readonly string[]) {
  const now = () => ({ without: s.debug.without ?? [], chosen: { ...s.flat?.answer?.reading.chosen } });
  if (!names.length) return now();
  const before = now(), left = names[0] === 'none' ? [] : [...new Set(names)];
  if (names.length > 1 && names.includes('none')) usage('Use without none alone');
  const carries = left.filter(name => name === 'stars' || name === 'systems');
  if (carries.length) usage(`Every world hangs on ${carries.join(' and ')}, and so does the place where the eye stands. Leave out what stands on it instead`);
  if (left.length) s.debug.without = left;
  else delete s.debug.without;
  s.markDirty();
  const nothingOf = left.filter(name => name !== 'none' && !(name in before.chosen) && !before.without.includes(name));
  return { before, after: s.debug.without ?? [], ...nothingOf.length && { nothingOf } };
}

export function teleport(s: BareSession, steer: BareSteer, [x = NaN, y = 0, z = 0]: readonly number[]) {
  const at: [number, number, number] = [x, y, z], before = poseOf(s);
  if (!at.every(Number.isFinite)) usage('Use tp X Y Z');
  steer.halt();
  const { travel } = s, inSystem = !!travel?.stars.system;
  if (travel && inSystem) { steer.about = undefined; steer.walking = false; travel.put({ ...travel.place(), at }); }
  else { if (s.camera.mode !== 'fly') enterFlyFromOrbit(s.camera); s.camera.flyPos = at; s.camera.place = undefined; }
  s.markDirty();
  const now = travel && inSystem ? travel.place().at : s.camera.flyPos!, missedBy = Math.hypot(...now.map((v, i) => v - at[i]!));
  if (missedBy > 1e-6 * Math.max(1, Math.hypot(...at))) usage(`The eye is at ${now.join(', ')} and not where it was sent`);
  return { before, after: poseOf(s), at: now, unit: inSystem ? 'm from the middle of the system' : 'units of the galaxy' };
}

export function speed(steer: BareSteer, text: string | undefined) {
  const { pace } = steer, before = pace.speedMs(), [least, most] = pace.rangeMs();
  if (text === undefined) return { speedMs: before, leastMs: least, mostMs: most };
  const wanted = Number(text);
  if (!(wanted > 0)) usage('Give the speed as a number of times the present one');
  pace.faster(Math.log(wanted));
  const after = pace.speedMs();
  if (after === before && wanted !== 1) usage(`The speed stays at ${before} m/s: it goes from ${least} to ${most}`);
  return { beforeMs: before, afterMs: after, times: after / before };
}

const reopen = (what: string, opening = '--seed 17 --change imagined=1,peoples=1') => usage(`${what} makes another universe, and this page has one for as long as it is open. Open a visit with it: open ${opening}`);
const OPENING: ReadonlySet<string> = new Set([...KINDS, ...LAW_KEYS]);
export function seed(s: BareSession, value: string | undefined) {
  if (value !== undefined) reopen('Another seed');
  const { system, star } = s.travel?.stars ?? {};
  return { universe: s.obs.universeSeed ?? USUAL_UNIVERSE, galaxy: s.params.seed, star: star?.seed ?? null, system: system?.spec.seed ?? null, settings: commonIn(s.obs) };
}

export function debug(s: BareSession, on: string | undefined) {
  const now = () => ({ view: selectedView(s), axes: s.debug.showAxesAndDustBox, fill: s.debug.fillCells });
  if (on === undefined) return now();
  if (on !== 'on' && on !== 'off') usage('Use debug on or debug off');
  const before = now();
  selectView(s, on === 'on' ? 'volume' : 'bare');
  s.debug.showAxesAndDustBox = on === 'on';
  if (on === 'off') delete s.debug.overlays;
  s.debug.fillCells = false;
  s.markDirty();
  return { before, after: now() };
}

export async function orbit(s: BareSession, steer: BareSteer, waits: Waits, body: string, within: number) {
  if (body) return goToPlace(s, steer, waits, [body], within);
  const before = steer.mode;
  await steer.act('orbit');
  if (!await until(s, waits, () => !steer.flying && steer.mode === 'orbit', within * 1000)) usage(`Not on an orbit after ${within} s. Give a longer --within`);
  return { before, after: steer.mode, about: steer.about || (s.travel ? 'the whole system' : 'the galaxy') };
}
export async function walk(s: BareSession, steer: BareSteer, waits: Waits, within: number) {
  if (steer.walking) return { walking: true, changed: false, body: s.travel?.target };
  await goToPlace(s, steer, waits, ['land'], within);
  return { walking: steer.walking, changed: true, body: s.travel?.target };
}

interface Setting {
  readonly unit: string;
  readonly range?: readonly [number, number];
  readonly mode?: BareSession['camera']['mode'];
  read(s: BareSession): number | boolean;
  write(s: BareSession, value: number | boolean): void;
}
const flag = (read: Setting['read'], write: (s: BareSession, on: boolean) => void): Setting => ({ unit: 'true or false', read, write: (s, v) => { write(s, v === true); } });
const SETTINGS: Readonly<Record<string, Setting>> = {
  // source: engine/render/camera/flight/state.ts, a picture as narrow as a telescope's to one as wide as a fish's eye
  'camera.fovYDeg': { unit: 'degrees', mode: 'fly', range: [0.001, 170], read: s => s.camera.fovYDeg ?? 55, write: (s, v) => { s.camera.fovYDeg = Number(v); } },
  'camera.zoom': { unit: 'times', mode: 'orbit', range: [1e-6, 1e12], read: s => s.camera.zoom, write: (s, v) => { s.camera.zoom = Number(v); } },
  uncapped: flag(s => s.uncapped, (s, on) => { s.uncapped = on; }),
  axes: flag(s => s.debug.showAxesAndDustBox, (s, on) => { s.debug.showAxesAndDustBox = on; }),
  allFar: flag(s => s.debug.allFar ?? false, (s, on) => { s.debug.allFar = on; }),
  fill: flag(s => s.debug.fillCells ?? false, (s, on) => { s.debug.fillCells = on; }),
};
const settingsNow = (s: BareSession) => Object.fromEntries(Object.entries(SETTINGS).map(([id, { unit, range, read }]) => [id, { value: read(s), unit, ...range && { range } }]));

export function set(s: BareSession, steer: BareSteer, path: string, text: string) {
  if (/seed$|^causes\./.test(path)) reopen(path);
  if (OPENING.has(path) || /^(cosmos|galaxy-design)\./.test(path)) reopen(path, `--seed ${seedOf(s.obs)} --change ${path}=${text || 'VALUE'}`);
  const setting = SETTINGS[path] ?? usage(`Unknown setting ${path}. Try ${nearest(path, Object.keys(SETTINGS))}: there are ${Object.keys(SETTINGS).join(', ')}. The clock is set with time, the view with view`);
  const before = setting.read(s), value = typeof before === 'boolean' ? text === 'true' ? true : text === 'false' ? false : usage('Give true or false') : text.trim() && Number.isFinite(Number(text)) ? Number(text) : usage(`Give a number of ${setting.unit}`);
  if (setting.range && (Number(value) < setting.range[0] || Number(value) > setting.range[1])) usage(`Use ${setting.range.join(' to ')} ${setting.unit}`);
  if (setting.mode && setting.mode !== s.camera.mode) usage(`Use ${path} in ${setting.mode} mode, or use lens to change the view here`);
  if (setting.mode && s.camera.sensorShortMm && s.camera.focalLength_mm) usage('Use lens to change the view when a lens is fitted');
  steer.halt();
  setting.write(s, value);
  s.markDirty();
  if (setting.read(s) !== value) usage(`The page kept ${path} at ${String(setting.read(s))}`);
  return { path, before, after: value, unit: setting.unit };
}

export const read = (s: BareSession, root: object, path: string | undefined) => path === undefined ? { fields: Object.keys(root), settings: settingsNow(s) } : field(root, path);
export const check = (root: object, condition: string) => testCondition(root, condition);
