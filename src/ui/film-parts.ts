/** Cameras, lenses, films and prints: what fits what, and putting it in. */
import { prepareFilmStock } from '../engine/film/parameters';
import { compile, currentGraph, graph, library, type Device, type Stage, type Tap } from '../engine/camera/graph/observe';
import { hardware } from '../engine/camera/graph/hardware';
import { DEFAULT_LOOK, LOOKS, lookFor } from '../engine/camera/graph/looks';
import { releaseFor } from '../engine/camera/graph/press';
import { optics } from '../engine/camera/optical-zoom';
import { imaxFilms } from '../../data/devices/imax';
import { neededLens } from '../engine/film/camera';
import { filmDevice, trackedSeconds, type FilmId } from '../engine/film/device';
import { catalogue, check, filmName, item, rigId, rigOf, swap, type Slot } from '../engine/film/rig';
import { SURVEY_PRESETS } from '../makers/galaxy/spectra';
import { shutter } from '../engine/camera/observe/exposure';
import { instrumentFor } from '../engine/camera/camera-state';
import type { RendererSession } from '../session/renderer-session';
import { choices, films } from './device-picker';

const names = new Map<string, string>(Object.entries(films).map(([name, id]) => [id, name]));
for (const d of [...library, ...imaxFilms]) if ('film' in d) names.set(d.film, d.name);
const plain = (name: string) => name.replace(/ \(estimated\)$/, '');
export const deviceName = (id: FilmId) => names.get(id) ?? filmName(id);
/** Was the film's own data measured, or read off charts and guesses? */
export const estimated = (id: FilmId) => deviceName(id).endsWith('(estimated)');
const current = (s: RendererSession) => s.obs.filmDevice as FilmId;
export const onFilm = (s: RendererSession) => !!s.obs.filmDevice && s.obs.filmDevice !== 'telescope';

/** A new body is a new camera. A lens, film or print keeps the exposure, held to what the lens can do. */
export function useFilm(s: RendererSession, id: FilmId) {
  s.renderer.askFor?.('film');
  const o = s.obs, before = onFilm(s) ? rigOf(current(s)) : undefined, next = rigOf(id);
  if (!before || before.body !== next.body) { compile(graph({ name: deviceName(id), film: id })).install(s); return; }
  o.filmDevice = id;
  if (before.lens !== next.lens || before.body !== next.body) s.camera.filmFocalMm = neededLens(s.camera, id, o.filmPresentation);
  if (before.stock !== next.stock) o.filmFrameEdition = undefined;
  const { lens } = filmDevice(id), [lo, hi] = lens.fRange!;
  o.filmAperture = lo === hi ? lo : Math.min(hi!, Math.max(lo!, o.filmAperture ?? lo!));
  if (before.lens !== next.lens && o.filmTracking && !(o.filmAutomatic ?? true)) o.filmSeconds = trackedSeconds(id);
  o.filmIndex = undefined;
}
export const SLOTS: [Slot, string][] = [['lens', 'Lens'], ['body', 'Body'], ['stock', 'Film'], ['reader', 'Print or scan']];
export interface Part { id: string; name: string; detail: string; inUse: boolean; /** What else must change with it. */ needs?: string; film?: FilmId }
/** The parts for one place in the camera, with the nearest camera that takes each. */
export function parts(s: RendererSession, slot: Slot): Part[] {
  const rig = rigOf(current(s));
  return catalogue().filter(i => i.slot === slot).map(i => {
    const r = swap(rig, slot, i.id), fix = r.blocked.length ? r.fix : undefined;
    const other = fix && (['body', 'lens', 'stock', 'reader'] as Slot[]).find(x => x !== slot && fix[x] !== rig[x]);
    return { id: i.id, name: i.name, detail: i.detail, inUse: rig[slot] === i.id, needs: other && fix ? item(other, fix[other]).name : undefined, film: r.blocked.length ? fix ? rigId(fix) : undefined : r.id };
  }).filter(p => p.film);
}
const fitting = new Map<FilmId, { film: FilmId; f: number }[]>();
/** The lenses that go on this body with this film as it is, the shortest first. */
export function lensesFor(s: RendererSession): { film: FilmId; f: number; inUse: boolean }[] {
  const id = current(s), rig = rigOf(id); let all = fitting.get(id);
  if (!all) fitting.set(id, all = catalogue().filter(i => i.slot === 'lens' && !check({ ...rig, lens: i.id }).some(x => !x.note)).map(i => ({ film: rigId({ ...rig, lens: i.id }), f: i.focal ?? 50 })).sort((a, b) => a.f - b.f));
  return all.map(x => ({ ...x, inUse: x.film === id }));
}
export const partName = (s: RendererSession, slot: Slot) => item(slot, rigOf(current(s))[slot]).name;
export const stockName = (id: FilmId) => item('stock', rigOf(id).stock).name;
export const prepare = (id: FilmId) => { void prepareFilmStock(id); };

