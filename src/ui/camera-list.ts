/** The cameras one can choose, and the films that fit the one in use, each with the words it answers to. All of it is read from the data of the devices; no list is kept by hand. */
import type { Device } from '../engine/camera/graph/observe';
import { instrumentFor } from '../engine/camera/camera-state';
import { currentGraph } from '../engine/camera/graph/observe';
import { filmDevice, presetDocuments, type FilmId } from '../engine/film/device';
import { catalogue, check, item, rigId, rigOf, type Item } from '../engine/film/rig';
import { REGISTERED_BANDS, SURVEY_PRESETS } from '../makers/galaxy/spectra';
import { PHYSICAL_CAMERA_PRESETS } from '../engine/camera/camera-optics';
import { optics } from '../engine/camera/optical-zoom';
import type { RendererSession } from '../session/renderer-session';
import type { Engine } from './engine';
import type { Entry, Word } from './sift';
import { region } from './say';
import { metres, millimetres } from './camera-values';

const word = (of: string, ...names: string[]): Word[] => names.map(name => ({ id: name.toLowerCase(), name, of }));
/** Every word a camera or a film can answer to. The sorts are read from top to bottom. */
export const WORDS: readonly Word[] = [
  ...word('Kind', 'Film camera', 'Instant', 'Cinema', 'Digital', 'Telescope', 'Eye', 'Ideal', 'Film'),
  ...word('Where', 'In space', 'On the ground'),
  ...word('Light', 'Ultraviolet', 'Visible', 'Infrared', 'Far infrared'),
  ...word('Picture', 'Colour', 'Black and white', 'Negative', 'Slide'),
  ...word('Format', '35 mm', '120', '65 mm', 'Sheet', 'Plate'),
  ...word('Lens', 'Wide', 'Normal', 'Long', 'Fast'),
  ...word('Speed', 'Slow film', 'Medium film', 'Fast film'), ...word('Made for', 'Daylight', 'Tungsten'),
  ...word('Year', 'Before 1960', '1960s', '1970s', '1980s', '1990s', '2000s', 'Since 2010'),
  ...word('Mine', 'Mine', 'Favourite', 'Lately'),
];
const decade = (y: number | undefined) => y === undefined ? [] : [y < 1960 ? 'before 1960' : y >= 2010 ? 'since 2010' : Math.floor(y / 10) * 10 + 's'];
const FORMATS: [RegExp, string][] = [[/^135$/, '35 mm'], [/^120$/, '120'], [/^65$/, '65 mm'], [/sheet|4×5|8×10|20×24|40×80/, 'sheet'], [/plate/, 'plate']];
const format = (l: readonly string[] = []) => [...new Set(l.flatMap(f => FORMATS.filter(x => x[0].test(f)).map(x => x[1])))];
const plainName = (name: string) => name.replace(/ (·|\().*$/, '').replace(/ƒ\//g, 'F');
/** By the angle over the long side: over 60° wide, under 25° long. */
const lensWords = (focal: number, long: number, f: number) => { const a = 2 * Math.atan(long / 2 / focal) * 180 / Math.PI; return [a > 60 ? 'wide' : a < 25 ? 'long' : 'normal', ...f < 2.9 ? ['fast'] : []]; };
const inks = (i: Item) => [i.kind?.startsWith('B&W') ? 'black and white' : 'colour', ...i.kind === 'colour negative' ? ['negative'] : i.kind === 'slide' ? ['slide'] : []];

/** A document with this body in it: the camera as it is sold. */
let homes: Map<string, FilmId> | null = null;
function home(body: string): FilmId | undefined { if (!homes) { homes = new Map(); for (const d of presetDocuments) { const b = d.stages[1]!.part; if (!homes.has(b)) homes.set(b, d.id as FilmId); } homes.set('ae1', 'portra'); homes.set('sx70', 'instant'); } return homes.get(body); }
/** The film camera with the film that is in use, if that goes in; else with its own. */
function filmed(s: RendererSession, body: string, onFilm: boolean): FilmId | undefined {
  const own = home(body) ?? [...catalogue()].filter(i => i.slot === 'lens').map(i => rigId({ ...rigOf('portra'), body, lens: i.id })).find(id => !check(rigOf(id)).some(x => !x.note)); if (!own || !onFilm) return own;
  const mine = { ...rigOf(own), stock: rigOf(s.obs.filmDevice as FilmId).stock }; return check(mine).some(x => !x.note) ? own : rigId(mine);
}
export interface Choice extends Entry { /** What it is, for its sign until a small picture is there. */ kind: 'camera' | 'instant' | 'cine' | 'space' | 'ground' | 'eye' | 'ideal' | 'digital'; device?: Device }
/** What it sees, from the lights its picture is made of. */
function lights(ids: readonly string[]): string[] { return [...new Set(ids.map(id => REGISTERED_BANDS.find(b => b.id === id)?.effectiveWavelengthUm).filter((v): v is number => v !== undefined).map(v => region(v).toLowerCase()))]; }
const said = (l: string[]) => ['ultraviolet', 'visible', 'infrared', 'far infrared'].filter(x => l.includes(x)).map((x, i) => i ? x : x[0]!.toUpperCase() + x.slice(1)).join(' and ');

/** Every camera: film cameras by their body, telescopes and digital ones by the picture they make. */
export function cameras(e: Engine): Choice[] {
  const s = e.session, onFilm = e.film.onFilm(s), body = onFilm ? rigOf(s.obs.filmDevice as FilmId).body : '', now = currentGraph(s.obs).device, out: Choice[] = [];
  for (const b of catalogue().filter(i => i.slot === 'body')) {
    const id = filmed(s, b.id, onFilm); if (!id) continue; const { lens, body: B, cine, reflection } = filmDevice(id), instant = reflection || !!filmDevice(id).stock.instant, [f] = lens.fRange!, kind = instant ? 'instant' as const : cine ? 'cine' as const : 'camera' as const, sort = instant ? 'Instant' : cine ? 'Cinema' : 'Film cameras';
    out.push({ kind, device: { name: b.name, film: id }, words: [instant ? 'instant' : cine ? 'cinema' : 'film camera', 'visible', ...format(b.formats), ...lensWords(lens.focalMm!, Math.max(...B.formatMm!), f!), ...decade(b.era)], also: [b.name, b.maker, ...b.tags].join(' '),
      row: { id: 'camera-' + b.id, name: plainName(b.name) + (/original seals/.test(b.name) ? ', old seals' : /negatives/.test(b.name) ? ', negatives' : /550 pack/.test(b.name) ? ', pack film' : ''), group: sort, lead: [millimetres(lens.focalMm!) + ' F' + f, b.era].filter(Boolean).join(', '), lit: body === b.id, does: 'Choose' } });
  }
  for (const { device: d, name, inUse } of e.film.devices(s)) {
    // The bare instrument beside a survey of the same name makes the same picture.
    if ('film' in d || d.instrument && out.some(x => x.row.name === name)) continue;
    const hw = d.ideal && !d.press ? PHYSICAL_CAMERA_PRESETS.ideal_space : d.instrument ? PHYSICAL_CAMERA_PRESETS[d.instrument] : PHYSICAL_CAMERA_PRESETS[SURVEY_PRESETS[d.survey as keyof typeof SURVEY_PRESETS]?.camera ?? 'ideal_space'], custom = d.survey.startsWith('custom') && !d.instrument, eye = hw.presetId === 'human_eye' || d.look === 'eye', ideal = !eye && (hw.presetId === 'ideal_space' || !!d.ideal), space = hw.seeingFwhmArcsec === 0, digital = hw.presetId === 'alexa65';
    const seen = custom || ideal || eye ? ['visible'] : lights(e.film.bandsFor(d)), kind = eye ? 'eye' as const : ideal || custom ? 'ideal' as const : digital ? 'digital' as const : space ? 'space' as const : 'ground' as const;
    out.push({ kind, device: d, words: [eye ? 'eye' : ideal || custom ? 'ideal' : digital ? 'digital' : 'telescope', ...eye || ideal || custom || digital ? [] : [space ? 'in space' : 'on the ground'], ...seen, 'colour'], also: [name, hw.label, d.survey.replace(/_/g, ' '), d.press ? 'press' : '', custom ? 'own bands filters wavelength' : ''].join(' '),
      row: { id: 'camera-' + JSON.stringify(d.instrument ?? d.view ?? '') + name, name, group: custom ? 'Own bands' : eye || ideal ? 'Eye and ideal' : digital ? 'Digital' : space ? 'Telescopes in space' : 'Telescopes on the ground', lead: custom || ideal || eye ? undefined : digital ? millimetres(50) + ' F2.8' : [said(seen), metres(hw.apertureDiameterM)].filter(Boolean).join(', '), lit: inUse && !onFilm && ('view' in d ? d.view : undefined) === ('view' in now ? now.view : undefined), does: 'Choose', bands: e.film.bandsOf(d) } });
  }
  return out;
}
/** Every film that goes into the camera in use as it is. What does not fit is not offered. */
export function films(e: Engine): { film: FilmId; entry: Entry }[] {
  const s = e.session; if (!e.film.onFilm(s)) return []; const rig = rigOf(s.obs.filmDevice as FilmId), readers = catalogue().filter(i => i.slot === 'reader').map(i => i.id);
  return catalogue().filter(i => i.slot === 'stock').flatMap(i => {
    const film = [rig.reader, 'scan', 'print', ...readers].map(reader => ({ ...rig, stock: i.id, reader })).find(r => item('reader', r.reader) && !check(r).some(x => !x.note)); if (!film) return [];
    const iso = i.iso ?? 100; return [{ film: rigId(film), entry: { words: ['film', ...inks(i), ...iso < 125 ? ['slow film'] : iso < 500 ? ['medium film'] : ['fast film'], ...i.tags.some(t => t.startsWith('tungsten')) ? ['tungsten'] : ['daylight'], ...i.tags.some(t => t.startsWith('infrared')) ? ['infrared'] : [], ...format(i.formats), ...decade(i.era)], also: [i.maker, ...i.tags].join(' '),
      row: { id: 'film-' + i.id, name: i.name, group: i.kind?.startsWith('B&W') ? 'Black and white' : i.kind === 'slide' ? 'Slide' : 'Colour', lead: ['ISO ' + Number(iso.toPrecision(3)), i.era].filter(Boolean).join(', '), lit: rig.stock === i.id, does: 'Choose' } } }];
  });
}
/** How the present camera is called where there is room for one line. */
export const factsOf = (e: Engine) => { const s = e.session, hw = instrumentFor(s.obs), l = optics(s.camera, s.obs); return [e.film.deviceInUse(s), l.film ? '' : metres(hw.apertureDiameterM), millimetres(l.focal)].filter(Boolean).join(', '); };
