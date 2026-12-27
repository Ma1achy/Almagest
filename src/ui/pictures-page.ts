/** Kept pictures outside the album: the strip of the last ones, going back to one, and a picture that was dropped on the page. It comes with the engine. */
import { ANSWERED } from './universe-page';
import { spawn } from '../core/spawn';
import type { Answer } from '../names/picture/index';
import type { Ask, Reply } from '../names/picture/worker';
import { fromSaved, placeHash, type Missing, type PlaceRecord } from '../names/place';
import type { Design } from '../names/print/print';
import { clean } from './clean';
import { readPlace } from './album';
import type { Digicam } from './digicam';
import type { PageEngine as Engine } from './page-engine';
import type { SavedWorldView as SavedView } from '../session/world-face';
import { brackets, toDots } from './over';
import { type Frame, type Laid } from './paint';
import type { Picture, Row } from './rows';
import * as say from './say';
import { AMBER, BLACK, FAINT, GREEN, GREY, WHITE, fit, type Dots } from './screen';

/** A minute of the scene's clock: nearer than that, then and now are the same. */
const SAME = 60_000;
const LOST: Record<Missing, string> = { settings: 'settings', edits: 'edits', lens: 'lens', common: 'life and peoples', fraction: 'moment', world: 'version' };
/** What a cut picture has lost, in words. How common life is counts only where a visitor can set it. */
export const lostWords = (missing: readonly Missing[], set = ANSWERED.length > 0): string => { const l = missing.filter(x => x !== 'common' || set).map(x => LOST[x]); return l.length ? l.join(', ') + ' lost' : ''; };
export interface Dropped { image?: CanvasImageSource; share: number; found?: SavedView; lost?: string; /** Nothing in it, or it could not be read. */ none?: string }
export interface Reader { postMessage(m: Ask, t?: Transferable[]): void; onmessage: ((e: { data: Reply }) => void) | null; terminate?(): void }
/** What may be put on a picture that goes out, beside the text in its file: nothing, the place in its colours (a faint grain), dots in a strip under it, or a code that a phone's camera can follow. */
export const CODES: readonly [string, Design | 'hidden' | null][] = [['Off', null], ['Hidden', 'hidden'], ['Dots', 'edge'], ['QR', 'qr']];
export class PicturesPage {
  /** Place in CODES. */ code = 0;
  dropped: Dropped | null = null;
  /** The picture one is on the way to, and what the clock said before. */
  going: { picture: SavedView & Partial<Picture>; before: number } | null = null;
  /** One has arrived in the time of a picture: `before` is the way back to now. */
  arrived: { before: number; frame: boolean } | null = null;
  private turn = 0; private reader: Reader | null = null;
  constructor(private readonly m: Digicam, private readonly make: (failed: () => void) => Reader | null = failed => typeof Worker === 'undefined' ? null : spawn('pictures', () => new Worker(new URL('../names/picture/worker.ts', import.meta.url), { type: 'module' }), failed) as unknown as Reader) {}

  // ---------------------------------------------------------------- dropped

