import { prepareFilmStock } from '../photometric/film/parameters';
import { compile, graph, library } from '../graph/observe';
import { imaxFilms } from '../../data/devices/imax';
import { automaticSeconds, filmDevice, library as parts, presetDocuments, stockOptions, trackedSeconds, type FilmId, type FilmDevice, type Hardware } from '../photometric/film/device';
import { dyeBasis } from '../photometric/film/reader';
import { catalogue, filmName, item, rigId, rigName, rigOf, shutterRange, swap, type Item, type Rig, type Slot } from '../photometric/film/rig';
import type { RendererSession } from '../session/renderer-session';
import { films } from './device-picker';
import { element as el } from './fields';
import type { ViewerHistory } from './history';
import './film-bag.css';

type Tab = Slot | 'preset';
const tabs: [Tab, string][] = [['preset', 'Presets'], ['lens', 'Lens'], ['body', 'Camera'], ['stock', 'Film'], ['reader', 'Print / scan']];
const slotLabel: Record<Slot, string> = {lens: 'Lens', body: 'Camera', stock: 'Film', reader: 'Print / scan'};
const svgNS = 'http://www.w3.org/2000/svg';
const fixed = (n: number, p = 3) => Number(n.toPrecision(p));
const currentId = (session: RendererSession) => session.obs.filmDevice as FilmId;

// Named devices keep their library names. A preset is only a rig.
const presetNames = new Map<string, string>();
for (const [name, id] of Object.entries(films)) presetNames.set(id, name);
for (const d of [...library, ...imaxFilms]) if ('film' in d) presetNames.set(d.film, d.name);
// Catalogue stocks on the AE-1 are reached through the Film slot instead.
const presets = presetDocuments.filter(d => presetNames.has(d.id) && !Object.values(stockOptions).includes(d.id));
export const deviceName = (id: FilmId) => presetNames.get(id) ?? filmName(id);

// ---------------------------------------------------------------- search

