import bag from '../../../data/parts/bag.json';
import { filmDevice, library, presetDocuments, type FilmId, type Hardware, type Medium } from './device';
import { filmParameters } from './parameters';

// A film camera is four swappable stages. Named devices are only rigs with
// a short id; any other compatible rig compiles from a composed document.
export type Slot = 'lens' | 'body' | 'stock' | 'reader';
export type Rig = Record<Slot, string>;
export const slots: Slot[] = ['lens', 'body', 'stock', 'reader'];
const kinds: Record<Slot, string> = {lens: 'optics', body: 'exposure', stock: 'medium', reader: 'processing'};

export type Kind = 'colour negative' | 'slide' | 'B&W' | 'instant' | 'B&W instant';
export interface Item {
  slot: Slot;
  id: string;
  name: string;
  maker: string;
  detail: string;
  tags: string[];
  era?: number;
  iso?: number;
  kind?: Kind;
  focal?: number;
  mount?: string;
  formats?: string[];
  /** Body default for obs.filmGrainPerExposure: a cine camera pulls fresh
   *  emulsion into the gate every frame, so its grain changes per exposure.
   *  bag.json `grainPerExposure` overrides; the picker shows it as a toggle. */
  grainPerExposure?: boolean;
}
export interface Issue {slot: Slot; message: string; note?: boolean}

type Meta = {name?: string; maker?: string; era?: number; mount?: string; formats?: string[];
  format?: string; note?: string; stocks?: string[]; impls?: string[]; fixed?: boolean; grainPerExposure?: boolean};
const meta = (slot: Slot, id: string): Meta => {
  const table = {lens: bag.lenses, body: bag.bodies, stock: bag.stocks, reader: bag.readers}[slot];
  return (table as Record<string, Meta>)[id] ?? {};
};
const fixed = (n: number) => Number(n.toPrecision(3));

function makerOf(name: string, id: string) {
  const text = (name + ' ' + id.replaceAll('_', ' ')).toLowerCase();
  return bag.makers.find(([, ...keys]) => keys.some(k => text.includes(k!)))?.[0] ?? '';
}

function stockItem(part: Medium & {label?: string; holder?: string}): Item {
  const m = meta('stock', part.id);
  const name = m.name ?? part.label ?? part.id.replaceAll('_', ' ');
  const instant = part.impl === 'instant_diffusion_transfer';
  const mono = part.logSensitivity.length === 1;
  const kind: Kind = instant ? mono ? 'B&W instant' : 'instant' :
    part.impl === 'photochemical_reversal' ? 'slide' : part.impl === 'photochemical_bw' ? 'B&W' : 'colour negative';
  const cine = bag.cine.some(prefix => part.id.startsWith(prefix)) || part.id === 'cinestill';
  const tungsten = part.params.kelvin < 4500;
  const plate = part.holder === 'plate';
  const infrared = /\b(IR|EIR|HIE|infrared|Aerochrome)\b/i.test(name);
  const formats = m.formats ?? (instant ? ['integral'] : plate ? ['plate'] : cine ? ['135', '65'] : ['135']);
  const tags = [kind, mono ? 'black and white bw monochrome' : 'colour color', tungsten ? 'tungsten 3200K' : 'daylight 5500K',
    kind === 'slide' ? 'reversal transparency positive' : '', cine ? 'cine motion picture' : '', infrared ? 'infrared ir' : '',
    plate ? 'plate astro survey' : '', ...formats.map(f => f === '65' ? '65mm imax' : f === '135' ? '35mm 135' : f)];
  return {slot: 'stock', id: part.id, name, maker: m.maker ?? makerOf(name, part.id), era: m.era, iso: part.params.iso,
    kind, formats, tags: tags.filter(Boolean),
    detail: ['ISO ' + fixed(part.params.iso), kind, tungsten ? 'tungsten' : 'daylight', cine ? 'cine' : ''].filter(Boolean).join(' · ')};
}