  /** Looks for a place in a picture file: written in it first, then hidden in its colours. */
  async drop(file: Blob): Promise<void> {
    const m = this.m, e = m.engine!, mine = ++this.turn, d: Dropped = this.dropped = { share: 0 }, there = () => mine === this.turn;
    this.stopReading(); m.closePage(); m.wake(); m.ring = false; m.told = null; m.touch();
    if (typeof createImageBitmap === 'function') void createImageBitmap(file, { resizeWidth: 236, resizeQuality: 'high' }).then(i => { if (there()) { d.image = i; m.touch(); } }, () => {});
    try {
      const place = await readPlace(file); if (!there()) return;
      if (place) d.found = place;
      else {
        const a = await this.read(await file.arrayBuffer(), s => { if (there()) { d.share = s; m.touch(); } }); if (!there()) return;
        if (a) { d.found = e.fromPlace(a.record); const gone = lostWords(a.missing); if (gone) d.lost = gone; }
        else d.none = 'No place in this picture';
      }
    } catch (x) { if (!there()) return; console.error(x); d.none = 'That picture did not open'; }
    this.stopReading(); d.share = 1; m.sound(d.found ? 'ok' : 'no'); m.touch();
  }
  private read(file: ArrayBuffer, share: (s: number) => void): Promise<Answer | null> {
    return new Promise((yes, no) => {
      const w = this.reader = this.make(() => no(new Error('The reader of pictures did not start'))); if (!w) { yes(null); return; }
      w.onmessage = ({ data }) => { if ('progress' in data) share(data.progress); else if ('answer' in data) yes(data.answer); else if ('error' in data) no(new Error(data.error)); };
      w.postMessage({ id: 1, do: 'read', file, effort: 1 }, [file]);
    });
  }
  private stopReading() { this.reader?.terminate?.(); this.reader = null; }
  shut() { this.turn++; this.stopReading(); this.dropped = null; this.m.touch(); }
  go() { const v = this.dropped?.found; if (!v) return; this.shut(); this.m.openPicture(v); }

  // ---------------------------------------------------------------- going out

  /** The record of a kept view, where one can be made. */
  private record(p: Picture): PlaceRecord | null { try { return fromSaved(p, p.scene?.split('/')[0] ?? this.m.engine!.session.activeScenario.id); } catch { return null; } }
  /** A picture as it leaves: without its name and date, and with the code that was asked for. `copied`: a clipboard drops the file's text, so there the place goes into the colours too. */
  async outgoing(p: Picture, copied = false): Promise<{ file: Blob; sure: boolean }> {
    const m = this.m, c = await clean(p.file!, m.placeInside), r = m.placeInside ? this.record(p) : null, code = CODES[this.code]![1]; if (!r || !code && !copied) return c;
    const design = code === 'hidden' ? null : code, how = { record: r, hidden: copied || code === 'hidden', ...design ? { print: { design, name: p.name, base: globalThis.location?.href.split('#')[0] ?? '' } } : {} };
    try { const b = await this.dress(await c.file.arrayBuffer(), how); if (b) return { file: new Blob([b], { type: 'image/png' }), sure: c.sure }; } catch (e) { console.error(e); }
    // Without the code that was asked for it does not go out as if it had one.
    if (design) throw new Error('The code could not be put on the picture'); return c;
  }
  private dress(file: ArrayBuffer, how: Extract<Ask, { do: 'dress' }>['how']): Promise<ArrayBuffer | null> {
    return new Promise((yes, no) => {
      const w = this.make(() => no(new Error('The worker for pictures did not start'))); if (!w) { yes(null); return; }
      w.onmessage = ({ data }) => { w.terminate?.(); if ('file' in data) yes(data.file); else no(new Error('error' in data ? data.error : 'No picture came back')); };
      w.postMessage({ id: 1, do: 'dress', file, how }, [file]);
    });
  }
  /** Lines of the share page that the first screen does not need. */
  shareRows(p: Picture): Row[] {
    const m = this.m, step = (d: number) => { this.code = (this.code + d + CODES.length) % CODES.length; m.sound('detent'); m.touch(); };
    return [...m.placeInside && p.file ? [{ id: 'code', name: 'Code on it', text: CODES[this.code]![0], step: (d: number) => step(d < 0 ? -1 : 1), run: () => step(1), does: 'Change' }] : [], ...m.out.copyView ? [{ id: 'short-link', name: 'View link', text: 'With settings', run: () => { m.heard(this.shortLink(p), 'Not copied'); }, does: 'Copy' }] : []];
  }
  async shortLink(p: Picture) {
    let hash: string | null = null; try { const r = this.record(p); hash = r && placeHash(r); } catch { /* a place that cannot be told so shortly */ }
    const ok = !!hash && await this.m.out.copyView!(hash); this.m.sound(ok ? 'ok' : 'no'); this.m.tell(ok ? 'Link copied' : hash ? 'Not copied' : 'View too large to share', ok ? 'green' : 'amber'); this.m.touch();
  }