interface Entry {tab: Tab; id: string; name: string; sub: string; hay: string; numbers: number[]; item?: Item}
let entries: Entry[] | undefined;
function index(): Entry[] {
  return entries ??= [
    ...presets.map(d => {
      const rig = rigOf(d.id as FilmId);
      const name = presetNames.get(d.id)!;
      return {tab: 'preset' as Tab, id: d.id, name, sub: rigName(rig), numbers: [],
        hay: (name + ' ' + rigName(rig) + ' preset ' + item('stock', rig.stock).tags.join(' ')).toLowerCase()};
    }),
    ...catalogue().map(i => ({tab: i.slot as Tab, id: i.id, name: i.name, sub: [i.maker, i.detail, i.era ? 'c. ' + i.era : ''].filter(Boolean).join(' · '),
      item: i, numbers: [i.iso, i.focal, i.era].filter((n): n is number => n !== undefined).map(n => fixed(n)),
      hay: [i.name, i.maker, i.detail, i.kind, ...i.tags, i.era, i.iso && 'iso' + fixed(i.iso), i.focal && i.focal + 'mm', slotLabel[i.slot]]
        .filter(Boolean).join(' ').toLowerCase()})),
  ];
}
function subsequence(word: string, text: string) {
  let j = 0;
  for (const c of text) if (c === word[j]) j++;
  return j === word.length;
}
// Every word must match somewhere. Prefix matches on the name rank first;
// numbers match ISO, focal length or era exactly; letters tolerate gaps.
export function findParts(query: string, tab?: Tab): Entry[] {
  const words = query.toLowerCase().replace(/ƒ\//g, 'f/').split(/\s+/).filter(Boolean);
  const pool = index().filter(e => !tab || e.tab === tab);
  if (!words.length) return tab === 'stock' ? [...pool].sort((a, b) => (a.item!.maker + a.name).localeCompare(b.item!.maker + b.name)) :
    tab === 'lens' ? [...pool].sort((a, b) => a.item!.focal! - b.item!.focal!) : pool;
  const scored: [number, Entry][] = [];
  for (const e of pool) {
    const name = e.name.toLowerCase();
    let total = 0;
    for (const raw of words) {
      const w = raw.replace(/^iso(?=\d)/, '').replace(/(?<=\d)mm$/, '');
      const n = Number(w);
      let s = 0;
      if (Number.isFinite(n) && /^\d/.test(w)) s = e.numbers.includes(n) ? 4 : e.hay.includes(w) ? 1 : 0;
      else if (name.startsWith(w)) s = 5;
      else if (new RegExp('\\b' + w.replace(/[^\w]/g, '\\$&')).test(name)) s = 4;
      else if (e.hay.includes(w)) s = 2;
      else if (w.length >= 3 && subsequence(w, name)) s = 1;
      if (!s) { total = 0; break; }
      total += s;
    }
    if (total) scored.push([total, e]);
  }
  return scored.sort((a, b) => b[0] - a[0]).map(([, e]) => e);
}

// ---------------------------------------------------------------- apply

// A body or preset change is a new camera: install it as the library does.
// Lens, film and print swaps keep the exposure, clamped to the new lens.
export function applyFilm(session: RendererSession, history: ViewerHistory, changed: () => void, id: FilmId) {
  const o = session.obs;
  const previous = o.filmDevice && o.filmDevice !== 'telescope' ? rigOf(o.filmDevice) : undefined;
  const next = rigOf(id);
  history.edit(() => {
    if (!previous || previous.body !== next.body) {
      compile(graph({name: deviceName(id), film: id})).install(session);
      return;
    }
    o.filmDevice = id;
    if (previous.lens !== next.lens) session.camera.filmFocalMm = undefined;
    if (previous.stock !== next.stock) o.filmFrameEdition = undefined;
    const {lens} = filmDevice(id);
    const [lo, hi] = lens.fRange!;
    o.filmAperture = lo === hi ? lo : Math.min(hi!, Math.max(lo!, o.filmAperture ?? lo!));
    if (previous.lens !== next.lens && o.filmTracking && !(o.filmAutomatic ?? true)) o.filmSeconds = trackedSeconds(id);
    o.filmIndex = undefined;
  });
  changed();
}

// ---------------------------------------------------------------- previews

// Low priority: one thumbnail at a time, only while the viewer is idle,
// dropped when the view or exposure changes. Thumbnails share a cache.
const cache = new Map<string, string>();
export const previewStats = {renders: 0, totalMs: 0, maxMs: 0, cpuMs: 0, cancelled: 0};
(globalThis as {__filmPreviews?: typeof previewStats}).__filmPreviews = previewStats;
class Previews {
  // Newest first: the rows the user just scrolled to or tapped.
  private queue = new Map<string, Set<HTMLImageElement>>();
  private running = false;
  private quietSince = 0;
  live = true;
  constructor(private session: RendererSession) {}
  key(id: string) {
    const {camera, obs, params} = this.session;
    const view = JSON.stringify(camera);
    return JSON.stringify([id, view, params.seed, this.session.paramsEpoch, obs.filmTracking, obs.filmCrop, obs.detectorFrame, obs.filmSkyMag,
      obs.filmTemperatureC, obs.filmDevelopmentMin, obs.filmAgeYears, obs.filmStorageC, obs.filmPocket,
      obs.filmDoseMRPerYear, obs.filmDust, obs.filmHair, obs.filmScratches, obs.filmLightPiping,
      obs.filmBackingFog, obs.filmPressureMarks, obs.filmFrameNumber,
      obs.filmShield, obs.filmPullSpeed, obs.filmDefects, obs.filmSpread, obs.filmPresentation,
      obs.filmFrameEdition, obs.filmLeak, obs.filmLeakStyle, obs.filmGrainPerExposure, obs.filmExposureIndex]);
  }
  request(id: string, img: HTMLImageElement) {
    const hit = cache.get(this.key(id));
    if (hit) return void (img.src = hit);
    const waiting = this.queue.get(id) ?? new Set();
    this.queue.delete(id);
    this.queue.set(id, waiting.add(img));
    void this.pump();
  }
  clear() { this.queue.clear(); }
  private idle() {
    const s = this.session;
    const busy = s.dirty || s.scriptedRafActive || s.interactiveScrub || !s.renderer.ready || document.hidden;
    const now = performance.now();
    if (busy) this.quietSince = now;
    // A readback is asynchronous. Give the next interactive submission
    // priority even when it cleared dirty before the preview pump woke up.
    return !busy && !s.renderer.isGpuQueueSaturated() && now - this.quietSince > 250;
  }
  private async pump() {
    if (this.running) return;
    this.running = true;
    let rendered = false;
    try {
      while (this.live && this.queue.size) {
        if (!this.idle()) { await new Promise(r => setTimeout(r, 120)); continue; }
        const [id, waiting] = [...this.queue].at(-1)!;
        this.queue.delete(id);
        const show = (url: string) => waiting.forEach(img => { img.src = url; });
        const key = this.key(id);
        if (cache.has(key)) { show(cache.get(key)!); continue; }
        if (![...waiting].some(img => img.isConnected)) continue;
        const {camera, obs, params} = this.session;
        const width = 160, height = Math.max(64, Math.round(width * camera.height / camera.width));
        const {lens, stock} = filmDevice(id as FilmId);
        const t0 = performance.now();
        const shot = await this.session.renderer.renderFilmPreview(params, {...camera, width, height}, {...obs, filmDevice: id as FilmId,
          filmFrameEdition: stock === filmDevice(currentId(this.session)).stock ? obs.filmFrameEdition : undefined,
          filmAutomatic: true, filmProgram: 'Auto', filmIndex: undefined, filmAperture: lens.fRange![0], surveyReplay: undefined,
          filmSeconds: automaticSeconds(id as FilmId)});
        const ms = performance.now() - t0;
        rendered = true;
        // An edit during the readback makes this frame stale.
        if (key !== this.key(id)) { previewStats.cancelled++; continue; }
        Object.assign(previewStats, {renders: previewStats.renders + 1, totalMs: previewStats.totalMs + ms,
          maxMs: Math.max(previewStats.maxMs, ms), cpuMs: previewStats.cpuMs + shot.cpuMs});
        const canvas = document.createElement('canvas');
        canvas.width = shot.width;
        canvas.height = shot.height;
        canvas.getContext('2d')!.putImageData(new ImageData(shot.pixels, shot.width, shot.height), 0, 0);
        const url = canvas.toDataURL('image/jpeg', .85);
        cache.set(key, url);
        show(url);
        await new Promise(r => setTimeout(r, 30));
      }
    } catch (error) {
      if ((error as Error)?.name !== 'AbortError') console.warn('Film preview', error);
    } finally {
      this.running = false;
      // Restore the viewer's own buffers while it is still idle.
      if (rendered) this.session.markDirty();
    }
  }
}

// ---------------------------------------------------------------- cards

function svg(width: number, height: number, cls: string) {
  const s = document.createElementNS(svgNS, 'svg');
  s.setAttribute('viewBox', `0 0 ${width} ${height}`);
  s.setAttribute('class', cls);
  return s;
}
function plot(rows: number[][], columns: number[], colours: string[], label: string, x0?: number, x1?: number) {
  const s = svg(200, 96, 'fb-plot');
  s.setAttribute('role', 'img');
  s.setAttribute('aria-label', label);
  const xs = rows.map(r => r[0]!), ys = rows.flatMap(r => columns.map(c => r[c]!));
  const lo = x0 ?? Math.min(...xs), hi = x1 ?? Math.max(...xs), yl = Math.min(0, ...ys), yh = Math.max(...ys);
  const px = (x: number) => 6 + 188 * (x - lo) / (hi - lo || 1), py = (y: number) => 86 - 78 * (y - yl) / (yh - yl || 1);
  const axis = document.createElementNS(svgNS, 'path');
  axis.setAttribute('d', 'M6 8V86H194');
  axis.setAttribute('class', 'axis');
  s.append(axis);
  columns.forEach((c, k) => {
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', rows.map((r, i) => (i ? 'L' : 'M') + px(r[0]!).toFixed(1) + ' ' + py(r[c]!).toFixed(1)).join(''));
    path.setAttribute('stroke', colours[k]!);
    s.append(path);
  });
  const caption = el('figcaption', '', label);
  const figure = el('figure', 'fb-figure');
  figure.append(s, caption);
  return figure;
}
const channels = (n: number) => n === 1 ? ['#ddd'] : ['#ff6a5c', '#6fdc6f', '#6aa8ff'];

// Wyman, Sloan & Shirley (2013) multi-lobe fit to the CIE 1931 observer.
function cie(nm: number) {
  const g = (m: number, a: number, b: number) => Math.exp(-.5 * ((nm - m) / (nm < m ? a : b)) ** 2);
  return [1.056*g(599.8,37.9,31) + .362*g(442,16,26.7) - .065*g(501.1,20.4,26.2),
    .821*g(568.8,46.9,40.5) + .286*g(530.9,16.3,31.1), 1.217*g(437,11.8,36) + .681*g(459,26,13.8)];
}
// One unit of each dye over an equal-energy white, as sRGB.
function dyeSwatch(rows: number[][], column: number) {
  const xyz = [0, 0, 0], white = [0, 0, 0];
  rows.forEach((r, i) => {
    const t = 10 ** -r[column]!, c = cie(400 + 10*i);
    for (let k = 0; k < 3; k++) { xyz[k]! += t*c[k]!; white[k]! += c[k]!; }
  });
  const [x, y, z] = xyz.map(v => v / white[1]!) as [number, number, number];
  const rgb = [3.2406*x - 1.5372*y - .4986*z, -.9689*x + 1.8758*y + .0415*z, .0557*x - .2040*y + 1.0570*z];
  const enc = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v <= .0031308 ? 12.92*v : 1.055*v**(1/2.4) - .055)));
  return `rgb(${rgb.map(enc).join(',')})`;
}
function grain(device: FilmDevice) {
  const canvas = el('canvas', 'fb-grain');
  canvas.width = 120;
  canvas.height = 48;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(120, 48);
  const rms = device.stock.params.rms;
  let seed = 9;
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  // σD = RMS/1000 at a 48 µm aperture and D = 1, one sample per pixel. Contrast ×4.
  for (let i = 0; i < 120*48; i++) {
    const n = Math.sqrt(-2*Math.log(rand() + 1e-12)) * Math.cos(2*Math.PI*rand());
    for (let c = 0; c < 3; c++) {
      const d = 4 * n * rms[device.mono ? 0 : c]! / 1000;
      img.data[4*i + c] = 140 * 10 ** -d;
    }
    img.data[4*i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const figure = el('figure', 'fb-figure');
  figure.append(canvas, el('figcaption', '', 'Grain · RMS ' + rms.map(r => fixed(r, 2)).filter((v, i, a) => !device.mono || i === 0 || v !== a[0]).join('/') + ' · 48 µm · contrast ×4'));
  return figure;
}

function stockCard(id: string) {
  const device = filmDevice(rigId({...rigOf('portra'), ...(item('stock', id).kind?.includes('instant') ? rigOf('instant') : {}), stock: id}));
  const {stock, mono} = device;
  const card = el('div', 'fb-card');
  card.append(plot(stock.hd, mono ? [1] : [1, 2, 3], channels(mono ? 1 : 3), 'Characteristic curve · density vs log H'));
  const sens = stock.logSensitivity.map(c => c);
  const xs = sens.flat().map(r => r[0]!);
  const sensFigure = el('figure', 'fb-figure');
  const s = plot(sens[0]!, [1], channels(sens.length).slice(0, 1), '', Math.min(...xs), Math.max(...xs));
  // Overlay the other layers on the same axes.
  for (let k = 1; k < sens.length; k++) {
    const other = plot(sens[k]!, [1], [channels(3)[k]!], '', Math.min(...xs), Math.max(...xs)).querySelector('path:not(.axis)')!;
    s.querySelector('svg')!.append(other);
  }
  sensFigure.append(s.querySelector('svg')!, el('figcaption', '', `Spectral sensitivity · ${Math.min(...xs)}–${Math.max(...xs)} nm · log S`));
  card.append(sensFigure, grain(device));
  const dyes = !mono && !device.reflection ? dyeBasis(stock) : undefined;
  const swatches = el('figure', 'fb-figure fb-dyes');
  if (dyes) {
    for (const [k, name] of ['Cyan', 'Magenta', 'Yellow'].entries()) {
      const chip = el('span', 'fb-chip', name);
      chip.style.setProperty('--dye', dyeSwatch(dyes, k));
      swatches.append(chip);
    }
    swatches.append(el('figcaption', '', 'Dye colours · unit density, equal-energy white'));
  } else {
    swatches.append(el('figcaption', '', mono ? 'Silver image · no dyes' : 'Dye transfer · time and temperature set the colour'));
  }
  card.append(swatches);
  if (stock.source) card.append(el('p', 'fb-source', String(stock.source).slice(0, 220)));
  return card;
}
function lensCard(id: string, rig: Rig) {
  const lens = params(id), body = params(rig.body);
  const [w, h] = body.formatMm!;
  const fov = (d: number) => fixed(2 * Math.atan(d / (2 * lens.focalMm!)) * 180 / Math.PI, 3);
  const [lo, hi] = lens.fRange!;
  const rows: [string, string][] = [
    ['Focal length', lens.focalMm + ' mm'],
    ['Aperture', lo === hi ? 'ƒ/' + lo + ' fixed' : 'ƒ/' + lo + ' – ƒ/' + hi],
    ['T-stop wide open', 'T' + fixed(lo! / Math.sqrt(lens.transmission!), 2)],
    ['Blades', lens.blades ? lens.blades + ' (stars show ' + (lens.blades % 2 ? 2*lens.blades : lens.blades) + ' spikes)' : 'Circular pupil'],
    ['Field of view on ' + item('body', rig.body).name, fov(w!) + '° × ' + fov(h!) + '° · ' + fov(Math.hypot(w!, h!)) + '° diagonal'],
    ['Vignetting', lens.mechanicalEv ? '≈' + lens.mechanicalEv + ' EV mechanical at full aperture' : 'None modelled'],
    ['Flare', lens.reflectance ? fixed(lens.reflectance * 100, 2) + '% veiling reflection' : 'No ghosts modelled'],
  ];
  return table(rows);
}
function bodyCard(id: string) {
  const body = params(id);
  const [w, h] = body.formatMm!;
  return table([
    ['Format', fixed(w!) + ' × ' + fixed(h!) + ' mm'],
    ['Crop vs 35 mm', '×' + fixed(Math.hypot(36, 24) / Math.hypot(w!, h!), 2)],
    ['Shutter', shutterRange(body.shutterS!) + (body.bulb ? ' · Bulb' : '')],
    ['Meter', body.meterEv ? 'EV ' + body.meterEv.join(' to ') : 'Built-in automatic'],
  ]);
}
// Read parameters straight from the part, not from a rig that might not compile.
const params = (id: string) => (parts.find(p => p.id === id) as Hardware).params!;
function table(rows: [string, string][]) {
  const dl = el('dl', 'fb-card fb-specs');
  for (const [k, v] of rows) dl.append(el('dt', '', k), el('dd', '', v));
  return dl;
}
export function card(slot: Slot, id: string, rig: Rig) {
  if (slot === 'stock') return stockCard(id);
  if (slot === 'lens') return lensCard(id, rig);
  if (slot === 'body') return bodyCard(id);
  const m = item('reader', id);
  return table([['Route', m.detail]]);
}

// ---------------------------------------------------------------- glyphs

function glyph(slot: Slot, rig: Rig) {
  const s = svg(48, 32, 'fb-glyph');
  const path = (d: string, cls = '') => {
    const p = document.createElementNS(svgNS, 'path');
    p.setAttribute('d', d);
    if (cls) p.setAttribute('class', cls);
    s.append(p);
  };
  if (slot === 'lens') {
    const blades = params(rig.lens).blades || 0;
    path('M24 3a13 13 0 1 0 .01 0');
    if (blades) path(Array.from({length: blades}, (_, i) => {
      const a = 2*Math.PI*i/blades - Math.PI/2;
      return (i ? 'L' : 'M') + (24 + 7*Math.cos(a)).toFixed(1) + ' ' + (16 + 7*Math.sin(a)).toFixed(1);
    }).join('') + 'Z', 'fill');
    else path('M24 9a7 7 0 1 0 .01 0', 'fill');
  } else if (slot === 'body') {
    const [w, h] = params(rig.body).formatMm!;
    const k = 26 / Math.max(w!, h!);
    path(`M${24 - w!*k/2} ${16 - h!*k/2}h${w!*k}v${h!*k}h${-w!*k}Z`);
    path('M11 12h26v16H11Z', 'ghost');
  } else if (slot === 'stock') {
    path('M9 7h24v20H9ZM33 11h6v12h-6M13 4h16v3M13 27v3h16v-3');
    const t = document.createElementNS(svgNS, 'text');
    t.setAttribute('x', '21'); t.setAttribute('y', '20'); t.setAttribute('text-anchor', 'middle');
    t.textContent = String(fixed(item('stock', rig.stock).iso ?? 0));
    s.append(t);
  } else {
    path(rig.reader === 'print' ? 'M12 4h24v26H12ZM15 7h18v16H15Z' : 'M8 8h32v18H8ZM8 11h32M8 23h32');
  }
  return s;
}

// ---------------------------------------------------------------- chain strip

// Lens → Camera → Film → Print, each opening the bag on its own slot.
export function chainStrip(session: RendererSession, open: (slot: Slot) => void, live?: (id: FilmId, img: HTMLImageElement) => void) {
  const id = currentId(session);
  const rig = rigOf(id);
  const strip = el('div', 'fb-chain');
  strip.setAttribute('role', 'group');
  strip.ariaLabel = 'Film camera stages';
  for (const slot of ['lens', 'body', 'stock', 'reader'] as Slot[]) {
    const part = item(slot, rig[slot]);
    const b = el('button', 'fb-link');
    b.type = 'button';
    b.ariaLabel = slotLabel[slot] + ' · ' + part.name + ' · swap';
    b.dataset.slot = slot;
    const thumb = el('span', 'fb-thumb');
    if (slot === 'stock' && live) {
      const img = el('img');
      img.alt = '';
      live(id, img);
      thumb.append(img);
    } else thumb.append(glyph(slot, rig));
    b.append(thumb, el('small', '', slotLabel[slot]), el('b', '', part.name), el('span', '', slot === 'stock' ? part.detail.split(' · ').slice(0, 2).join(' · ') : slot === 'lens' ? part.detail.split(' · ').slice(0, 2).join(' · ') : slot === 'body' ? part.detail.split(' · ')[0]! : ''));
    b.onclick = () => open(slot);
    strip.append(b);
  }
  return strip;
}

// ---------------------------------------------------------------- the bag

export function openBag(session: RendererSession, history: ViewerHistory, changed: () => void, start: Tab = 'stock') {
  const dialog = el('dialog', 'observe film-bag');
  dialog.ariaLabel = 'Camera bag';
  document.body.append(dialog);
  const previews = new Previews(session);
  let tab: Tab = start;
  let focus: {tab: Tab; id: string} | undefined;
  const compare = new Set<string>();
  let comparing = false;
  const close = () => {
    previews.live = false;
    previews.clear();
    observer.disconnect();
    if (dialog.open) dialog.close();
    dialog.remove();
  };
  dialog.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const rows = [...list.querySelectorAll<HTMLButtonElement>('.fb-row')];
      const at = rows.indexOf(document.activeElement as HTMLButtonElement);
      const next = rows[Math.max(0, Math.min(rows.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)))];
      if (next) { e.preventDefault(); next.focus(); next.scrollIntoView({block: 'nearest'}); }
    }
  };
  dialog.oncancel = close;
  const header = el('div', 'og-header fb-header');
  const title = el('strong', '', 'Camera bag');
  const search = el('input', 'fb-search');
  search.type = 'search';
  search.placeholder = 'Search lenses, cameras, film, presets';
  search.ariaLabel = 'Search the camera bag';
  search.enterKeyHint = 'search';
  const done = el('button', '', 'Done');
  done.type = 'button';
  done.onclick = close;
  header.append(title, search, done);
  const chain = el('div', 'fb-chainbar');
  const tabbar = el('div', 'fb-tabs');
  tabbar.setAttribute('role', 'tablist');
  const compareBar = el('div', 'fb-compare');
  const list = el('div', 'fb-list');
  list.setAttribute('role', 'listbox');
  list.ariaLabel = 'Parts';
  const aside = el('aside', 'fb-aside');
  aside.ariaLive = 'polite';
  const main = el('div', 'fb-main');
  main.append(list, aside);
  dialog.append(header, chain, tabbar, compareBar, main);
  const observer = new IntersectionObserver(seen => {
    for (const s of seen) if (s.isIntersecting) {
      const img = s.target as HTMLImageElement;
      observer.unobserve(img);
      previews.request(img.dataset.film!, img);
    }
  }, {rootMargin: '80px'});

  const rig = () => rigOf(currentId(session));
  function apply(id: FilmId) {
    applyFilm(session, history, changed, id);
    previews.clear();
    render();
  }
  function stockRig(stock: string) {
    const r = swap(rig(), 'stock', stock);
    return (r.blocked.length ? r.fix ? rigId(r.fix) : undefined : r.id) as FilmId | undefined;
  }
  function preview(stockOrPreset: string, preset: boolean) {
    const img = el('img', 'fb-preview');
    img.alt = '';
    const film = preset ? stockOrPreset as FilmId : stockRig(stockOrPreset);
    if (!film) return img;
    img.dataset.film = film;
    observer.observe(img);
    return img;
  }
  function explain(e: Entry) {
    focus = {tab: e.tab, id: e.id};
    aside.replaceChildren();
    const current = rig();
    aside.append(el('small', '', e.tab === 'preset' ? 'Preset' : slotLabel[e.tab as Slot]), el('h3', '', e.name), el('p', 'fb-sub', e.sub));
    if (e.tab === 'preset') {
      aside.append(el('p', 'fb-note', 'Fills all four stages. Swap any of them afterwards.'));
      const use = el('button', 'fb-use', 'Use preset');
      use.type = 'button';
      use.onclick = () => apply(e.id as FilmId);
      aside.append(use, card('stock', rigOf(e.id as FilmId).stock, rigOf(e.id as FilmId)));
      return;
    }
    const slot = e.tab as Slot;
    const result = swap(current, slot, e.id);
    for (const issue of result.issues) aside.append(el('p', issue.note ? 'fb-note' : 'fb-issue', issue.message));
    if (result.blocked.length) {
      if (result.fix) {
        const changes = (Object.keys(result.fix) as Slot[]).filter(s => s !== slot && result.fix![s] !== current[s]);
        const fix = el('button', 'fb-use', 'Use nearest · ' + changes.map(s => slotLabel[s] + ': ' + item(s, result.fix![s]).name).join(', '));
        fix.type = 'button';
        fix.onclick = () => apply(rigId(result.fix!));
        aside.append(fix);
      } else aside.append(el('p', 'fb-note', 'No camera in the bag can use this yet.'));
    } else if (current[slot] !== e.id) {
      const use = el('button', 'fb-use', 'Use ' + e.name);
      use.type = 'button';
      use.onclick = () => apply(result.id);
      aside.append(use);
    }
    aside.append(card(slot, e.id, result.blocked.length ? current : result.rig));
  }
  function row(e: Entry) {
    const current = rig();
    const b = el('button', 'fb-row');
    b.type = 'button';
    b.setAttribute('role', 'option');
    b.dataset.id = e.id;
    let state = '', blocked = false;
    if (e.tab === 'preset') {
      state = currentId(session) === e.id ? 'In use' : '';
    } else {
      const slot = e.tab as Slot;
      const r = swap(current, slot, e.id);
      blocked = !!r.blocked.length;
      // Name the most significant part the nearest rig changes.
      const change = r.fix && (['body', 'lens', 'stock', 'reader'] as Slot[]).find(s => s !== slot && r.fix![s] !== current[s]);
      state = current[slot] === e.id ? 'In use' : blocked ? change ? 'Needs ' + item(change, r.fix![change]).name : 'No camera' : '';
    }
    const selected = state === 'In use';
    b.ariaSelected = String(selected);
    b.classList.toggle('active', selected);
    b.classList.toggle('blocked', blocked);
    if (comparing && compare.has(e.id)) b.classList.add('compared');
    const text = el('span', 'fb-text');
    text.append(el('b', '', e.name), el('span', '', e.tab === 'preset' ? e.sub : e.sub));
    if (e.tab === 'stock' || e.tab === 'preset') b.append(preview(e.id, e.tab === 'preset'));
    b.append(text, el('small', 'fb-state', state));
    b.onclick = () => {
      if (comparing && e.tab === 'stock') {
        if (compare.has(e.id)) compare.delete(e.id);
        else if (compare.size < 4) compare.add(e.id);
        render();
        return;
      }
      if (!blocked && !selected && e.tab !== 'preset') return apply(swap(current, e.tab as Slot, e.id).id);
      if (e.tab === 'preset' && !selected) return apply(e.id as FilmId);
      explain(e);
    };
    const prepare = () => {
      if (!blocked && !selected) prepareFilmStock(e.tab === 'preset' ? e.id as FilmId : swap(current, e.tab, e.id).id);
    };
    b.onpointerenter = prepare;
    b.onfocus = () => { prepare(); if (!blocked) explain(e); };
    return b;
  }
  function render() {
    const id = currentId(session);
    chain.replaceChildren(el('small', 'fb-name', deviceName(id)), chainStrip(session, slot => { tab = slot; search.value = ''; render(); },
      (film, img) => previews.request(film, img)));
    chain.querySelectorAll<HTMLElement>('.fb-link').forEach(b => b.classList.toggle('active', b.dataset.slot === tab));
    tabbar.replaceChildren(...tabs.map(([t, label]) => {
      const b = el('button', t === tab && !search.value ? 'active' : '', label);
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.ariaSelected = String(t === tab);
      b.onclick = () => { tab = t; search.value = ''; render(); };
      return b;
    }));
    if (tab === 'stock') {
      const toggle = el('button', comparing ? 'active' : '', comparing ? 'Done comparing' : 'Compare');
      toggle.type = 'button';
      toggle.onclick = () => { comparing = !comparing; if (!comparing) compare.clear(); render(); };
      tabbar.append(toggle);
    }
    observer.disconnect();
    compareBar.replaceChildren();
    compareBar.hidden = !comparing;
    if (comparing) {
      if (!compare.size) compareBar.append(el('p', 'fb-note', 'Tap up to four films to compare this frame through each.'));
      for (const stock of compare) {
        const f = el('figure', 'fb-figure');
        f.append(preview(stock, false), el('figcaption', '', item('stock', stock).name));
        compareBar.append(f);
      }
    }
    const query = search.value.trim();
    const found = findParts(query, query ? undefined : tab);
    list.replaceChildren();
    let group: Tab | undefined;
    for (const e of found.slice(0, query ? 60 : 200)) {
      if (query && e.tab !== group) {
        group = e.tab;
        list.append(el('h4', '', tabs.find(([t]) => t === group)![1]));
      }
      list.append(row(e));
    }
    if (!found.length) list.append(el('p', 'fb-note', 'Nothing in the bag matches “' + query + '”.'));
    const keep = focus && found.find(e => e.tab === focus!.tab && e.id === focus!.id);
    const first = keep ?? found.find(e => e.tab !== 'preset' && rig()[e.tab as Slot] === e.id) ?? found[0];
    if (first) explain(first);
    else aside.replaceChildren();
  }
  search.oninput = () => render();
  search.onkeydown = e => {
    if (e.key === 'Enter') list.querySelector<HTMLButtonElement>('.fb-row')?.click();
    if (e.key === 'ArrowDown') { e.preventDefault(); list.querySelector<HTMLButtonElement>('.fb-row')?.focus(); }
  };
  render();
  dialog.showModal();
  if (matchMedia('(pointer:fine)').matches) search.focus();
  return {dialog, close};
}