function hardwareItem(slot: Slot, part: Hardware): Item {
  const m = meta(slot, part.id);
  const p = (part.params ?? {}) as NonNullable<Hardware['params']>;
  if (slot === 'lens') {
    const [lo, hi] = p.fRange!;
    const name = m.name ?? p.focalMm + ' mm ƒ/' + lo;
    return {slot, id: part.id, name, maker: m.maker ?? makerOf(name, part.id), era: m.era, focal: p.focalMm, mount: m.mount ?? 'any',
      tags: [p.focalMm + 'mm', p.focalMm! >= 300 ? 'telephoto telescope' : p.focalMm! <= 35 ? 'wide' : 'normal', m.mount ?? ''],
      detail: [p.focalMm + ' mm', lo === hi ? 'ƒ/' + lo + ' fixed' : 'ƒ/' + lo + '–' + hi, (p.blades || 'circular') + (p.blades ? ' blades' : '')].join(' · ')};
  }
  if (slot === 'body') {
    const name = m.name ?? part.id;
    const [w, h] = p.formatMm!;
    const formats = m.formats ?? ['135'];
    return {slot, id: part.id, name, maker: m.maker ?? makerOf(name, part.id), era: m.era, mount: m.mount ?? 'any', formats,
      grainPerExposure: m.grainPerExposure ?? part.impl === 'rotary_shutter',
      tags: [m.format ?? '', ...formats, part.impl === 'rotary_shutter' ? 'cine imax motion picture' : 'still', p.bulb ? 'bulb' : ''],
      detail: [m.format ?? '', fixed(w!) + '×' + fixed(h!) + ' mm', shutterRange(p.shutterS!) + (p.bulb ? ' + B' : '')].filter(Boolean).join(' · ')};
  }
  const name = m.name ?? part.id.replaceAll('_', ' ');
  return {slot, id: part.id, name, maker: '', tags: [part.impl === 'reflection_view' ? 'print instant' : 'scan lab', m.note ?? ''],
    detail: m.note ?? (m.stocks ? 'Calibrated for one stock' : 'Lab scan')};
}

export function shutterRange([fast, slow]: number[]) {
  const t = (s: number) => s >= 1 ? fixed(s) + ' s' : '1/' + Math.round(1/s);
  return t(fast!) + '–' + t(slow!);
}

let cached: Item[] | undefined;
// Read the live library so new stocks and parts appear without picker edits.
export function catalogue(): Item[] {
  return cached ??= library.flatMap(part => {
    const slot = slots.find(s => kinds[s] === part.kind);
    if (!slot) return [];
    return slot === 'stock' ? [stockItem(part as Medium)] : [hardwareItem(slot, part as Hardware)];
  });
}
let byId: Map<string, Item> | undefined;
export const item = (slot: Slot, id: string) => (byId ??= new Map(catalogue().map(i => [i.slot + ':' + i.id, i]))).get(slot + ':' + id)!;

export function rigOf(id: FilmId): Rig {
  const doc = presetDocuments.find(d => d.id === id);
  const parts = doc ? doc.stages.map(s => s.part) : /^rig:(.+)$/.exec(id)?.[1]!.split('.');
  if (!parts || parts.length < 4) throw Error('Unknown film device');
  return {lens: parts[0]!, body: parts[1]!, stock: parts[2]!, reader: parts[3]!};
}
export function grainPerExposure(id: FilmId, override?: boolean) {
  return override ?? item('body',rigOf(id).body).grainPerExposure ?? false;
}
// The first named document with these stages, else a composed key.
export function rigId(rig: Rig): FilmId {
  const preset = presetDocuments.find(d => slots.every((s, i) => d.stages[i]!.part === rig[s]));
  return (preset?.id ?? 'rig:' + slots.map(s => rig[s]).join('.')) as FilmId;
}
export const isPreset = (id: FilmId) => presetDocuments.some(d => d.id === id);

export function rigName(rig: Rig) {
  const r = item('reader', rig.reader);
  const reader = rig.reader === 'scan' || rig.reader === 'print' ? '' : ' · ' + r.name;
  return item('body', rig.body).name + ' · ' + item('lens', rig.lens).name + ' · ' + item('stock', rig.stock).name + reader;
}

const list = (names: string[]) => names.length < 3 ? names.join(' or ') : names.slice(0, -1).join(', ') + ' or ' + names.at(-1);

const clash = (lens: Item, body: Item) => lens.mount !== 'any' && body.mount !== 'any' && lens.mount !== body.mount;
const fits = (stock: Item, body: Item) => stock.formats!.filter(f => body.formats!.includes(f));

