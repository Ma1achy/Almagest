/**
 * The interface as a state: what is open, what the four arrows and the middle do, what each list holds. No page, no canvas, no clock of
 * its own; `paint.ts` draws it and `hands.ts` feeds it keys, pointers and pads.
 */
import { ACTIONS, slot, type ActionId, type Context, type Slot } from './controls/actions';
import { deviceOf, type Binding, type Device } from './controls/inputs';
import { Hands } from './controls/hands';
import { Layout, hintFor, words } from './controls/names';
import { Capture } from './controls/capture';
import type { Family, Learn } from './controls/pads';
import { PLACE, Profile, type Feel } from './controls/profile';
import type { Engine, SavedView } from './engine';
import type { UniversePage } from './universe-page';
import type { MenuPage } from './menu-page';
import type { DatePage, HomeKept } from './date-page';
import type { SearchPage } from './search-page';
import type { Stills } from './kept';
import type { PicturesPage } from './pictures-page';
import type { FlightLines } from './flight-lines';
import type { MapsPage } from './maps-page';
import type { DrawingPage } from './drawing-page';
import type { MeasurePage } from './measure-page';
import type { LookPage } from './look-page';
import type { JourneyPage } from './journey-page';
import type { ObservePage } from './observe-page';
import type { DayPage } from './day-page';
import type { GuidePage } from './guide-page';
import type { CameraPage } from './camera-page';
import type { ChangesPage } from './changes-page';
// The engine and all that comes with it is loaded after the interface: only its types here.
import { albumLines, choicesOf, proofRows, rowOf, type Edits, type Picture, type Row } from './rows';
import type { Control } from './schema';
import { SILENT, soundSettings, type SoundId, type SoundSettings } from './sounds';
import * as say from './say';
import { Wait } from './wait';
import type { Progress } from '../app/progress';
import { Console } from './console';
import { buildName } from '../core/build';
import type { Instruments } from '../app/instruments';
import type { V3 } from './travel';
import type { HeldStar } from '../session/star-system';

/** Universes can be made and opened by a visitor: the one switch of that page. Off until the other seeds follow and the page has been judged. */
export const UNIVERSES: boolean = true;
export type Mode = 'orbit' | 'fly' | 'time' | 'light' | 'make' | 'camera' | 'settings';
export const MODES: readonly [Mode, string][] = [['orbit', 'Orbit'], ['fly', 'Fly'], ['time', 'Time'], ['light', 'Light'], ['make', 'Edit'], ['camera', 'Camera'], ['settings', 'Settings']];
export type Dir = 'left' | 'right' | 'up' | 'down' | 'set';
/** What one of the five does: [word in the bottom line, or none; the deed, or refused; its sound]. */
export type Duty = [string, ((again: boolean) => void) | null, SoundId?];
export const MEASURES = ['Sizes', 'Distance', 'Angle'];
export type PageId = 'edit' | 'gear' | 'settings' | 'colours' | 'places' | 'find' | 'keys' | 'choice' | 'parts' | 'devices' | 'path' | 'stage' | 'bodies' | 'body' | 'engine' | 'picture' | 'share' | 'menu' | 'universe' | 'causes' | 'universes' | 'made' | 'date' | 'strip' | 'when' | 'leaf' | 'maps';
/** `row`: the lit line; -1 the row of tabs next to the lines, -2 the one above it. */
export interface Page { id: PageId; tab: number; /** A choice that opened beside the camera's column. */ beside?: boolean; /** In the second row of tabs. */ sub?: number; row: number; top: number; /** The row the view last went to (scroll-bar.ts). */ seen?: number; more?: boolean; q?: string; control?: string; slot?: string; /** Letters are written with the arrows (Find, for a pad): which one is lit. */ letter?: number; /** Several pictures are being chosen: these, by id. */ chosen?: Set<number> }
export const MARKS = ['None', 'Reticle', 'Nav ball', 'Blue nav ball'] as const;
export const EFFECTS = ['Off', 'Light', 'Strong'] as const;
/** Dots drawn for each point of the window; 0: as many as the screen has; -1: as the machine draws in time, and the screen's own at rest (auto-size.ts). */
export const RESOLUTIONS = [['Auto', -1], ['50 %', .5], ['75 %', .75], ['100 %', 1], ['Full', 0]] as const;
export const RATES = [['Screen', 0], ['60', 60], ['30', 30]] as const;
/** What goes away by itself, and after how many seconds; 0: it stays. */
export const HIDING = [['Interface', ['Always', 'Fade', 'Hidden']], ['Words', ['4 s', '6 s', '10 s', '20 s', 'Stay']], ['Arrows', ['10 s', '20 s', '60 s', 'Stay']], ['Small icon', ['Stays', 'Goes']], ['Flight marks', ['Stay', 'Fade']]] as const;
const WORDS = [4, 6, 10, 20, 0], ARROWS = [10, 20, 60, 0];

export interface Settings { /** That Esc frees the pointer has been said. */ caughtSaid?: boolean; /** The world called home (date-page.ts). */ home?: HomeKept; marks: 0 | 1 | 2 | 3; marksSet: boolean; effect: 0 | 1 | 2; audio: SoundSettings; /** One choice for each line of HIDING. */ hiding: number[]; size: number; /** One of RESOLUTIONS. */ dots: number; frames: number; units: say.Units; /** The first keys are still shown: nothing was pressed yet on this device. */ first: boolean }
const USUAL: Settings = { marks: 0, marksSet: false, effect: 1, audio: SILENT, hiding: [1, 1, 0, 0, 0], size: 0, dots: -1, frames: 0, units: [0, 0, 0], first: true, caughtSaid: false };
/** Longest wait for a whole picture to come to rest, and the fade into it. */
const REST_MS = 12_000, FADE_MS = 900;
type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** What the browser does for the interface. */
export interface Tools { on: boolean; graph: boolean; stages: boolean }
export interface Outside {
  store?: Store;
  inspection?(reading: import('../engine/inspect-view').Reading | null): void;
  sound(id: SoundId): void;
  copy(text: string): Promise<boolean>;
  /** Copies plain text directly to the clipboard without changing the page URL. */
  copyText?(text: string): Promise<boolean>;
  download(blob: Blob, name: string): void;
  /** Keeps the picture on the screen, does this, and lets the kept one fade into what comes, once a promise it gives is settled. */ hold?(then: () => unknown): void;
  /** Takes the kept picture away at once. */ drop?(): void;
  /** A small copy of the next picture; and of the one that was kept last. */ peek?(then: (small: CanvasImageSource) => void): void; small?(): CanvasImageSource | undefined;
  openFile(): void;
  keepPicture(p: Picture): Promise<number>;
  dropPicture(id: number): void;
  /** Lifts the dark screen: softly, or takes it away. */ unveil?(softly: boolean): void;
  /** The size of the picture was changed. */ resized?(): void;
  /** Dots that the engine draws now, wide and high; null before it runs. `less`: fewer than asked for, after a fault or for want of memory. */ drawn?(): { size: [number, number]; less: boolean } | null;
  /** Asks for the full size again after a fault. */ again?(): void;
  /** The numbers over the scene: shown or not, and with what. */ numbers?(shown: Tools): void;
  /** Shows a kept picture over the scene, or takes it away. */ show?(file: Blob | null): void;
  /** The picture itself onto the clipboard. */ copyPicture?(file: Promise<Blob>): Promise<boolean>;
  /** A link to this view. */ copyView?(hash: string): Promise<boolean>;
  /** Puts the report where it can be pasted from. */ report?(): Promise<boolean>;
  /** A minute written into a file. False when one is running. */ record?(): boolean;
  benchmark?: { suites: [string, string][]; run(id: string): void };
  lockPointer(): void;
  /** Catches the pointer in the picture, or lets it go. */ holdPointer?(on: boolean): void;
  learnPad?(): void;
  /** Shakes the gamepad, 0 to 1, ms. */ shake?(strength: number, ms: number): void;
}
export interface Fault { text: string; /** Two words for the bottom line. */ short?: string; /** They say all there is to say. */ bare?: boolean; /** For a screen reader, where the text counts seconds. */ said?: string; retry?: () => void; label?: string }