export const deviceInUse = (s: RendererSession) => plain(currentGraph(s.obs).device.name);
/** A film by its own name, and with the camera it brings along where that is another than usual and the film's name does not say so already. */
function filmLine(id: FilmId) { const r = rigOf(id), film = item('stock', r.stock).name, body = item('body', r.body).name.replace(/ (·|\().*$/, ''); return r.body === rigOf('portra').body || film.split(' ')[0] === body.split(' ')[0] ? film : film + ' with ' + body; }
export function devices(s: RendererSession): { device: Device; name: string; group: 'Looks' | 'Telescopes' | 'Film' | 'Other'; inUse: boolean }[] {
  const now = currentGraph(s.obs).device;
  // Every film once, by its own name. The body, the lens and the print have rows of their own; the one in use stands for its film.
  const seen = new Set<string>(), stock = (d: Device) => 'film' in d ? rigOf(d.film).stock : '', mine = stock(now);
  return choices(s.obs.surveyPreset, now).filter(d => { const k = stock(d); if (!k) return true; if (seen.has(k) || k === mine && !('film' in d && 'film' in now && d.film === now.film)) return false; seen.add(k); return true; }).map(d => ({ device: d, name: 'film' in d ? filmLine(d.film) : d.name,
    group: 'film' in d ? 'Film' as const : d.ideal || d.press ? 'Looks' as const : d.survey.startsWith('custom') || d.view ? 'Other' as const : 'Telescopes' as const,
    inUse: d.name === now.name || ('film' in d && 'film' in now && d.film === now.film) }));
}
/** How many different filters a telescope's picture is made of. */
export const bandsOf = (d: Device) => 'film' in d ? 0 : new Set(SURVEY_PRESETS[d.survey as keyof typeof SURVEY_PRESETS]?.bandIds ?? []).size;
/** The bands a device brings: those of its own hardware where it has no survey's. */
export const bandsFor = (d: Device): readonly string[] => 'film' in d ? [] : d.instrument && d.instrument in hardware ? hardware[d.instrument as keyof typeof hardware] : SURVEY_PRESETS[d.survey as keyof typeof SURVEY_PRESETS]?.bandIds ?? [];
/** The visitor's own choice: from then on no scene changes it. */
export function useDevice(s: RendererSession, d: Device) { delete s.obs.ownCamera; if ('film' in d) useFilm(s, d.film); else compile(graph(d)).install(s); s.obs.lookChosen = true; }

/** No camera was chosen: every scene is seen in its own film or look. */
export const automatic = (s: RendererSession) => !s.obs.lookChosen && !onFilm(s);
/** Back to that, after a choice. */
export function useAutomatic(s: RendererSession) { useDevice(s, library.find(d => d.name === LOOKS[DEFAULT_LOOK].name)!); s.obs.lookChosen = undefined; s.markDirty(); }

// ---------------------------------------------------------------- the way of the light

export interface Step { id: Stage; tap: Tap; text: string; /** The light goes past it. */ past: boolean; controls: string[]; /** Lines that only tell. */ facts: [string, string][] }
/** Light from the scene to the picture, stage by stage. */
export function steps(s: RendererSession): Step[] {
  const o = s.obs, g = currentGraph(o), f = 'film' in g.device ? filmDevice(g.device.film) : null, hw = instrumentFor(o), lens = optics(s.camera, o), release = releaseFor(o), n = (v: number) => String(Number(v.toPrecision(3)));
  const text: Record<Stage, string> = {
    Scene: s.renderer.bodies ? 'Star system' : o.enableDeepField ? 'Galaxy, deep field' : 'Galaxy',
    Propagation: o.directRadiance ? 'Passed by' : o.enableLensing ? 'Lens' : 'Free space',
    Optics: f ? `${n(lens.focal)} mm, f/${f.reflection ? 8 : n(o.filmAperture ?? 1.8)}` : hw.lens && o.exposureProgram && !o.apertureDiameterM ? `${n(lens.focal)} mm` : hw.presetId === 'ideal_space' && o.exposureProgram && !o.apertureDiameterM ? 'Free pupil' : n(o.apertureDiameterM ?? hw.apertureDiameterM) + ' m',
    Filters: f ? 'Emulsion' : lookFor(o) ? 'Eye' : o.bandIds.map(id => id.split('.').at(-1)).join(' '),
    Exposure: f ? o.filmAutomatic ?? true ? 'Metered' : n(o.filmSeconds ?? 1 / 60) + ' s' : o.exposureProgram && o.exposureProgram !== 'M' ? PROGRAMS[o.exposureProgram] : `${o.stackCount ?? hw.stackCount} × ${n(o.exposureTimeSec ?? hw.exposureTimeSec)} s`,
    Medium: f ? f.stock.id.replace(/_/g, ' ') : hw.detectorType.toUpperCase(),
    Processing: release ? 'Press' : f ? f.reflection ? 'Dye transfer' : 'Negative' : o.halphaNarrowbandWeight ? 'Colours and Hα' : 'Colours',
    Display: release ? 'Standard range' : f ? 'Film reader' : lookFor(o)?.name ?? (o.tonemapMode === 'cinematic_asinh' ? 'Cinematic' : o.tonemapMode?.replace(/_/g, ' ') ?? (hw.presetId === 'ideal_space' ? 'Ideal' : 'Lupton')),
  };
  return g.nodes.map(p => ({ id: p.id, tap: p.tap, text: text[p.id], past: p.id === 'Propagation' && !!o.directRadiance, controls: p.controls as string[],
    facts: [...(p.id === 'Medium' && f ? [['Speed', 'ISO ' + f.stock.params.iso] as [string, string], ['Data', estimated(o.filmDevice as FilmId) ? 'Estimated' : 'Measured'] as [string, string]] : []), ...(release && p.presentation ? p.presentation.map(x => [x.name, ''] as [string, string]) : [])] }));
}
/** The one line of the graph that can be laid otherwise: light through what bends it, or straight to the optics. */
export function passBy(s: RendererSession, past: boolean) {
  const g = currentGraph(s.obs);
  g.nodes.find(n => n.id === 'Optics')!.source = past ? 'Scene' : 'Propagation';
  compile(g).route(s.obs);
}

// ---------------------------------------------------------------- how it exposes

export const PROGRAMS = { Auto: 'Auto', P: 'Program', Av: 'Aperture first', Tv: 'Shutter first', M: 'Manual', replay: 'As the survey did' } as const;
export type Program = keyof typeof PROGRAMS;
export function programs(s: RendererSession): { now: Program; all: Program[] } {
  const o = s.obs, film = onFilm(s) ? filmDevice(current(s)) : null, fixed = !!film && film.lens.fRange![0] === film.lens.fRange![1];
  const free = !film && ['ideal_space', 'alexa65'].includes(instrumentFor(o).presetId), replay = film ? !!o.surveyReplay : !o.exposureProgram;
  const now = replay ? 'replay' : !film ? (o.exposureProgram ?? 'M') as Program : o.filmAutomatic ?? true ? (o.filmProgram ?? (fixed ? 'Auto' : 'Tv')) as Program : 'M';
  return { now, all: [...(fixed || !film && !free ? ['Auto', 'M'] : ['Auto', 'P', 'Av', 'Tv', 'M']) as Program[], 'replay'] };
}
export function useProgram(s: RendererSession, m: Program) {
  const o = s.obs, film = onFilm(s) ? filmDevice(current(s)) : null, instrument = instrumentFor(o);
  o.surveyReplay = undefined;
  if (m === 'replay') {
    if (film) Object.assign(o, { filmAutomatic: false, filmProgram: undefined, filmTracking: true, filmSeconds: trackedSeconds(current(s)), filmAperture: film.lens.fRange![0], stackCount: 1, surveyReplay: true });
    else Object.assign(o, { exposureProgram: undefined, autoExposure: false, apertureDiameterM: undefined, iso: undefined, exposureTimeSec: undefined, gainEPerAdu: undefined,
      stackCount: o.surveyPreset === 'custom_bands' || o.surveyPreset === 'custom_lambda' ? undefined : SURVEY_PRESETS[o.surveyPreset].stackCount });
    return;
  }
  if (!film) {
    o.exposureProgram = m;
    if (m === 'M') o.exposureTimeSec = shutter(instrument, o.exposureTimeSec ?? instrument.exposureTimeSec);
    o.autoExposure = false;
    if (m === 'Auto') o.gainEPerAdu = o.iso = o.stackCount = undefined;
    if (m !== 'Av' && m !== 'M') o.apertureDiameterM = undefined;
    if (m !== 'Tv' && m !== 'M') o.exposureTimeSec = undefined;
    return;
  }
  o.filmAutomatic = m !== 'M';
  if (m === 'Auto') o.stackCount = undefined;
  o.filmProgram = m === 'M' ? undefined : m;
  if (m === 'Tv' && (o.filmSeconds ?? 0) > film.body.shutterS![1]!) o.filmSeconds = 1 / 60;
}