// Physical fit first: mount, film format, then the processing route.
export function rules(rig: Rig): Issue[] {
  const lens = item('lens', rig.lens), body = item('body', rig.body), stock = item('stock', rig.stock), reader = item('reader', rig.reader);
  if (!lens || !body || !stock || !reader) return slots.filter(s => !item(s, rig[s])).map(slot => ({slot, message: 'This part is not in the library.'}));
  const issues: Issue[] = [];
  if (clash(lens, body)) {
    const own = catalogue().filter(i => i.slot === 'lens' && i.mount === body.mount).map(i => i.name);
    const home = catalogue().find(i => i.slot === 'body' && i.mount === lens.mount && meta('body', i.id).fixed);
    issues.push({slot: 'lens', message: meta('body', rig.body).fixed ? `The ${body.name} has a built-in ${list(own)}.` :
      home ? `The ${lens.name} is built into the ${home.name} and cannot be removed.` :
      `${lens.name} has ${article(lens.mount!)} ${lens.mount} mount; the ${body.name} takes ${body.mount} lenses${own.length ? ' such as the ' + own[0] : ''}.`});
  }
  const formats = fits(stock, body);
  if (!formats.length) {
    const takes = catalogue().filter(i => i.slot === 'stock' && i.formats!.some(f => body.formats!.includes(f)));
    const kinds = [...new Set(takes.map(i => i.name.replace(/ ·.*$/, '')))].slice(0, 3);
    const instantStock = stock.kind === 'instant' || stock.kind === 'B&W instant';
    const bodies = catalogue().filter(i => i.slot === 'body' && i.formats!.some(f => stock.formats!.includes(f))).map(i => i.name);
    const instantBody = catalogue().some(i => i.slot === 'stock' && i.kind?.includes('instant') && i.formats!.some(f => body.formats!.includes(f)));
    const message = instantStock ? `${stock.name} is ${stock.formats![0]} instant film. It needs an instant camera such as the ${list(bodies.slice(0, 2))}.` :
      instantBody ? `The ${body.name} only takes ${list(body.formats!)} instant film; ${stock.name} is ${stock.formats!.includes('plate') ? 'a glass plate' : 'roll film'}.` :
      body.formats!.includes('65') ? `${stock.name} is not made as 65 mm motion-picture film. The ${body.name} takes cine stock such as ${list(kinds)}.` :
      stock.formats!.includes('plate') ? `${stock.name} is a glass plate. Use a body with a plate gate.` :
      bodies.length ? `${stock.name} does not fit the ${body.name}. It needs the ${list(bodies.slice(0, 2))}.` :
      `${stock.name} does not fit the ${body.name}.`;
    issues.push({slot: 'stock', message});
  } else if (stock.tags.includes('cine motion picture') && !body.tags.includes('cine imax motion picture') && rig.stock !== 'cinestill') {
    issues.push({slot: 'stock', note: true, message: 'Motion-picture stock respooled for a still camera.'});
  } else if (formats[0] === 'plate') {
    issues.push({slot: 'stock', note: true, message: 'Exposed in a 36×24 plate gate.'});
  }
  const m = meta('reader', rig.reader);
  const instant = stock.kind === 'instant' || stock.kind === 'B&W instant';
  if (instant !== (rig.reader === 'print')) {
    issues.push({slot: 'reader', message: instant ? `${stock.name} develops into its own print. Use the instant print.` :
      `Only instant film develops into its own print. Scan or print ${stock.name}.`});
  } else if (m.stocks && !m.stocks.includes(rig.stock)) {
    const fitted = m.stocks.map(id => item('stock', id)?.name ?? id);
    issues.push({slot: 'reader', message: `${reader.name} was fitted to ${list(fitted)} scans. Use the neutral scan for ${stock.name}.`});
  } else if (m.impls) {
    const part = library.find(p => p.id === rig.stock)!;
    if (!m.impls.includes(part.impl)) issues.push({slot: 'reader', message: `${reader.name} takes colour negatives; ${stock.name} is ${stock.kind === 'slide' ? 'a slide film' : stock.kind}.`});
  }
  return issues;
}
const article = (word: string) => /^[aefhilmnorsx]/i.test(word) ? 'an' : 'a';