export class Digicam {
  mode: Mode = 'orbit';
  awake = false;
  /** The wheel is lit. */ ring = false;
  /** Words gone, only signs left. */ quiet = false;
  hidden = false;
  page: Page | null = null;
  back: Page[] = [];
  typing: { id: string; text: string } | null = null;
  listen: { slot: string; device: Device } | null = null;
  settings: Settings = { ...USUAL };
  /** Everything a hand does arrives here by the name of an action. */ readonly hands: Hands;
  readonly layout = new Layout(typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform));
  family: Family = 'plain';
  learn: Learn | null = null;
  /** A controller that has its own order is plugged in. */ strange = false;
  /** The one console for all messages, errors, hints, loading and commands. */ readonly console: Console;
  /** Live frame numbers and reports, attached with the engine. */ instruments: Instruments | null = null;
  /** Most recent live message from the console (kept for compatibility with state readers). */
  get told(): { text: string; colour: 'white' | 'green' | 'amber' } | null {
    const e = this.console.latest();
    if (!e) return null;
    return { text: e.text, colour: e.kind === 'error' || e.kind === 'warning' ? 'amber' : e.tone === 'green' ? 'green' : 'white' };
  }
  set told(v: { text: string; colour: 'white' | 'green' | 'amber' } | null) {
    if (!v) this.console.dismissTransient();
    else this.tell(v.text, v.colour);
  }
  fault: Fault | null = null; /** What stands in where nothing can be drawn (kept.ts). */ stills: Stills | null = null;
  starting: string | null = 'Starting';
  private wasPreparing = false;
  private wasMissing = false;
  private lastWarn = '';
  /** `kind`: the tab, one of `MEASURES`. An angle has its corner at the second point. */ measure: { points: V3[]; at: [number, number]; kind: number } | null = null;
  /** Name and facts of what is looked at. */ looking = false; /** All of them. */ further = false;
  /** The list of changes under Edit; it comes with the engine. */ changes: ChangesPage | null = null;
  /** The date, and where one was before (date-page.ts); it comes with the engine. */ dates: DatePage | null = null;
  /** The maps of a world (maps-page.ts). */ worlds: MapsPage | null = null;
  /** The last flight (flight-lines.ts). */ flights: FlightLines | null = null;
  /** How a drawn look is laid, and its files (drawing-page.ts). */ drawing: DrawingPage | null = null;
  /** Measures, drawn on the thing (measure-page.ts); it comes with the engine. */ rule: MeasurePage | null = null;
  /** What is known of the thing in view (look-page.ts). */ facts: LookPage | null = null;
  /** Ways to travel, and the ride (journey-page.ts). */ journey: JourneyPage | null = null;
  /** The night, and what a camera would get of a thing (observe-page.ts). */ observe: ObservePage | null = null;
  /** The clock and the day (day-page.ts). */ day: DayPage | null = null;
  /** What photographs have opened (guide-page.ts). */ guide: GuidePage | null = null;
  /** The gear beside the viewfinder (camera-page.ts). */ camera: CameraPage | null = null;
  /** The strip, the way back to a picture, a dropped one (pictures-page.ts); it comes with the engine. */ photos: PicturesPage | null = null;
  /** How much of the picture just taken has come in, by lines. */ freshPart = 1;
  /** Find (search-page.ts); it comes with the engine. */ search: SearchPage | null = null;
  /** Id of the ball chosen in the scene by a click. */ aim: string | null = null;
  /** A star of the galaxy, chosen likewise. */ star: HeldStar | null = null;
  corners = false;
  mapPick: { id?: string; at?: V3; name: string; distance: number } | null = null;
  pictures: Picture[] = [];
  taking = false;
  running: { text: string; share: number; /** For tools. */ stage?: string; stop: () => void } | null = null;
  /** Counts every change: nothing is drawn while it stands still. */ rev = 0;
  lit: Dir | null = null;
  /** Flies on without a key held. */ cruise = false;
  /** The page is still behind its dark screen. */ opening: 'shut' | 'fading' | null = null;
  /** The start, and files that fail. */ readonly wait: Wait;
  exposure = '';
  /** The developer's overlay. For this visit only. */ tools: Tools = { on: false, graph: true, stages: false };
  sure = ''; private version = { n: 0, since: -1e9 };
  engine: Engine | null = null;
  private ends: Record<string, number> = {};
  private jobs = new Map<string, () => void>();
  private deleted: Picture | null = null;
  camRow = 0;
  /** The picture just taken, small in the corner for a while. */ fresh: Picture | null = null;
  /** Files leave with the place inside. */ placeInside = true;
  private viewed: Picture | null = null;
  /** The place outside every universe (menu-page.ts); it comes with the engine. */ menu: MenuPage | null = null;
  /** Where universes are made; absent while the engine is not there, or the page is left out. */ universe: UniversePage | null = null;

  constructor(readonly out: Outside, readonly now: () => number = () => performance.now()) {
    let kept: string | null = null;
    try { kept = out.store?.getItem(PLACE) ?? null; } catch { /* the usual keys */ }
    this.wait = new Wait(this.now, out.store);
    this.console = new Console(this.now);
    this.console.onChange = () => this.touch();
    this.hands = new Hands(Profile.read(kept).profile, () => this.context());
    this.hands.onDevice = () => this.touch();
    this.layout.onChange = () => this.touch();
    try { const s = JSON.parse(out.store?.getItem('almagest.settings') ?? '{}') as Partial<Settings>; for (const k of Object.keys(USUAL) as (keyof Settings)[]) if (typeof s?.[k] === typeof USUAL[k]) Object.assign(this.settings, { [k]: s[k] }); const u = this.settings.units; this.settings.units = [0, 1, 2].map(i => Array.isArray(u) && Number.isInteger(u[i]) && u[i]! >= 0 && u[i]! < [2, 3, 2][i]! ? u[i]! : 0) as say.Units; say.use(this.settings.units); this.settings.audio = soundSettings(this.settings.audio); } catch { /* the usual ones */ }
  }
  get profile() { return this.hands.profile; }
  /** Where the hand is, for the table of actions. */
  context(): Context { return this.page || this.measure ? 'menu' : this.engine?.mode === 'fly' ? 'fly' : 'orbit'; }
  /** The device whose signs the bottom line shows. */
  get hand(): 'keys' | 'pad' | 'touch' { const d = this.hands.device; return d === 'mouse' ? 'keys' : d; }
  /** What brings an action about, on that device. */
  sign(id: string): string { const b = hintFor(this.profile.all(id), this.hand === 'touch' ? 'keys' : this.hand); return b ? words(b, this.layout, this.family) : ''; }
  keepHands() { try { this.out.store?.setItem(PLACE, this.profile.file()); } catch { /* for this visit */ } this.touch(); }
  feel(patch: Partial<Feel>) { Object.assign(this.profile.feel, patch); this.profile.version++; this.keepHands(); }
  attach(engine: Engine) { this.engine = engine; this.dates = engine.datePage(this); this.day = engine.dayPage(this); this.changes = engine.changesPage(this); this.rule = engine.measurePage(this); this.facts = engine.lookPage(this); this.journey = engine.journeyPage(this); this.observe = engine.observePage(this); this.guide = engine.guidePage(this); this.camera = engine.cameraPage(this); this.drawing = engine.drawingPage(this); this.flights = engine.flightLines(this); this.worlds = engine.worldMapsPage(this); this.search = engine.searchPage(this); this.photos = engine.picturesPage(this); if (UNIVERSES) { this.universe = engine.universePage(this, this.out.store); this.menu = engine.menuPage(this); } this.starting = null; engine.onChange = () => this.touch(); engine.pace.onSpeed = ms => this.tell(say.speed(ms), 'white', 1800); engine.previews.live = () => this.previewed; this.mode = engine.mode; this.touch(); }
  /** How far the start is. True when that is seen. */
  hear(p: Progress): boolean {
    const before = this.wait.bar;
    this.wait.hear(p);
    if (p.failed) {
      const f = p.failed;
      this.console.error(`${f.file} did not load`, { act: () => { this.console.clearAction('retry-file'); f.retry(); }, label: 'Retry', actionId: 'retry-file' });
    }
    if (!before && !this.wait.bar) return false;
    this.touch();
    return true;
  }
  /** The page opens: one dark screen with the mark and the bar, and nothing answers yet. */
  begin(stored = false) { this.opening = 'shut'; this.wait.begin(stored); this.touch(); }
  /** The first whole picture stands. It opens once that has come to rest, or after a while on a slow machine. */
  stands() { this.wait.stands(); if (this.opening !== 'shut') { this.wait.stop(); return; } this.later('open', REST_MS, () => this.reveal()); this.touch(); }
  /** One soft fade into the picture. */
  reveal() { if (this.opening !== 'shut') return; this.never('open'); this.wait.opens(); this.opening = 'fading'; this.out.unveil?.(true); this.later('opened', FADE_MS, () => this.opened()); this.touch(); }
  /** At once, without a picture: something went wrong and says so. */
  opened() { if (!this.opening) return; this.never('open'); this.never('opened'); this.opening = null; this.wait.stop(); this.out.unveil?.(false); this.touch(); }
  /** One is in the menu, outside every universe. */ get outside() { return !!this.menu?.shown; }
  touch() { if (this.outside && !this.page) this.page = this.menu!.root(); this.universe?.follow(); this.rev++; this.onTouch?.(); }
  /** Something changed that is on the screen. */ onTouch?: () => void;
  private keepSettings() { try { this.out.store?.setItem('almagest.settings', JSON.stringify(this.settings)); } catch { /* for this visit */ } this.touch(); }
  change(patch: Partial<Settings>) { Object.assign(this.settings, patch); this.keepSettings(); }

  // ---------------------------------------------------------------- time of the interface

  /** The word on how to bring it back is still up. */
  get said() { return 'sayHide' in this.ends; }
  later(name: string, ms: number, job: () => void) { this.ends[name] = this.now() + ms; this.jobs.set(name, job); }
  private never(name: string) { delete this.ends[name]; this.jobs.delete(name); }
  /** Runs what is due; returns ms until the next, or Infinity. */
  tick(): number {
    const t = this.now(); this.photos?.tick(); if (this.settings.first && this.engine?.moving && !this.engine.trip) this.known();
    const prep = !!this.engine?.preparing;
    if (prep && !this.wasPreparing) this.console.info('Preparing', { ms: 4000 });
    this.wasPreparing = prep;
    const miss = this.page?.id === 'strip' && !!this.pictures[this.page.row]?.missing;
    if (miss && !this.wasMissing) this.console.warn('Picture missing');
    this.wasMissing = miss;
    const warn = this.universe?.warns()[0] ?? '';
    if (warn && warn !== this.lastWarn) this.console.warn(warn);
    this.lastWarn = warn;
    for (const [name, at] of Object.entries(this.ends)) {
      if (at <= t) { const job = this.jobs.get(name); this.never(name); job?.(); this.touch(); }
    }
    return Math.min(Infinity, this.console.nextTick(t), ...Object.values(this.ends).map(at => Math.max(1, at - t)));
  }
  /** Any input: what has faded comes back, and the wait starts anew. */
  stirred() {
    if (this.quiet) { this.quiet = false; this.touch(); }
    const h = this.settings.hiding, all = h[0], go = (name: string, s: number, job: () => void) => { if (all && s) this.later(name, 1000 * s, () => { if (this.awake && !this.busy) job(); }); else this.never(name); };
    go('quiet', all === 2 ? 0 : WORDS[h[1]!]!, () => { this.quiet = true; }); go('fade', all === 2 ? 2.6 : ARROWS[h[2]!]!, () => this.rest());
  }
  private get busy() { return !!(this.console.open || this.photos?.dropped || this.typing || this.listen || this.page || this.measure || this.engine?.mapped || this.engine?.trip); }
  ringUp() { if (!this.ring) this.touch(); this.ring = true; this.later('ring', 2600, () => { this.ring = false; }); }
  wake() { if (this.opening) return; this.stirred(); if (this.hidden) this.hidden = false; if (!this.awake) { this.awake = true; this.ringUp(); } this.touch(); }
  rest() { this.awake = false; this.aim = null; this.ring = false; this.page = null; this.back = []; this.typing = null; this.listen = null; this.hands.grab = undefined; this.measure = null; this.looking = false; this.touch(); }
  tell(text: string, colour: 'white' | 'green' | 'amber' = 'white', ms = 2600) {
    this.console.log(text, colour === 'amber' ? 'warning' : 'info', { ms, ...(colour === 'green' ? { tone: 'green' } : {}) });
    this.touch();
  }
  async runCommand(line: string): Promise<string> { const { environmentOf, runCommand } = await import('./commands'); return runCommand(line, environmentOf(this)); }
  private openConsole(prefix: string) {
    this.console.openWith(prefix); this.sound('open'); this.touch();
    if (!this.console.history) this.heard(import('./console-history').then(h => { this.console.history = h.paintHistory; this.touch(); }), 'The console did not open');
  }
  sound(id: SoundId) { this.out.sound(id); if (this.hand === 'pad' && this.profile.feel.rumble && (id === 'no' || id === 'shutter')) this.out.shake?.(id === 'no' ? .4 : .6, id === 'no' ? 80 : 120); }
  /** Work that goes on by itself: when it fails, the visitor is told in these words. */
  heard(work: Promise<unknown> | undefined, failed: string) { work?.catch((e: unknown) => { console.error(e); this.taking = false; this.sound('no'); this.console.error(failed); }); }

  // ---------------------------------------------------------------- opening and closing

  open(id: PageId, more: Partial<Page> = {}, onTop = false) {
    this.wake(); this.sure = '';
    if (onTop && this.page) this.back.push(this.page); else this.back = [];
    this.page = { id, tab: 0, row: 0, top: 0, ...more };
    this.typing = null; this.listen = null; this.hands.grab = undefined; this.measure = null; this.looking = false;
    if (['find', 'strip', 'when', 'edit', 'body'].includes(id)) this.ring = false;
    this.clampRow(); this.sound('open'); this.touch();
  }
  private toAlbum(x: Picture) { this.page = null; this.back = []; this.open('places'); this.page!.row = Math.max(0, this.pictures.indexOf(x)); this.touch(); }
  /** Shuts the page that is open and forgets the way to it. */
  closePage() { this.page = null; this.back = []; }
  /** One step back. False when there was none. */
  esc(): boolean {
    this.stirred();
    if (this.console.open) this.console.close();
    else if (this.photos?.dropped) this.photos.shut();
    else if (this.typing) this.typing = null;
    else if (this.listen) this.quit(); else if (this.learn) this.learn = null;
    else if (this.page?.chosen) delete this.page.chosen;
    else if (this.page?.id === 'maps') this.worlds!.back();
    else if (this.outside && this.page?.id === 'menu') { this.menu!.back(); return true; }
    else if (this.page) this.page = this.back.pop() ?? null;
    else if (this.measure) this.measure = null;
    else if (this.journey?.list) this.journey.list = null;
    else if (this.engine?.mapped) { this.engine.closeMap(); this.mapPick = null; }
    else if (this.engine?.trip || this.engine?.again) this.engine.halt();
    else if (this.aimed()) this.aim = null; else if (this.starred()) this.star = null;
    else if (this.looking) this.looking = false;
    else if (this.awake) { this.rest(); this.sound('back'); return true; }
    else if (this.menu && !this.running) { this.menu.out(); return true; }
    else return false;
    this.sound('back'); this.touch();
    return true;
  }
  /** Something is open that a pointer is needed for. */
  get pointed() { return !!(this.console.open || this.page || this.measure || this.looking || this.listen || this.typing || this.camera?.open || this.photos?.dropped || this.engine?.mapped || this.running || this.fault || this.outside || this.opening); }
  /** In flight and on foot the mouse looks about without a press. */
  get steers() { const e = this.engine; return !!e && e.mode === 'fly' && !e.trip && !this.pointed; }
  /** Asked for by a key or a click: the pointer is caught where it steers. Fingers and gamepads have no use for it. */
  catchPointer() { if (this.steers && this.hands.device !== 'touch' && this.hands.device !== 'pad') this.out.holdPointer?.(true); }
  /** The pointer has been caught or let go. The first time, how to have it back is said. */
  caught(on: boolean) { if (on && !this.settings.caughtSaid) { this.change({ caughtSaid: true }); this.tell('Mouse looks about, Esc frees it', 'white', 5000); } this.touch(); }
  turn(mode: Mode) {
    this.known(); this.wake(); this.sound('detent'); this.ringUp();
    const e = this.engine;
    this.page = null; this.back = []; this.typing = null; this.listen = null; this.hands.grab = undefined; this.measure = null; this.cruise = false;
    if (mode === 'settings') { this.mode = mode; this.open('settings'); return; }
    this.mode = mode;
    if (e && !e.mapped) {
      if (mode === 'orbit' || mode === 'fly') { e.setMode(mode); if (mode === 'fly' && !this.settings.marksSet) this.change({ marks: 1, marksSet: true }); }
    }
    if (mode === 'make') this.open('edit');
    if (e?.mode === 'orbit') this.out.holdPointer?.(false); else this.catchPointer();
    this.touch();
  }
  /** To the ground of the ball one is at: on its orbit where there is a way, else straight down. Only offered near a body with ground. */
  private comeDown() {
    const e = this.engine!; if (e.trip || !e.landable) return this.sound('no');
    if (e.comeDown()) { this.mode = 'fly'; this.tell('Down'); return; }
    if (e.walking) { this.mode = 'fly'; return; }
    this.heard(e.landWell(), 'The landing did not begin'); if (e.trip) { this.mode = 'fly'; this.tell('Ground'); }
  }
  /** Modes by which way the wheel turns. */
  spin(d: number) { const i = MODES.findIndex(m => m[0] === this.mode); this.turn(MODES[(i + d + MODES.length) % MODES.length]![0]); }

  /** One thing is asked for by name. `again`: it is still held. */
  /** The first keys stand there, and nothing else does. */
  get beginning() { return this.settings.first && this.hand !== 'touch' && !this.page && !this.measure && !this.looking && !!this.engine && !this.engine.mapped && !this.photos?.alone && !this.told; }
  /** Something was pressed: the first keys are known. */
  private known() { if (this.settings.first && !this.outside) this.change({ first: false }); }
  act(id: ActionId, again = false) {
    if (this.opening) return; this.known(); if (id === 'before') return this.before(!this.engine?.before); this.before(false);
    const e = this.engine;
    this.stirred();
    if (id === 'console') { if (!this.console.open) { this.openConsole(''); return; } this.console.close(); this.sound('back'); this.touch(); return; }
    if (id === 'command') { this.openConsole('/'); return; }
    if (this.console.open) {
      if (id === 'up') { this.console.recall(-1); return; }
      if (id === 'down') { this.console.recall(1); return; }
      if (id === 'accept') { this.enter(); return; }
      if (id === 'back') { this.esc(); return; }
      return;
    }
    if (this.outside && !OUTSIDE.has(id) && !(id === 'undo' && this.deleted)) { this.sound('no'); return; }
    if (this.running) { if (id === 'back') this.running.stop(); return; }
    if (id === 'up' || id === 'down' || id === 'left' || id === 'right') return this.press(id, again);
    if (id === 'accept') return this.typing ? this.enter() : this.press('set');
    if (id === 'back') { this.esc(); return; }
    if (id !== 'hide' && this.hidden) this.wake();
    if (MODES.some(m => m[0] === id)) {
      // Time once more: its date, where there is one.
      if (id === 'time' && this.mode === 'time' && this.awake && !this.page && e?.time().kind === 'system' && !e.mapped) return this.open('date');
      if (this.mode === id && this.awake && (this.page || id === 'light' || id === 'time' || id === 'camera')) { if (this.page) this.page = null; else this.rest(); this.touch(); return; }
      return this.turn(id as Mode);
    }
    if (id === 'hide') { this.hidden = !this.hidden; if (this.hidden) { const k = this.sign('hide'); this.console.info(k ? `Press ${k} to show the interface` : 'Interface hidden', { ms: 2500 }); } else this.wake(); this.touch(); return; }
    if (id === 'numbers' || id === 'engine' || id === 'graph' || id === 'stages' || id === 'bench' || id === 'views' || id === 'report' || id === 'record') { this.instrument(id); this.touch(); return; }
    if (!e) { if (id === 'keys') this.toggle('keys'); return; }
    if (id === 'shutter') this.heard(this.shoot(), 'No picture');
    else if (id === 'bookmark') this.heard(this.shoot(true), 'Place not kept');
    else if (id === 'save') this.heard(this.savePicture(), 'Not saved');
    else if (id === 'several') this.several();
    else if (id === 'jump') this.jump();
    else if (id === 'places' || id === 'find' || id === 'keys') this.toggle(id);
    else if (id === 'look') this.look();
    else if (id === 'measure') { this.wake(); this.page = null; this.looking = false; const c = e.session.camera; this.measure = this.measure ? null : { points: [], at: [c.width / 2, c.height / 2], kind: 0 }; this.sound(this.measure ? 'open' : 'back'); }
    else if (id === 'map') this.map();
    else if (id === 'marks') { const marks = (this.settings.marks + 1) % MARKS.length as 0 | 1 | 2 | 3; this.change({ marks, marksSet: true }); this.wake(); this.sound('ok'); this.tell('Marks: ' + MARKS[marks]); }
    else if (id === 'new') { this.sound('ok'); e.surprise(); this.tell(e.name()); }
    else if (id === 'link') this.heard(this.copyLink(), 'Not copied');
    else if (id === 'undo') this.undo();
    else if (id === 'redo') { if (e.history.redo()) { this.sound('ok'); this.tell('Redone'); } else this.sound('no'); }
    else if (id === 'stop') { this.cruise = false; e.halt(); e.playing = false; e.session.timelinePlaying = false; this.sound('detent'); }
    else if (id === 'level') { e.level(); this.sound('detent'); }
    else if (id === 'lock') this.out.lockPointer();
    else if (id === 'tabBack') this.tab(-1);
    else if (id === 'tabNext') this.tab(1);
    else if (id === 'wheel') { this.wake(); this.ringUp(); }
    else if (id === 'torch') { if (!e.system) { this.sound('no'); this.tell('Nothing near to light'); } else { e.lightTorch(!e.torch); this.sound('ok'); this.tell('Flashlight ' + (e.torch ? 'on' : 'off')); } }
    else if (id === 'night') { const on = e.session.obs.sense !== 'night'; e.session.setObs({ sense: on ? 'night' : undefined }); e.changed(); this.sound('ok'); this.tell('Night vision ' + (on ? 'on' : 'off')); }
    else if (id === 'cruise') { this.cruise = !this.cruise; if (!this.cruise) e.halt(); }
    else if (id === 'erase') this.erase();
    else if (id === 'maps') { if (this.page?.id === 'maps') { this.worlds!.picking = false; this.esc(); } else if (e.hasMaps && !e.mapped) this.worlds!.open(); else { this.sound('no'); this.tell('No maps here'); } }
    this.touch();
  }
  /** Held: everything as it was before the changes. Whatever else is done ends it first, so that nothing is changed in what is only shown. */
  before(on: boolean) { const e = this.engine; if (!e || on === e.before) return; if (!e.showBefore(on) && on) { this.sound('no'); this.tell('No changes'); return; } this.sound('detent'); this.touch(); }
  copyReport() { this.heard(this.out.report?.().then(ok => { this.sound(ok ? 'ok' : 'no'); this.tell(ok ? 'Report copied' : 'Not copied', ok ? 'green' : 'amber'); }), 'Not copied'); }
  /** What the developer's keys ask for. None of it can be reached by a click that was meant for something else. */
  instrument(id: 'numbers' | 'engine' | 'graph' | 'stages' | 'bench' | 'views' | 'report' | 'record') {
    if (!this.out.numbers) return this.sound('no');
    const show = (patch: Partial<Tools>) => { Object.assign(this.tools, patch); this.out.numbers!(this.tools); this.sound('ok'); }, menu = (row: string) => { if (this.page?.id !== 'engine') this.open('engine', {}, !!this.page); this.page!.row = Math.max(0, this.rows().findIndex(r => r.id === row)); };
    if (id === 'numbers') show({ on: !this.tools.on });
    else if (id === 'graph' || id === 'stages') show(this.tools.on ? { [id]: !this.tools[id] } : { on: true, [id]: true });
    else if (id === 'engine') { if (this.page?.id === 'engine') this.toggle('engine'); else menu('tool-numbers'); }
    else if (id === 'bench') menu('bench-' + this.out.benchmark?.suites[0]?.[0]);
    else if (id === 'views') menu(this.rows({ id: 'engine', tab: 0, row: 0, top: 0 }).find((_, i, all) => all[i - 1]?.id === 'head-views')?.id ?? '');
    else if (id === 'report') this.copyReport();
    else { const ok = this.out.record?.() ?? false; this.sound(ok ? 'ok' : 'no'); this.tell(ok ? 'Recording a minute' : 'Already recording', ok ? 'green' : 'amber'); }
  }
  /** Seven presses within four seconds on the version open the engine's menu, for hands without keys. */
  private pressVersion() {
    const v = this.version, now = this.now();
    if (now - v.since > 4000) { v.n = 0; v.since = now; }
    if (++v.n >= 7) { v.n = 0; v.since = -1e9; this.instrument('engine'); }
  }
  private engineRows(): Row[] {
    const { on, graph, stages } = this.tools, e = this.engine, line = (id: 'numbers' | 'graph' | 'stages' | 'report' | 'record', name: string, does: string, lit?: boolean): Row => { const k = this.sign(id); return { id: 'tool-' + id, name, ...(k ? { text: k, caps: [k] } : {}), lit, run: () => this.instrument(id), does }; };
    const suites = (this.out.benchmark?.suites ?? []).map(([id, name], i): Row => { const ask = this.sure === id, k = i ? '' : this.sign('bench'); return { id: 'bench-' + id, name: ask ? `Start ${name.toLowerCase()} now?` : name, ...(k && !ask ? { text: k, caps: [k] } : {}), run: () => { if (ask) { this.sure = ''; this.menu?.leave(); this.out.benchmark!.run(id); } else { this.sure = id; this.sound('detent'); } }, does: ask ? 'Start' : 'Run' }; });
    return [line('numbers', 'Numbers', on ? 'Off' : 'On', on), line('graph', 'Graph', graph && on ? 'Off' : 'On', on && graph), line('stages', 'Parts', stages && on ? 'Off' : 'On', on && stages), line('report', 'Copy report', 'Copy'), line('record', 'Record a minute', 'Begin'),
      { id: 'tool-agent', name: 'Let an agent in', does: 'Connect', run: () => this.heard(import('../app/agent-tab').then(a => a.shareTab()), 'Cannot connect to agent') },
      ...proofRows(this, suites),
      ...(e ? [{ id: 'head-views', name: 'Views and switches', head: true } as Row, ...this.section(c => c.tab === 'analysis' && !['qualityTier', 'systemBodies'].includes(c.id), true)] : [])];
  }
  /** Takes out the line that is lit, or the last point measured. */
  erase() { if (this.page?.letter !== undefined) return this.search!.pen.back(); const r = this.page && this.rows()[this.page.row]; if (r?.remove) r.remove(); else if (this.measure?.points.length) { this.measure.points.pop(); this.sound('back'); } else if (this.mode === 'time' && !this.page && this.engine?.time().kind === 'system') this.open('date', { slot: 'before' }); else this.sound('no'); this.touch(); }
  private toggle(id: PageId) { if (this.page?.id === id) { this.page = this.back.pop() ?? null; this.sound('back'); this.touch(); } else this.open(id); }
  undo() {
    if (this.deleted) { const p = this.deleted; this.deleted = null; this.out.keepPicture(p).then(n => { this.pictures = [{ ...p, id: n }, ...this.pictures].sort((a, b) => b.when - a.when); this.sound('ok'); this.tell('Undone'); }, (e: unknown) => { console.error(e); this.deleted ??= p; this.sound('no'); this.tell('Not brought back', 'amber'); }); return; }
    if (this.engine?.history.undo()) { this.sound('ok'); this.tell('Undone'); this.clampRow(); } else this.sound('no');
  }
  look() {
    this.wake(); this.page = null; this.measure = null; this.typing = null; this.star = null; this.ring = false; this.looking = !this.looking; this.further = false; this.sound(this.looking ? 'ok' : 'back');
    if (this.looking) { this.corners = true; this.later('corners', 2000, () => { this.corners = false; }); }
  }
  map() {
    const e = this.engine!;
    this.wake(); this.page = null; this.back = []; this.measure = null; this.looking = false; this.mapPick = null; this.journey!.list = null;
    if (e.mapped) e.closeMap(); else e.openMap();
    this.sound('motor');
  }
  async copyLink() { const ok = await this.out.copy(this.engine!.history.hash()); this.sound(ok ? 'ok' : 'no'); this.tell(ok ? 'Link copied' : 'Link is in the address bar', ok ? 'green' : 'white'); }

  // ---------------------------------------------------------------- pictures

  async shoot(bookmark = false) {
    const e = this.engine!;
    if (this.taking || e.mapped) { this.sound('no'); return; }
    this.taking = true; this.sound(bookmark ? 'ok' : 'shutter'); this.touch();
    try {
      const seen = bookmark ? null : this.guide!.look(), { file, view, eye } = await e.take(), p: Picture = { ...view, id: 0, file, bookmark, at: view.system ? undefined : eye, scene: e.session.activeScenario.id + '/' + e.session.params.seed };
      p.id = await this.out.keepPicture(p);
      this.pictures = [p, ...this.pictures]; const news = seen ? this.guide!.keep(seen, p.id).find(n => n.opened) : undefined;
      this.sound('saved'); this.tell(bookmark ? 'Place kept' : news ? 'New in the guide: ' + news.name : 'Picture kept', 'green'); this.fresh = p; this.freshPart = 0; this.unroll(); this.later('fresh', 7000, () => { this.fresh = null; });
    } catch { this.sound('no'); this.tell('No picture', 'amber'); }
    this.taking = false; this.touch();
  }
  /** A picture whose file is gone is taken once more, at its place and in its time. */
  async drawAgain(p: Picture) { const n = this.pictures.length; this.openPicture(p, true, false); await this.shoot(); if (this.pictures.length > n) { this.pictures = this.pictures.filter(x => x !== p); this.out.dropPicture(p.id); this.touch(); } }
  /** The picture just taken comes in line by line. */
  private unroll() { this.freshPart = Math.min(1, this.freshPart + 1 / 16); if (this.freshPart < 1) this.later('line', 40, () => this.unroll()); }
  /** Files go out with their place inside, without name and date (clean.ts); the album keeps its own as they are: the lit picture, the chosen ones as one archive, or, away from the pictures, the one just taken. */
  async savePicture() {
    const page = this.page, among = page?.id === 'places' && page.tab === 0, open = page?.id === 'picture' || page?.id === 'share' ? this.pictureOf(page) : undefined;
    let list = open ? [open] : !among ? [] : page.chosen ? this.pictures.filter(p => page.chosen!.has(p.id)) : [this.rows()[page.row]?.picture];
    if (!among && !open) { const before = this.pictures[0]; await this.shoot(); if (this.pictures[0] !== before) list = [this.pictures[0]]; }
    const files = list.flatMap(p => p?.file ? [{ name: fileName(p), file: p.file, of: p }] : []);
    if (!files.length) { this.sound('no'); if (page?.chosen) this.tell('None chosen'); return; }
    let unsure = 0;
    try {
      for (const f of files) { const c = await this.photos!.outgoing(f.of); f.file = c.file; if (!c.sure) unsure++; }
      if (files.length === 1) this.out.download(files[0]!.file, files[0]!.name);
      else {
        this.tell('Saving ' + files.length, 'white', 60000);
        const { zip } = await import('./zip');
        this.out.download(await zip(files), `almagest-pictures-${files.length}.zip`);
      }
    } catch { this.sound('no'); this.tell('Not saved', 'amber'); return; }
    if (page) { delete page.chosen; this.touch(); }
    this.sound('ok');
    if (unsure) this.tell(files.length === 1 ? 'Saved. It may hold a date' : `${files.length} saved. ${unsure} may hold a date`, 'amber', 8000);
    else this.tell(files.length > 1 ? files.length + ' saved' : 'Saved', 'green');
  }
  /** Begins to choose several pictures; again takes all of them, or none. */
  several() {
    const p = this.page; if (p?.id === 'find' && this.search) return this.search.pen.turn();
    if (p?.id !== 'places' || p.tab !== 0 || !this.pictures.length) return this.sound('no');
    if (!p.chosen) { const lit = this.rows()[p.row]?.picture; p.chosen = new Set(lit ? [lit.id] : []); if (p.row < 0) p.row = 0; }
    else p.chosen = new Set(p.chosen.size < this.pictures.length ? this.pictures.map(x => x.id) : []);
    this.sound('ok'); this.touch();
  }
  private mark(id: number) { const c = this.page!.chosen!; if (!c.delete(id)) c.add(id); }
  /** The picture a page is about. */
  pictureOf(p = this.page): Picture | undefined { return p?.slot === undefined ? undefined : this.pictures.find(x => x.id === Number(p.slot)); }
  view(p: Picture, onTop = true) { this.fresh = null; this.open('picture', { slot: String(p.id), row: -1 }, onTop); this.ring = false; }
  /** The next kept picture, or the one before, while one is open. */
  private leaf(d: number) { const p = this.page!, i = this.pictures.findIndex(x => x.id === Number(p.slot)), to = this.pictures[i + d]; if (to) { p.slot = String(to.id); this.sound('move'); this.touch(); } else this.sound('no'); }
  /** What lies over the scene follows the page: called with every drawing. */
  syncView() { const p = this.page?.id === 'picture' || this.page?.id === 'share' || this.page?.id === 'when' ? this.pictureOf() ?? null : this.outside ? this.universe?.shown() ?? null : null; if (p !== this.viewed) { this.viewed = p; this.out.show?.(p?.file ?? null); } }
  private pictureRows(p: Picture): Row[] {
    const line = (name: string, text: string): Row => ({ id: 'of-' + name.toLowerCase(), name, text });
    return [line('Place', p.name), line('Time', say.brief(p.system ? this.engine!.unixOf(p.moment) : p.when)), ...this.engine!.told(p).map(([a, b]) => line(a, b))];
  }
  private shareRows(p: Picture): Row[] { return this.engine!.lays.shareRows(this, p); }
  /** Kept pictures in lines of four, the newest first: by the place, or by the day they were taken. Each line: what stands before it, and which pictures. */
  albumLines() { return albumLines(this.pictures, this.page?.sub === 1); }
  /** One line up or down in the album, to the nearest picture. Null at its ends. */
  private albumStep(row: number, d: number): number | null {
    const l = this.albumLines(), y = l.findIndex(x => x.at.includes(row)), to = l[y + d]; return y < 0 || !to ? null : to.at[Math.min(to.at.length - 1, l[y]!.at.indexOf(row))]!;
  }
  /** Back to where a picture was taken: a flight within the same scene, else the picture seen now fades into it. */
  openPicture(p: SavedView, jump = false, fades = true) {
    const e = this.engine!, go = () => {
      const before = e.unix(); this.dates?.leave(fades ? this.out.small?.() : undefined);
      if (!e.restore(p, !jump)) { this.dates?.been.shift(); this.sound('no'); this.tell('This place cannot be opened', 'amber'); return; }
      this.sound('ok'); this.page = null; this.back = []; this.mode = e.mode; this.ring = false; this.photos?.left(p, before);
      if (!p.system || Math.abs(e.unix() - before) < 60000) { if (!e.trip) this.tell('Back at ' + (p.name || e.name()), 'green'); } else this.told = null;
    };
    if (this.out.hold && fades) this.out.hold(go); else go();
  }
  /** To the open picture at once, without a flight: in its own time, or as the lit line says. */
  private jump() { const p = this.page, x = this.pictureOf(), P = this.photos; if (!p || !x || !P || p.id !== 'picture' && p.id !== 'when') return this.sound('no'); this.openPicture(p.id === 'when' && p.row === 1 ? P.now(x) : x, true); }
  removePicture(p: Picture) { this.page?.chosen?.delete(p.id); this.pictures = this.pictures.filter(x => x.id !== p.id); this.deleted = p; this.out.dropPicture(p.id); this.sound('back'); this.tell('Removed'); this.clampRow(); }

  // ---------------------------------------------------------------- lists

  get edits(): Edits {
    const e = this.engine!;
    return {
      write: (c, v, again) => { this.before(false); const go = () => e.holding(c.id, () => c.write!(v)); if (again || c.transient) go(); else e.history.edit(go); this.deleted = null; e.changed(); this.clampRow(); },
      act: c => { this.before(false); if (c.transient) c.action!(); else e.history.edit(c.action!); e.changed(); this.sound('ok'); this.clampRow(); },
      choose: c => this.open('choice', { control: c.id }, true),
      was: c => c.given?.() === false ? undefined : e.was(c),
    };
  }
  tabs(p = this.page): string[] {
    if (!p) return [];
    if (p.id === 'edit') { const n = this.changes?.count() ?? 0; const changes = n ? 'Changes ' + n : 'Changes'; return this.engine?.record ? ['Values', 'Add', changes] : ['Values', changes, 'New seeds']; }
    if (p.id === 'gear') return GEAR_TABS.map(t => t[0]);
    if (p.id === 'settings') return ['Controls', 'Video', 'Audio', 'About'];
    if (p.id === 'places') return ['Pictures', ...(this.guide?.on ? ['Guide'] : []), 'Scenes', 'Views'];
    if (p.id === 'date') return p.slot ? [] : this.dates?.tabs() ?? [];
    if (p.id === 'find') return this.search?.tabs ?? [];
    if (p.id === 'devices') return ['Looks', 'Telescopes', 'Film', 'Other'];
    return [];
  }
  /** The second row of tabs. */
  subs(p = this.page): string[] { return p?.id === 'settings' && this.tabs(p)[p.tab] === 'Controls' ? ['Keyboard', 'Gamepad', 'Touch'] : p?.id === 'edit' && p.tab === 0 && p.more && !this.engine?.record ? EDIT_TABS.map(t => t[0]) : p?.id === 'places' && p.tab === 0 && this.pictures.length ? ['Place', 'Day'] : []; }
  /** Rows of tabs over the lines. */
  private levels(p = this.page) { return this.tabs(p).length ? this.subs(p).length ? 2 : 1 : 0; }
  title(p = this.page): string {
    if (!p) return '';
    if (p.id === 'choice') return this.engine?.control(p.control!)?.label ?? '';
    return { edit: this.engine?.name() ?? '', gear: this.engine ? this.engine!.film.deviceInUse(this.engine.session) : '', settings: 'Settings', colours: 'Colours', path: 'Signal path', stage: p.slot ?? '', bodies: 'This system', body: this.engine?.targets().find(t => t.id === p.slot)?.name ?? '', places: 'Places', leaf: 'Guide', find: 'Find', keys: 'Keys', engine: 'Engine', date: '', menu: 'Main menu', universe: this.universe?.title() ?? '', causes: this.universe?.title() ?? '', universes: this.universe?.title() ?? '', made: this.universe?.title() ?? '', picture: '', share: '', strip: '', when: '', maps: '', parts: p.slot === 'drawn' ? 'Drawn by hand' : this.engine!.film.SLOTS.find(s => s[0] === p.slot)?.[1] ?? '', devices: 'Camera' }[p.id];
  }
  /** The page is laid out as pictures side by side. */
  get pictured() { const p = this.page; return !!p && !!this.engine && p.id === 'places' && p.tab === 0; }
  /** The page shows small pictures that are made of the present view. */
  get previewed() { const p = this.page; return p?.id === 'path' || p?.id === 'parts' && p.slot === 'stock' || p?.id === 'devices' && this.tabs()[p.tab] === 'Film'; }
  private held: { key: string; rows: Row[] } | null = null;
  rows(p = this.page): Row[] {
    if (!p) return [];
    // Lists of parts and scenes are long: made once for each change.
    const key = [this.rev, p.id, p.tab, p.sub, p.more, p.q, p.control, p.slot, this.engine?.session.paramsEpoch].join('/');
    if (this.held?.key !== key) this.held = { key, rows: this.make(p) };
    return this.held.rows;
  }
  private make(p: Page): Row[] {
    const e = this.engine;
    if (p.id === 'keys') return this.keyRows();
    if (p.id === 'settings') {
      const tab = this.tabs(p)[p.tab];
      if (tab !== 'About') return e?.settingRows(this, tab!, p.sub ?? 0) ?? [];
      return [...about(() => this.pressVersion()), ...(this.menu && !this.outside ? [{ ...this.menu.entry(), apart: true }] : [])];
    }
    if (p.id === 'engine') return this.engineRows();
    if (p.id === 'menu') return this.menu?.rows() ?? [];
    if (p.id === 'universe' || p.id === 'causes' || p.id === 'universes' || p.id === 'made') return this.universe?.rows() ?? [];
    if (p.id === 'date') return (p.slot === 'next' ? this.day : this.dates)?.rows() ?? [];
    if (p.id === 'strip') return this.pictures.map((x): Row => ({ id: 'strip-' + x.id, name: x.name, text: say.date(x.when, false), picture: x, run: () => this.view(x), does: 'Open' }));
    if (p.id === 'when') { const x = this.pictureOf(p); return x && this.photos ? this.photos.whenRows(x) : []; }
    if (p.id === 'picture' || p.id === 'share') { const x = this.pictureOf(p); return !x || !e ? [] : p.id === 'picture' ? this.pictureRows(x) : this.shareRows(x); }
    if (!e) return [];
    if (p.id === 'maps') return this.worlds!.rows();
    const S = e.session;
    if (p.id === 'choice') return choicesOf(e.control(p.control!)!, this.edits, () => { this.page = this.back.pop() ?? null; this.sound('ok'); this.touch(); });
    if (p.id === 'devices') return [...this.tabs(p)[p.tab] === 'Film' ? [this.camera!.automatic()] : [], ...this.engine!.film.devices(S).filter(d => d.group === this.tabs(p)[p.tab]).map(d => ({ id: 'device-' + d.name, name: d.name, lit: d.inUse, ...(d.group === 'Telescopes' ? { bands: this.engine!.film.bandsOf(d.device) } : {}), ...(d.group === 'Film' && 'film' in d.device ? { image: this.onFilm(d.device.film), sign: { kind: 'picture' as const } } : {}), does: 'Use', run: () => { this.sound('ok'); e.history.edit(() => this.engine!.film.useDevice(S, d.device)); S.customBands = [...S.obs.bandIds]; e.changed(); this.touch(); } }))];
    if (p.id === 'parts' && p.slot === 'drawn') return this.drawing!.rows();
    if (p.id === 'parts') return this.engine!.film.onFilm(S) ? [...p.slot === 'stock' ? [this.camera!.automatic()] : [], ...this.engine!.film.parts(S, p.slot as 'lens').map(x => ({ id: 'part-' + x.id, name: x.name, text: x.needs ? 'with ' + x.needs : undefined, lit: x.inUse, ...(p.slot === 'stock' && x.film ? { image: this.onFilm(x.film), sign: { kind: 'picture' as const } } : {}), does: 'Use', run: () => { this.sound('ok'); e.history.edit(() => this.engine!.film.useFilm(S, x.film!)); e.changed(); this.touch(); } }))] : [];
    if (p.id === 'path') return e.film.steps(S).map((x): Row => ({ id: 'step-' + x.id, name: x.id, text: x.text, held: x.past, image: () => e.previews.tap(x.tap), run: () => this.open('stage', { slot: x.id }, true), does: 'Open', ...(x.id === 'Propagation' ? { step: () => this.passBy(!x.past), remove: () => this.passBy(!x.past) } : {}) }));
    if (p.id === 'stage') {
      const x = e.film.steps(S).find(x => x.id === p.slot)!, rows = [...(x.id === 'Propagation' ? this.from(['directRadiance']) : []), ...this.from(x.controls), ...x.facts.map(([name, text]): Row => ({ id: 'fact-' + name, name, text }))];
      return rows.length ? rows : [{ id: 'fixed', name: 'Fixed by this camera' }];
    }
    if (p.id === 'edit') {
      if (p.tab !== 0 || !p.more || e.record) return this.changes?.tab(p.tab) ?? [];
      const [, test] = EDIT_TABS[p.sub ?? 0] ?? EDIT_TABS[0]!;
      return [...e.controls.filter(c => test(c) && !NOT_HERE.has(c.id) && (c.visibleWhen?.() ?? true)).map(c => rowOf(c, this.edits)), { id: 'more', name: 'Less', run: () => this.changes!.further(false), does: 'Less', apart: true }];
    }
    if (p.id === 'gear') {
      const [name, section] = GEAR_TABS[p.tab]!, rows: Row[] = [];
      if (name === 'Camera') rows.push(this.deviceRow(), this.programRow(), ...this.partRows(), ...this.camera!.onFilm(), ...this.camera!.lamp(), this.pathRow(), { id: 'pictures', name: 'Pictures', text: String(this.pictures.length), run: () => this.open('places', {}, true), does: 'Open' });
      if (name === 'Exposure') rows.push(this.programRow());
      if (name === 'Camera') return [...rows, ...this.from(['focalLength_mm', 'digitalZoom', 'motionBlurStrength'])];
      return [...rows, ...this.section(c => c.tab === 'observation' && c.section === section)];
    }
    // Every body of a star system, and what can be changed of one.
    if (p.id === 'bodies') return e.targets().map((t): Row => ({ id: 'body-' + t.id, name: t.name, text: t.kind, run: () => this.open('body', { slot: t.id }, true), does: 'Open' }));
    if (p.id === 'body') return this.changes?.body(p.slot!) ?? [];
    if (p.id === 'colours') return [this.deviceRow(), ...this.section(c => c.tab === 'observation' && c.section === 'Filters'), ...this.section(c => c.section === 'Other senses')];
    if (p.id === 'places') {
      if (p.tab === 0) return this.pictures.map(x => ({ id: 'picture-' + x.id, name: x.name, text: say.date(x.when), picture: x, ...(p.chosen ? { chosen: p.chosen.has(x.id), run: () => this.mark(x.id), does: p.chosen.has(x.id) ? 'Leave out' : 'Choose' } : { run: () => this.view(x), does: 'Open' }), remove: () => this.removePicture(x) }));
      if (this.tabs(p)[p.tab] === 'Guide') return this.guide!.rows();
      if (this.tabs(p)[p.tab] === 'Scenes') return this.sceneRows();
      return [{ id: 'link', name: 'Copy link to here', run: () => this.heard(this.copyLink(), 'Not copied'), does: 'Copy' }, { id: 'file', name: 'Open a picture file', run: () => this.out.openFile(), does: 'Open' }, ...this.flights!.rows(), ...e.targets().map(t => this.targetRow(t)), ...(e.system ? [{ id: 'galaxy', name: 'Galaxy', text: 'Leave', run: () => this.goTo('galaxy', 'Galaxy'), does: 'Go' }] : []), ...(e.record ? [{ id: 'bodies', name: 'Change this system', run: () => this.open('bodies', {}, true), does: 'Open' }] : []), ...this.starRow(), ...this.section(c => c.tab === 'navigation' && c.section === 'Viewpoints'), ...this.section(c => c.tab === 'navigation' && c.section === 'Camera')];
    }
    if (p.id === 'find') return this.found(p.q ?? '');
    return [];
  }
  private onFilm(id: Parameters<Engine['previews']['film']>[0]) { return () => this.engine!.previews.film(id); }
  private passBy(past: boolean) { const e = this.engine!; e.history.edit(() => e.film.passBy(e.session, past)); e.changed(); this.sound('ok'); }
  pathRow(): Row { return { id: 'path', name: 'Signal path', run: () => this.open('path', {}, true), does: 'Open' }; }
  from(ids: string[]): Row[] { const e = this.engine; return e ? ids.map(i => e.control(i)).filter((c): c is Control => !!c && (c.visibleWhen?.() ?? true)).map(c => rowOf(c, this.edits)) : []; }
  private section(test: (c: Control) => boolean, all = false): Row[] { return this.engine!.controls.filter(c => test(c) && (all || !NOT_HERE.has(c.id)) && (c.visibleWhen?.() ?? true)).map(c => rowOf(c, this.edits)); }
  deviceRow(): Row { const S = this.engine!.session; return { id: 'device', name: 'Camera', text: this.engine!.film.deviceInUse(S), run: () => this.open('devices', { tab: Math.max(0, ['Looks', 'Telescopes', 'Film', 'Other'].indexOf(this.engine!.film.devices(S).find(d => d.inUse)?.group ?? 'Looks')) }, true), does: 'List', step: d => this.nextDevice(d) }; }
  programRow(): Row {
    const e = this.engine!, { now, all } = this.engine!.film.programs(e.session), use = (d: number) => { const n = all[(all.indexOf(now) + d + all.length) % all.length]!; e.history.edit(() => this.engine!.film.useProgram(e.session, n)); e.changed(); };
    return { id: 'program', name: 'Exposes', text: this.engine!.film.PROGRAMS[now], step: use, run: () => use(1), does: '' };
  }
  private partRows(): Row[] { const S = this.engine!.session; return this.engine!.film.onFilm(S) ? this.engine!.film.SLOTS.map(([slot, name]) => ({ id: 'slot-' + slot, name, text: this.engine!.film.partName(S, slot), run: () => this.open('parts', { slot }, true), does: 'List' })) : []; }
  nextDevice(d: number) {
    const e = this.engine!, all = this.engine!.film.devices(e.session), at = all.findIndex(x => x.inUse), group = all[at]?.group ?? 'Looks', same = all.filter(x => x.group === group), n = same[(same.findIndex(x => x.inUse) + d + same.length) % same.length]!;
    e.history.edit(() => this.engine!.film.useDevice(e.session, n.device)); e.session.customBands = [...e.session.obs.bandIds]; e.changed();
  }
  /** The road from the galaxy to a star before the eye. */
  private starRow(): Row[] {
    const e = this.engine!, star = e.aheadStar();
    return star ? [{ id: 'go-star', name: 'Star ahead', text: say.length(star.distance * e.unitM), run: () => { this.page = null; this.back = []; this.sound('ok'); e.goStar(star); this.tell('Star ahead'); }, does: 'Go' }] : [];
  }
  private targetRow(t: { id: string; name: string; kind: string; distance: number }): Row { return { id: 'go-' + t.id, name: t.name, text: say.length(t.distance), run: () => this.goTo(t.id, t.name), does: 'Go' }; }
  goTo(id: string, name: string) { this.page = null; this.back = []; this.sound('ok'); this.engine!.go(id); this.tell(name); if (this.settings.marks === 0 && !this.settings.marksSet) this.change({ marks: 1, marksSet: true }); }
  /** What can be opened, from the one list (listed.ts): the accepted ones, or all of them for who judges them. */
  sceneRows(): Row[] { return this.engine!.lays.sceneRows(this); }
  /** Where a name, a word or a place on the ground leads. */
  found(q: string): Row[] { return this.search?.typed(q) ?? []; }
  /** The next key or button is for this line. */
  await(s: Slot, device: Device) {
    this.quit(); this.listen = { slot: s.id, device }; this.sound('open');
    const take = new Capture(s, device, b => b === 'cancel' ? (this.quit(), this.sound('back')) : this.given(s, b), () => this.sound('no'), Object.keys(this.hands.state().down));
    this.hands.grab = e => take.take(e);
    this.later('listen', 5000, () => this.quit());
  }
  /** Listens no more. */
  quit() { this.listen = null; this.hands.grab = undefined; this.touch(); }
  private given(s: Slot, b: Binding) {
    const why = this.profile.refuse(s.id, b), others = this.profile.clashes(s.id, b);
    if (why) { this.quit(); this.sound('no'); this.tell(why, 'amber', 4000); return; }
    // Whoever had it goes without, and says so in amber.
    for (const o of others) this.profile.clear(o.slot.id, deviceOf(b.input), this.profile.list(o.slot.id, deviceOf(b.input)).indexOf(o.text));
    this.profile.bind(s.id, b); this.keepHands(); this.quit(); this.sound('ok');
  }
  /** The keys stand at their places instead of in a list: where there is room, and keys or buttons to name. */
  lettered(w: number, h: number) { return this.atPlaces = this.page?.id === 'keys' && !!this.engine && !this.engine.mapped && this.hand !== 'touch' && w >= 600 && h >= 330; }
  private atPlaces = false;
  /** What can be done here and now, a dozen at most. */
  private keyRows(): Row[] {
    const e = this.engine, line = (id: ActionId): Row => ({ id: 'key-' + id, name: ACTIONS.find(x => x.id === id)!.label, text: this.sign(id), caps: [this.sign(id)].filter(Boolean), run: () => { this.page = null; this.act(id); }, does: 'Do' });
    const pairs: [string, string, string][] = [['move:up', 'move:down', 'move:whole'], ['move:left', 'move:right', ''], ['rise:+', 'rise:-', ''], ['roll:-', 'roll:+', '']];
    const moving: Row[] = !e ? [] : pairs.slice(0, e.walking ? 3 : e.mode === 'orbit' && e.system ? 3 : 4).filter(([, , whole], i) => this.hand !== 'pad' || whole || i > 1).map(([a, b, whole]) => this.hand === 'pad' && whole ? { id: 'key-' + a, name: 'Move', text: this.sign(whole), caps: [this.sign(whole)] } : { id: 'key-' + a, name: `${slot(a)!.label}, ${slot(b)!.label.toLowerCase()}`, text: `${this.sign(a)} ${this.sign(b)}`, caps: [this.sign(a), this.sign(b)].filter(Boolean) });
    const then: ActionId[] = e?.mapped ? ['map', 'find', 'hide'] : [e?.mode === 'orbit' ? 'fly' : 'orbit', 'shutter', 'find', 'look', 'map', 'marks', 'undo', 'hide'];
    return [...moving, ...then.map(line)].slice(0, 12);
  }

  private clampRow() {
    // What an opened picture says of itself is read, not chosen.
    if (this.page?.id === 'picture') { this.page.row = -1; return; }
    // The strip of seeds is walked, not its lines.
    if (this.changes?.strip) return;
    const p = this.page;
    if (!p) return;
    this.held = null;
    p.sub = Math.min(p.sub ?? 0, Math.max(0, this.subs(p).length - 1));
    const rows = this.rows(p), up = this.levels(p);
    p.row = Math.min(p.row, rows.length - 1);
    if (p.row < 0) p.row = up ? Math.max(p.row, -up) : 0;
    if (rows[p.row]?.head) p.row = this.beyond(p.row, 1) ?? p.row;
  }
  /** The next line that way that can be lit. */
  private beyond(from: number, d: number): number | null { const rows = this.rows(); let i = from + d; while (rows[i]?.head || rows[i]?.result && !rows[i]!.run) i += d; return rows[i] ? i : null; }
  /** Another tab of the first row, from anywhere. Who is on the row stays on it; who is among the lines begins at the first. */
  tab(d: number, to?: number) {
    const p = this.page, n = this.tabs().length;
    if (this.measure) return this.measureBy(this.measure.kind + d);
    if (!p || !n || to !== undefined && to >= n) return;
    const over = p.row < 0 || to !== undefined;
    p.tab = to ?? (p.tab + d + n) % n; p.sub = 0; p.more = false; delete p.chosen; this.anew(over ? -this.levels() : 0);
  }
  /** Another tab of the second row. */
  sub(d: number, to?: number) {
    const p = this.page!, n = this.subs().length;
    if (!n) return;
    const over = p.row < 0 || to !== undefined;
    p.sub = to ?? ((p.sub ?? 0) + d + n) % n; this.anew(over ? -1 : 0);
  }
  private anew(row: number) { const p = this.page!; p.top = 0; p.row = row; this.typing = null; this.listen = null; this.clampRow(); this.sound('move'); this.touch(); }
  move(d: number) {
    const p = this.page!, up = this.levels();
    let to = p.row;
    for (let i = 0; i < Math.abs(d); i++) {
      if (to < 0) to = d < 0 ? Math.max(-up, to - 1) : to < -1 ? to + 1 : this.beyond(-1, 1) ?? to;
      else to = this.beyond(to, Math.sign(d)) ?? (d < 0 && up ? -1 : to);
    }
    if (to === p.row) return this.sound('no');
    this.sure = ''; p.row = to; this.typing = null; this.listen = null; this.sound('move'); this.touch();
  }
  choose(i: number) { const p = this.page!; if (p.row !== i) this.sure = ''; if (p.row !== i && !this.rows()[i]?.head && !(this.rows()[i]?.result && !this.rows()[i]!.run)) { p.row = i; this.typing = null; this.listen = null; this.touch(); } }
  scroll(d: number) { const p = this.page; if (p) this.move(d); }
  runRow(r = this.rows()[this.page!.row]) {
    if (!r) return;
    if (r.type && !r.run) { this.typing = { id: r.id, text: r.typed ?? '' }; this.sound('open'); this.touch(); return; }
    if (r.run) { const beside = this.page?.beside; r.run(); if (beside) this.closePage(); } else this.sound('no');
    this.touch();
  }
  typed(text: string) {
    if (this.console.open) { this.console.input = text.slice(0, 240); this.touch(); return; }
    if (this.typing) { this.typing.text = text.slice(0, 40); this.touch(); }
    else if (this.page?.id === 'find') { this.page.q = text.slice(0, 60); this.page.row = 0; this.page.top = 0; this.touch(); }
  }
  /** Enter in a field. */
  enter() {
    if (this.console.open) {
      const raw = this.console.input.trim();
      if (!raw) { this.console.close(); this.sound('back'); this.touch(); return; }
      this.console.recordSent(raw);
      this.console.input = '';
      if (raw.startsWith('/')) this.heard(this.runCommand(raw), 'The command did not run');
      else this.console.info(raw);
      this.sound('ok');
      this.touch();
      return;
    }
    if (this.typing?.id === 'place') { const to = this.found(this.typing.text).find(r => r.spot); this.sound(to ? 'ok' : 'no'); if (to) { this.typing = null; this.looking = false; to.run!(); } this.touch(); return; }
    if (this.typing) {
      const r = this.rows().find(x => x.id === this.typing!.id), ok = r?.type?.(this.typing.text) ?? false;
      this.sound(ok ? 'ok' : 'no'); if (ok) this.typing = null; this.touch();
    } else this.press('set');
  }

  // ---------------------------------------------------------------- the five

  /** What the five do now. For a while after one came back to another time, Right leads to now; the others keep what they do, unsaid. */
  duty(): Record<Dir, Duty> {
    const d = this.deeds(), P = this.photos;
    if (!P?.arrived || this.fault || this.page || this.measure || P.dropped || !this.engine || this.engine.mapped || this.engine.trip) return d;
    const still = ([, ...deed]: Duty): Duty => ['', ...deed]; return { left: still(d.left), up: still(d.up), down: still(d.down), set: still(d.set), right: ['Now', () => P.toNow()] };
  }
  private deeds(): Record<Dir, Duty> {
    const none: Duty = ['', null], e = this.engine, all = { left: none, right: none, up: none, down: none, set: none } as Record<Dir, Duty>;
    if (this.fault) {
      const f = this.fault, again: Duty = f.retry ? [f.label && f.label !== 'Try again' ? f.label : 'Retry', () => f.retry!(), 'ok'] : none, less = f.retry && e?.lessQuality();
      return { ...all, ...(this.stills ? { left: ['', () => this.stills!.step(-1)], right: ['Next', () => this.stills!.step(1)] } : less ? { right: ['Lower quality', () => { less(); f.retry!(); }, 'ok'] } : {}), down: f.bare ? ['Copy link', () => { this.heard(this.out.copyView?.(globalThis.location?.hash ?? '').then(ok => this.tell(ok ? 'Link copied' : 'Not copied', ok ? 'green' : 'amber')), 'Not copied'); }] : ['Copy report', () => this.copyReport()], set: again };
    }
    if (this.photos?.dropped) return { ...all, set: this.photos.dropped.found ? ['Go', () => this.photos!.go(), 'ok'] : none };
    const p = this.page;
    if (p && p.row >= 0 && this.changes?.strip) return this.changes.seeded.duty();
    if (p?.id === 'leaf') return this.guide!.duty();
    if (p?.id === 'maps') return this.worlds!.duty();
    if (p?.letter !== undefined && this.search) return this.search.pen.duty();
    if (p?.id === 'keys' && this.atPlaces) return all;
    if (this.listen) return all;
    if (p) {
      if (p.id === 'strip') { const x = this.pictures[p.row]; return !x ? all : { left: ['', p.row > 0 ? () => this.move(-1) : null], right: ['Next', p.row < this.pictures.length - 1 ? () => this.move(1) : null], up: x.missing ? none : ['All', () => this.toAlbum(x)], down: x.missing ? ['Remove', () => this.removePicture(x)] : ['Places', () => this.open('places', { tab: this.tabs({ id: 'places' } as Page).indexOf('Scenes') })], set: x.missing ? ['Draw again', () => this.heard(this.drawAgain(x), 'No picture')] : ['Open', () => this.view(x)] }; }
      if (p.id === 'picture') {
        const x = this.pictureOf(), i = this.pictures.findIndex(q => q === x);
        return !x ? all : { left: ['', i > 0 ? () => this.leaf(-1) : null], right: ['Next', i < this.pictures.length - 1 ? () => this.leaf(1) : null], up: ['Share', () => this.open('share', { slot: p.slot }, true)], down: ['Album', () => this.toAlbum(x)], set: ['Go', () => this.photos?.otherTime(x) ? this.open('when', { slot: p.slot, row: 0 }, true) : this.openPicture(x), 'ok'] };
      }
      const rows = this.rows(), r = rows[p.row], pics = this.pictured && rows.length > 0, cols = 3;
      // On a row of tabs: left and right walk it to its ends, down and the middle go on.
      if (p.row < 0) {
        const first = p.row === -this.levels(), at = first ? p.tab : p.sub ?? 0, n = (first ? this.tabs() : this.subs()).length, go = (d: number) => first ? () => this.tab(d) : () => this.sub(d), on = this.changes?.strip ? () => { p.row = 0; this.sound('move'); this.touch(); } : p.row < -1 || this.beyond(-1, 1) !== null ? () => this.move(1) : null;
        return { left: ['', at > 0 ? go(-1) : null], right: ['Next', at < n - 1 ? go(1) : null], up: ['', first ? null : () => this.move(-1)], down: ['Down', on], set: ['', on] };
      }
      if (pics && p.id === 'places') {
        // Left and right go through a line and on to the next; up and down keep to the column.
        const flat = this.albumLines().flatMap(l => l.at), i = flat.indexOf(p.row), up = this.albumStep(p.row, -1), down = this.albumStep(p.row, 1), to = (n: number) => () => { p.row = n; this.sure = ''; this.sound('move'); this.touch(); };
        return { left: ['', i > 0 ? to(flat[i - 1]!) : null], right: ['Next', i < flat.length - 1 ? to(flat[i + 1]!) : null], up: ['', up !== null ? to(up) : to(-1)], down: p.chosen ? ['', down !== null ? to(down) : null] : ['Strip', () => this.open('strip', { row: p.row })], set: [r?.does ?? 'Open', () => this.runRow(r), 'ok'] };
      }
      if (pics) return { left: ['', p.row > 0 ? () => this.move(-1) : null], right: ['Next', p.row < rows.length - 1 ? () => this.move(1) : null], up: ['', () => { if (p.row < cols) { if (this.tabs().length) { p.row = -1; this.touch(); } else this.sound('no'); } else this.move(-cols); }], down: ['', p.row + cols < rows.length ? () => this.move(cols) : null], set: [r?.does ?? 'Go', () => this.runRow(r), 'ok'] };
      // In Find the ways to the side go to another tab, wherever one is; a setting that was found is turned.
      const side = (d: number): Duty => p.id === 'find' && !p.q && !r?.step ? [d > 0 ? 'Next tab' : '', this.tabs()[p.tab + d] ? () => this.tab(d) : null] : r?.right && d > 0 ? r.right : r?.share === (d > 0 ? 1 : 0) ? ['', null] : [r?.turns ? r.turns[d > 0 ? 1 : 0] : r?.share !== undefined ? d > 0 ? 'More' : 'Less' : r?.step && d > 0 ? 'Change' : '', r?.step ? again => r.step!(d, again) : null, 'detent'];
      return {
        up: ['', this.beyond(p.row, -1) !== null || this.levels() ? () => this.move(-1) : null], down: [p.id === 'when' || p.id === 'date' && p.slot || p.beside ? 'Choose' : 'Next', this.beyond(p.row, 1) !== null ? () => this.move(1) : null],
        left: side(-1), right: side(1),
        ...(p.beside && this.tabs().length ? { left: ['', this.tabs()[p.tab - 1] ? () => this.tab(-1) : null], right: ['', this.tabs()[p.tab + 1] ? () => this.tab(1) : null] } as Partial<Record<Dir, Duty>> : {}),
        set: [r?.run ? p.beside ? 'Done' : r.does ?? 'Do' : r?.type ? this.typing ? 'Set' : 'Type' : '', r && (r.run || r.type) ? () => this.typing ? this.enter() : this.runRow(r) : null],
      };
    }
    if (!e) return all;
    if (this.measure && !this.measure.kind) return { ...all, left: ['', () => this.measureBy(-1)], right: ['Next', () => this.measureBy(1)] };
    if (this.measure) { const m = this.measure, by = (x: number, y: number) => (again: boolean) => { const k = again ? 8 : 2, c = e.session.camera; m.at = [Math.min(c.width - 1, Math.max(0, m.at[0] + x * k)), Math.min(c.height - 1, Math.max(0, m.at[1] + y * k))]; this.touch(); };
      return { left: ['', by(-1, 0)], right: ['Move', by(1, 0)], up: ['', by(0, -1)], down: ['', by(0, 1)], set: ['Set point', () => this.point(m.at)] }; }
    if (this.journey?.list || e.riden) return this.journey!.duty();
    if (e.mapped) {
      const t = e.targets(), at = t.findIndex(x => x.id === this.mapPick?.id), n = e.mapSteps().length, hop = (d: number) => t.length ? () => { const x = t[(at < 0 ? d > 0 ? 0 : t.length - 1 : at + d + t.length) % t.length]!; this.mapPick = { id: x.id, name: x.name, distance: e.fromYou(x.id) }; this.sound('move'); this.touch(); } : null, pick = this.mapPick;
      return { left: ['', hop(-1)], right: [t.length ? 'Next' : '', hop(1)], up: [e.mapStep ? 'In' : '', e.mapStep ? () => { e.toStep(e.mapStep - 1); this.mapPick = null; } : null, 'motor'], down: [e.mapStep < n - 1 ? 'Out' : '', e.mapStep < n - 1 ? () => { e.toStep(e.mapStep + 1); this.mapPick = null; } : null, 'motor'],
        set: [pick ? 'Go' : '', pick ? () => this.goPick() : null, 'ok'] };
    }
    if (e.trip) return { ...all, set: ['Stop', () => e.halt(), 'detent'] };
    const m = this.mode;
    if (this.looking && e.system && e.onGround) return { ...this.typing ? all : { ...all, left: ['', this.neighbours().next && (() => this.neighbours().next!(-1))], right: ['Next', this.neighbours().next && (() => this.neighbours().next!(1))], up: e.walking || !e.landable ? none : ['Ground', () => { this.heard(e.landWell(), 'The landing did not begin'); this.tell('Ground'); }, 'ok'], down: ['Planet', () => this.act('orbit')] } as Record<Dir, Duty>, set: this.typing ? ['Go', () => this.enter(), 'ok'] : ['Place', () => { this.typing = { id: 'place', text: e.placeText(true) }; this.sound('open'); this.touch(); }] };
    if ((m === 'orbit' || m === 'fly') && (this.aimed() || this.starred())) { const own = m === 'orbit' ? this.neighbours() : null; return { ...all, ...(own ? { left: ['', own.next && (() => own.next!(-1))] as Duty, right: ['Next', own.next && (() => own.next!(1))] as Duty, up: own.in, down: own.out } : {}), set: ['Go', () => this.goAim(), 'ok'] }; }
    if (m === 'orbit') {
      const near = this.neighbours(), set: Duty = this.looking && e.further().length ? [this.further ? 'Less' : 'More', () => { this.further = !this.further; }, 'detent'] : [this.looking ? 'Close' : 'Look', () => this.look()];
      return { left: ['', near.next && (() => near.next!(-1))], right: ['Next', near.next && (() => near.next!(1))], up: near.in, down: near.out, set };
    }
    if (m === 'fly') { const k = 90; return { left: ['', () => e.look(-k, 0)], right: ['Turn', () => e.look(k, 0)], up: ['Faster', () => e.approach(.35), 'detent'], down: ['Slower', () => e.approach(-.35), 'detent'], set: [this.cruise ? 'Stop' : 'Go', () => { this.cruise = !this.cruise; if (!this.cruise) e.halt(); }, 'detent'] }; }
    if (m === 'time' && this.observe!.on) return this.observe!.duty(this.observe!.on);
    if (m === 'time') return this.day!.duty();
    if (m === 'light') return { up: ['Shorter', () => e.sweep(-.12), 'gauge'], down: ['Longer', () => e.sweep(.12), 'gauge'], left: ['', () => this.nextDevice(-1), 'detent'], right: ['Next look', () => this.nextDevice(1), 'detent'], set: ['Colours', () => this.open('colours')] };
    if (m === 'make') return this.changes!.one()?.duty ?? { ...all, set: ['Values', () => this.open('edit')] };
    // Just after a picture the arrows are about it; the middle takes the next.
    if (m === 'camera' && this.fresh) { const x = this.fresh; return { left: none, right: ['Share', () => { this.view(x, false); this.open('share', { slot: String(x.id) }, true); }], up: ['Open', () => this.view(x, false)], down: ['Album', () => { this.fresh = null; this.open('strip', { row: Math.max(0, this.pictures.indexOf(x)) }); }], set: ['Next picture', () => this.heard(this.shoot(), 'No picture')] }; }
    if (m === 'camera') return this.camera!.duty();
    return all;
  }
  /** What lies beside, inside and outside the place one looks at. Turning and coming nearer have keys, sticks and the pointer of their own. */
  private neighbours(): { next: ((d: number) => void) | null; in: Duty; out: Duty } {
    const e = this.engine!;
    if (e.trip) return { next: null, in: ['', null], out: ['', null] };
    if (e.system) {
      const all = e.ids(), t = e.targets(), now = all.indexOf(e.nearest()?.id ?? ''), to = (d: number) => { const id = all[(now + d + all.length) % all.length]!; this.goTo(id, t.find(x => x.id === id)?.name ?? ''); };
      return { next: all.length > 1 ? to : null, in: e.landable ? ['Land', () => this.comeDown()] : ['', null], out: (s => s ? ['Star system', () => this.goTo(s.id, s.name)] : ['Galaxy', () => this.goTo('galaxy', 'Galaxy')])(e.nearest()?.albedo !== undefined ? t.find(x => x.sun) : undefined) };
    }
    const all = e.scenes, now = all.findIndex(s => s.id === e.session.activeScenario.id), open = (id: string, name: string) => { this.sound('ok'); e.loadScene(id); this.mode = e.mode; this.tell(name, 'green'); };
    return { next: all.length > 1 ? d => { const s = all[(now + d + all.length) % all.length]!; open(s.id, e.nameOf(s)); } : null,
      in: ['Star system', () => { const star = e.aheadStar(); if (star) { this.sound('ok'); e.goStar(star); this.tell('Star ahead'); } else open('system:' + e.session.params.seed, 'Star system'); }], out: ['Map', () => this.act('map')] };
  }
  /** Heights along a line are there where the ground has heights. */
  get measures() { return this.engine?.hasHeights ? [...MEASURES, 'Profile'] : MEASURES; }
  /** Another way to measure; the points of the one before go. */
  measureBy(kind: number) { const m = this.measure!; m.kind = (kind + this.measures.length) % this.measures.length; m.points = []; this.sound('move'); this.touch(); }
  goPick() {
    const e = this.engine!, p = this.mapPick!; if (p.id && this.journey!.open(p.id, p.name)) return;
    this.mapPick = null; e.leaveMap();
    if (p.id) this.goTo(p.id, p.name); else if (p.at) { e.goPoint(p.at); this.tell(p.name); }
  }
  /** Pixels of the picture for one point of the window. */
  get perPoint() { return (this.engine?.session.camera.width ?? 1) / (globalThis.innerWidth || this.engine?.session.camera.width || 1); }
  /** A point chosen on the picture, in its own pixels. */
  point(at: [number, number]) {
    const e = this.engine!, hit = e.pick(...at);
    if (this.measure) { this.measure.at = at; if (!hit) return this.sound('no'); const most = this.measure.kind === 2 ? 3 : 2; if (!this.measure.kind) this.measure.kind = 1; if (this.measure.points.length >= most) this.measure.points = []; this.measure.points.push(hit); this.sound('ok'); }
    else if (e.mapped) {
      const least = this.hand === 'touch' ? 22 * this.perPoint : 24, off = (x: { at: [number, number] | null }) => Math.hypot(x.at![0] - at[0], x.at![1] - at[1]), near = e.targets().filter(x => x.at && off(x) < Math.max(least, e.size(x.id) * e.session.camera.height) && !e.hides(e.sphere(x.id)!.position)), you = e.you();
      // Of several within reach the one whose middle is nearest to the finger, and a small one before the ball it stands before.
      const t = near.sort((a, b) => off(a) / Math.max(least, e.size(a.id) * e.session.camera.height) - off(b) / Math.max(least, e.size(b.id) * e.session.camera.height))[0];
      if (t) this.mapPick = { id: t.id, name: t.name, distance: e.fromYou(t.id) }; else if (!e.system && hit) this.mapPick = { at: hit, name: 'Here', distance: you ? e.span(you, hit) : 0 }; else this.mapPick = null;
      this.sound(this.mapPick ? 'move' : 'back');
    }
    this.touch();
  }
  press(d: Dir, again = false) {
    this.known();
    this.stirred();
    if (!again) { this.lit = d; this.later('lit', 120, () => { this.lit = null; }); }
    // What a fault offers is drawn without waking: its first press counts.
    if ((!this.awake || this.hidden) && !this.fault) { this.wake(); return; }
    if (this.typing && d !== 'set') this.typing = null;
    const [, deed, sound] = this.duty()[d];
    if (!deed) { if (!again) this.sound('no'); return; }
    if (sound) this.sound(sound);
    deed(again); this.touch();
  }

  /** A plain click or tap on the scene: chooses in the map and when measuring, wakes, or closes what is open. */
  pick(at: [number, number]) {
    if (this.running || this.fault || this.opening || this.outside) return;
    if (this.measure || this.engine?.mapped) this.point(at); else if (!this.awake || this.hidden) this.wake(); else if (this.page || this.looking) this.esc(); else if (this.aimAt(at)) return; else { const far = this.engine?.skyAt(...at); if (far) this.tell(far); this.stirred(); }
  }
  /** Chooses the ball under the pointer; once more goes there. A click beside all of them lets it go. */
  private aimAt(at: [number, number]): boolean {
    const e = this.engine; if (!e || e.trip || e.walking) return false;
    if (!e.system) {
      const s = e.starAt(...at), same = s && this.star?.word === s.word; if (!s && !this.star) return false;
      if (same) this.goAim(); else { this.star = s; this.sound(s ? 'move' : 'back'); this.stirred(); this.touch(); }
      return true;
    }
    const reach = (id: string) => Math.max(16, e.size(id) * e.session.camera.height), off = (p: [number, number]) => Math.hypot(p[0] - at[0], p[1] - at[1]);
    const t = e.targets().filter(x => x.at && off(x.at) < reach(x.id)).sort((a, b) => off(a.at!) / reach(a.id) - off(b.at!) / reach(b.id))[0];
    if (!t) { if (!this.aim) return false; this.aim = null; this.sound('back'); this.touch(); return true; }
    if (this.aim === t.id) this.goAim(); else { this.aim = t.id; this.sound('move'); this.stirred(); this.touch(); }
    return true;
  }
  goAim() { const s = this.starred(); if (s) { const { name } = this.engine!.starInfo(s); this.star = null; this.sound('ok'); this.engine!.goStar(s); this.tell(name); return; } const t = this.aimed(); this.aim = null; if (t) this.goTo(t.id, t.name); }
  /** The chosen ball while it is in the picture and nothing lies over the scene. */
  aimed() { const e = this.engine; return this.aim && e?.system && !e.trip && !this.page && !this.measure && !e.mapped && !e.walking ? e.targets().find(t => t.id === this.aim && t.at) ?? null : null; }
  /** The chosen star, while one is in its galaxy and nothing lies over the scene. */
  starred() { const e = this.engine; return this.star && e && !e.system && !e.trip && !this.page && !this.measure && !e.mapped ? this.star : null; }
  /** Digits go into the number that is lit. */
  digit(d: string): boolean { const r = this.page && this.rows()[this.page.row]; if (!r?.type) return false; this.typing = this.typing ? { ...this.typing, text: (this.typing.text + d).slice(0, 40) } : { id: r.id, text: d }; this.stirred(); this.touch(); return true; }
  /** The question put to a controller that has its own order. */
  get question() { return this.learn?.question; }

  /** What the state word in the bottom line says. */
  state(): [string, string] {
    const e = this.engine;
    if (this.fault) return ['', ''];
    if (!e) return [this.wait.bar ? '' : this.starting ?? '', ''];
    if (e.preparing) return ['Preparing', ''];
    const P = this.photos; if (P?.dropped) return ['', ''];
    if (e.riden && this.awake) return this.journey!.state();
    if (e.mapped && e.trip?.name === 'Map') return [e.mapName(), ''];
    if (e.trip) return P?.going ? [P.going.picture.system ? say.brief(e.unix()) : e.trip.name, ''] : [e.trip.name, say.speed(e.speed())];
    if (e.before) return ['Before', ''];
    if (e.again && !this.page) return ['Flight', this.flights!.left];
    if (e.mapped) return [e.mapName(), ''];
    if (this.measure || this.beginning || this.typing?.id === 'place') return ['', ''];
    if (P?.arrived && !this.page) return [say.brief(e.unix()), ''];
    const s = this.listen && slot(this.listen.slot); if (s) return [s.end === 'whole' ? s.action.label : s.label, ''];
    if (this.page) {
      if (this.page.id === 'strip' || this.page.id === 'when') return [(this.page.id === 'when' ? this.pictureOf() : this.pictures[this.page.row])?.name ?? '', ''];
      const p = this.page, x = p.id === 'picture' || p.id === 'share' ? this.pictureOf() : p.id === 'places' && p.tab === 0 ? this.rows()[p.row]?.picture : undefined;
      if (this.changes?.strip) return [p.row >= 0 ? this.engine!.name() : '', ''];
      if (p.id === 'find') return [this.rows()[p.row]?.size ?? '', ''];
      if (p.id === 'maps') return [this.engine!.name(), ''];
      if (p.id === 'settings') return [this.subs()[p.sub ?? 0] ?? this.tabs()[p.tab]!, ''];
      return [p.chosen ? p.chosen.size + ' chosen' : !x ? '' : p.id === 'places' ? x.name : String(Math.abs(x.id)).padStart(3, '0'), ''];
    }
    // Speed and height stand beside the reticle where there is one.
    if (this.mode === 'fly') return [[e.moving ? this.settings.marks ? '' : say.speed(e.speed()) : (e.walking ? 'Walk ' : 'Fly ') + say.speed(e.pace.speedMs()), this.settings.marks ? '' : say.length(e.distance())].filter(Boolean).join(' '), ''];
    if (this.mode === 'time') return this.observe?.on ? [say.brief(e.unix()), ''] : this.day!.state();
    if (this.mode === 'light') return ['Light', this.engine!.film.deviceInUse(e.session)];
    if (this.mode === 'make') return [this.changes!.one()?.text ?? 'Edit', ''];
    if (this.mode === 'camera' && this.fresh) return [String(Math.abs(this.fresh.id)).padStart(3, '0'), ''];
    if (this.mode === 'camera') return [this.camera?.now?.name ?? 'Camera', ''];
    return this.mode === 'orbit' ? [e.name(), ''] : [MODES.find(m => m[0] === this.mode)![1], ''];
  }
}