  // ---------------------------------------------------------------- then or now

  /** Whether a picture was taken at another time of its system than it is now. */
  otherTime(p: SavedView) { const e = this.m.engine!; return !!p.system && Math.abs(e.unixOf(p.moment) - e.unix()) > SAME; }
  whenRows(p: Picture): Row[] {
    const e = this.m.engine!, line = (id: string, name: string, ms: number, v: SavedView): Row => ({ id, name, text: say.brief(ms), run: () => this.m.openPicture(v), does: 'Go' });
    return [line('then', 'Then', e.unixOf(p.moment), p), line('now', 'Now', e.unix(), this.now(p))];
  }
  /** The same place at the present moment of the scene's clock. */
  now(p: Picture): Picture { return { ...p, moment: String(this.m.engine!.session.clock.now) }; }
  /** Called when a kept place was opened: a flight, or there at once. */
  left(p: SavedView, before: number) { this.going = { picture: p, before }; this.arrived = null; this.tick(); }
  /** Only what belongs to it is shown: the way there, what was dropped, or the moment one came back to. */
  get alone() { return !!(this.dropped || this.going || this.arrived && !this.m.page && !this.m.measure && !this.m.engine?.mapped); }
  /** With every step of the clock: the flight is over. */
  tick() {
    const g = this.going; if (!g || this.m.engine!.trip) return;
    this.going = null;
    if (g.picture.system && Math.abs(this.m.engine!.unix() - g.before) > SAME) { this.arrived = { before: g.before, frame: true }; this.m.later('frame', 1400, () => { if (this.arrived) this.arrived.frame = false; }); this.m.later('arrived', 12000, () => { this.arrived = null; }); }
    this.m.touch();
  }
  toNow() { const a = this.arrived; if (!a) return; this.arrived = null; this.m.sound('ok'); this.m.engine!.toDate(a.before); }

  // ---------------------------------------------------------------- drawing