const verdicts = new Map<string, Issue[]>();
// Rules, then a dry compile with a nominal exposure. A missing dye basis
// or curve surfaces here rather than inside the render loop.
export function check(rig: Rig): Issue[] {
  const id = rigId(rig);
  let issues = verdicts.get(id);
  if (issues) return issues;
  issues = rules(rig);
  if (!issues.some(i => !i.note)) {
    try {
      const {lens} = filmDevice(id);
      filmParameters({id, cdPerUnit: 1e-4, skyCd: 1e-3, seconds: 1/60, fNumber: lens.fRange![0]!, automatic: true,
        tracking: false, crop: 1, frame: 1}, 64, 48);
    } catch (error) {
      issues = [...issues, {slot: 'stock', message: 'This combination cannot be built: ' + (error as Error).message + '.'}];
    }
  }
  verdicts.set(id, issues);
  return issues;
}
export const valid = (rig: Rig) => !check(rig).some(i => !i.note);

// The cheapest valid rig that keeps the chosen part. Prefer changing the
// print route, then the lens, then the body, and keep the stock's character.
export function nearest(rig: Rig, keep: Slot): Rig | undefined {
  const all = catalogue();
  const options = (s: Slot) => s === keep ? [rig[s]] : all.filter(i => i.slot === s).map(i => i.id);
  const lens0 = item('lens', rig.lens), stock0 = item('stock', rig.stock);
  const cost = (r: Rig) => {
    let c = 0;
    if (r.reader !== rig.reader) c += .5 + (r.reader === 'scan' || r.reader === 'print' ? 0 : .3);
    if (r.lens !== rig.lens) c += 1 + Math.abs(Math.log((item('lens', r.lens).focal ?? 50)/(lens0?.focal ?? 50)));
    if (r.body !== rig.body) c += 1.5;
    if (r.stock !== rig.stock) {
      const s = item('stock', r.stock);
      c += 2 + .3*Math.abs(Math.log2((s.iso ?? 100)/(stock0?.iso ?? 100))) + (s.kind !== stock0?.kind ? 1.5 : 0) + (s.maker !== stock0?.maker ? .2 : 0);
    }
    return c;
  };
  const candidates: [number, Rig][] = [];
  // Skip mount and format clashes before building the remaining stages.
  for (const lens of options('lens')) for (const body of options('body')) {
    const L = item('lens', lens), B = item('body', body);
    if (L && B && clash(L, B)) continue;
    for (const stock of options('stock')) {
      const S = item('stock', stock);
      if (S && B && !fits(S, B).length) continue;
      for (const reader of options('reader')) {
        const r = {lens, body, stock, reader};
        if (!rules(r).some(i => !i.note)) candidates.push([cost(r), r]);
      }
    }
  }
  candidates.sort((a, b) => a[0] - b[0]);
  return candidates.find(([c, r]) => c > 0 && valid(r))?.[1];
}

// Replace one stage. An invalid result is returned with its reasons and
// the nearest valid rig; the caller decides whether to take the fix.
export function swap(rig: Rig, slot: Slot, id: string) {
  const next = {...rig, [slot]: id};
  const issues = check(next);
  const blocked = issues.filter(i => !i.note);
  return {rig: next, id: rigId(next), issues, blocked, fix: blocked.length ? nearest(next, slot) : undefined};
}

// URL boundary. Canonicalise composed keys, and repair a damaged or
// incompatible link to the nearest rig that keeps its film.
export function normaliseFilm(id: string): FilmId {
  if (isPreset(id as FilmId)) return id as FilmId;
  let rig: Rig;
  try {
    rig = rigOf(id as FilmId);
  } catch {
    return 'portra';
  }
  if (slots.every(s => item(s, rig[s])) && valid(rig)) return rigId(rig);
  if (!item('stock', rig.stock)) return 'portra';
  const home = {...rig, ...Object.fromEntries(slots.filter(s => !item(s, rig[s])).map(s => [s, rigOf('portra')[s]]))};
  return valid(home) ? rigId(home) : rigId(nearest(home, 'stock') ?? rigOf('portra'));
}
export const filmName = (id: FilmId) => isPreset(id) ? id.replaceAll('_', ' ') : rigName(rigOf(id));