const fileName = (p: Picture) => `almagest-${p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'picture'}-${Math.abs(p.id)}.png`;

const about = (version: () => void): Row[] => [
  { id: 'about-1', name: 'Almagest', text: buildName(), run: version, does: '' }, { id: 'about-2', name: 'Star spectra: MaStar', text: 'Maraston et al. 2025', apart: true }, { id: 'about-3', name: 'Licence', text: 'CC BY 4.0' },
  { id: 'about-link', name: 'Authors and changes', run: () => { globalThis.open?.('./mastar.txt', '_blank', 'noopener'); }, does: 'Open' },
  { id: 'about-votes', name: 'Votes: Galaxy Zoo 2', text: 'Willett et al. 2013', apart: true, run: () => { globalThis.open?.('./votes/NOTICE.txt', '_blank', 'noopener'); }, does: 'Open' },
];
/** What the keys still do in the menu: they walk it, and the developer's own. */
const OUTSIDE = new Set<ActionId>(['up', 'down', 'left', 'right', 'accept', 'back', 'tabBack', 'tabNext', 'jump', 'save', 'several', 'erase', 'numbers', 'engine', 'graph', 'stages', 'bench', 'views', 'report', 'record', 'console', 'command']);
const NOT_HERE = new Set(['scenarioId', 'surprise', 'seed', 'reroll', 'mode', 'lock', 'freeZeroGFly', 'preferHdrDisplay', 'displayGamut']);
export const EDIT_TABS: readonly [string, (c: Control) => boolean][] = [
  ['Shape', c => c.section === 'Structure'], ['Stars', c => c.section === 'Stars & populations' || ['gcSwarm', 'companions'].includes(c.id)], ['Gas', c => c.section === 'Dust & gas'],
  ['Features', c => c.section === 'Features' && !['gcSwarm', 'companions'].includes(c.id)], ['Merger', c => c.section === 'Merger'], ['Lens', c => c.section === 'Lensing'], ['Dark matter', c => c.section === 'Dark matter'], ['Numbers', c => c.section === 'Numbers'],
  ['Sky', c => c.section === 'Sky' || ['distanceMpc', 'redshiftZ'].includes(c.id)],
];
export const GEAR_TABS: readonly [string, string][] = [['Camera', ''], ['Exposure', 'Exposure'], ['Lens', 'Optics'], ['Colours', 'Filters'], ['Sensor', 'Medium'], ['Process', 'Processing'], ['Picture', 'Display']];