  draw(d: Dots, e: Engine, f: Frame, laid: Laid) {
    if (this.dropped) this.drawDropped(d, this.dropped, laid);
    else if (this.going && e.trip) this.drawGoing(d, this.going.picture, e);
    else if (this.arrived?.frame && !e.mapped) { const w = Math.round(d.w * .6), h = Math.round(d.h * .6); d.frame(Math.round((d.w - w) / 2), Math.round((d.h - h) / 2), w, h, WHITE); }
    if (this.m.page?.id === 'strip') this.drawStrip(d, f, laid);
  }
  private drawDropped(d: Dots, x: Dropped, laid: Laid) {
    const small = d.w < 330, w = small ? 92 : 118, h = Math.round(w * .625), X = small ? 10 : Math.round(d.w * .36), Y = Math.max(20, Math.round(d.h * .36)), tx = X + w + 7, most = d.w - tx - 4;
    d.rect(X, Y, w, h, BLACK); if (x.image) d.insets.push({ image: x.image, x: X + 1, y: Y + 1, w: w - 2, h: h - 2 });
    d.frame(X, Y, w, h, x.found || x.none ? WHITE : GREEN);
    if (x.none) { d.text(fit(x.none, most), tx, Y + 2); return; }
    if (!x.found) { d.text(Math.round(x.share * 100) + ' %', tx, Y + 2); return; }
    let y = Y + 2; const line = (t: string, c: number) => { if (t) { d.text(fit(t, most), tx, y, c); y += 13; } }, v = x.found, e = this.m.engine!, where = e.whereOf(v);
    line(v.name || where, GREEN); if (v.name && where !== v.name) line(where, WHITE); if (v.system) line(say.brief(e.unixOf(v.moment)), WHITE); if (x.lost) line(x.lost[0]!.toUpperCase() + x.lost.slice(1), AMBER);
    y += 6; d.icon('tri-set', tx, y + 1, GREEN); d.text('Go', tx + 8, y, GREEN); laid.zones.push({ id: 'dropped-go', label: 'Go to this picture', x: tx - 4, y: y - 5, w: 32, h: 18, act: () => this.go() });
  }
  /** The picture where it was taken, and frames that grow from it to the whole window. */
  private drawGoing(d: Dots, p: SavedView & Partial<Picture>, e: Engine) {
    const t = e.trip!, to = e.project(t.way.at(1).at), at = to && toDots(d, e, to), x = Math.min(d.w - 60, Math.max(40, at?.[0] ?? d.w / 2)), y = Math.min(d.h - 60, Math.max(40, at?.[1] ?? d.h / 2)), W = 45, H = 28;
    if (t.u > .97) return;
    for (let k = 1; k <= 3; k++) {
      const s = (k + t.u * 6 % 1) / 4, w = W + (d.w * .8 - W) * s * s, h = H + (d.h * .8 - H) * s * s, cx = x + (d.w / 2 - x) * s, cy = y + (d.h / 2 - y) * s;
      d.frame(Math.round(cx - w / 2), Math.round(cy - h / 2), Math.round(w), Math.round(h), s > .6 ? FAINT : s > .4 ? GREY : WHITE);
    }
    const X = Math.round(x - W / 2), Y = Math.round(y - H / 2); d.rect(X, Y, W, H, BLACK); if (p.small) d.insets.push({ image: p.small, x: X + 1, y: Y + 1, w: W - 2, h: H - 2 }); d.frame(X, Y, W, H, WHITE); brackets(d, x, y, W / 2 + 5, H / 2 + 5, 6);
    const left = X + W + 90 > d.w; const say1 = (s: string, dy: number, c: number) => left ? d.textEnd(s, X - 9, Y + dy, c) : d.text(s, X + W + 9, Y + dy, c); say1(fit(p.name, 90), -2, GREEN); say1(Math.max(1, Math.ceil(t.way.seconds * (1 - t.u))) + ' s', 11, WHITE);
  }
  /** The last pictures in one line over the words at the bottom. */
  private drawStrip(d: Dots, f: Frame, laid: Laid) {
    const m = this.m, p = m.page!, edge = f.narrow ? f.W - 8 : f.cx - 66, w = 36, h = 24, step = 38, n = Math.max(1, Math.min(7, Math.floor((edge - 6) / step))), y = (f.narrow ? f.cy - 74 : f.H - 31) - 34, all = m.pictures;
    if (p.row < p.top) p.top = p.row; if (p.row >= p.top + n) p.top = p.row - n + 1; p.top = Math.max(0, Math.min(p.top, all.length - n));
    const shown = all.slice(p.top, p.top + n), x0 = edge - shown.length * step + 2;
    shown.forEach((q, k) => {
      const i = p.top + k, x = x0 + k * step, on = i === p.row; d.rect(x, y, w, h, BLACK); if (q.small) d.insets.push({ image: q.small, x: x + 1, y: y + 1, w: w - 2, h: h - 2 }); else if (q.missing) for (let a = -4; a <= 4; a++) { d.dot(x + w / 2 + a, y + h / 2 + a, AMBER); d.dot(x + w / 2 + a, y + h / 2 - a, AMBER); } d.frame(x, y, w, h, on ? GREEN : GREY);
      laid.zones.push({ id: 'strip-' + q.id, label: q.name + ', ' + say.date(q.when, false), x, y, w, h, on, act: () => { const again = p.row === i; m.choose(i); if (again) m.press('set'); } });
    });
    if (p.top > 0) d.icon('tri-left', x0 - 10, y + 9, GREY); if (p.top + n < all.length) d.icon('tri-right', edge + 4, y + 9, GREY);
    laid.areas.push({ x: x0 - 6, y: y - 6, w: shown.length * step + 10, h: h + 12 });
  }
}
