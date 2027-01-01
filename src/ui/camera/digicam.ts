import { attempt } from '../../core/result';
import { heard } from '../../core/workers/spawn';
import type { ActionId, Context } from '../controls/actions';
import { Hands } from '../controls/hands';
import { Layout, hintFor, words } from '../controls/names';
import type { Family } from '../controls/pads';
import { PLACE, Profile } from '../controls/profile';
import type { searchRows } from '../search/rows';
import type { PicturesPage } from '../picture/page';
import type { MenuPage } from '../page/menu';
import type { UniversePage } from '../universe/page';
import type { PageWorld } from '../page/world';
import type { Row } from '../drawing/rows/index';
import type { SoundId } from '../sound/index';
import { BARE, type Hold } from '../signs/form';
import { Console } from '../commands/console';
import * as say from '../signs/say';

type Dir = 'left' | 'right' | 'up' | 'down' | 'set';
export type PageId = 'menu' | 'find' | 'pictures' | 'universe' | 'causes' | 'universes' | 'made';
export interface Page { id: PageId; tab: number; row: number; top: number; seen?: number; slot?: string }
interface Settings { size: number; effect: 0 | 1 | 2; hand: 0 | 1; units: say.Units }
interface Outside {
  store?: Pick<Storage, 'getItem' | 'setItem'>;
  sound(id: SoundId): void;
  copyText?(text: string): Promise<boolean>;
  download(blob: Blob, name: string): void;
  openFile(): void;
  shake?(strength: number, ms: number): void;
  buzz?(ms: number): void;
}

export class Digicam {
  page: Page | null = null;
  private back: Page[] = [];
  typing: { id: string; text: string } | null = null;
  readonly settings: Settings = { size: 0, effect: 1, hand: 0, units: [0, 0, 0] };
  readonly hands: Hands;
  readonly layout = new Layout(typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform));
  family: Family = 'plain';
  readonly console: Console;
  consoleTyped?: (text: string) => void;
  hold: Hold = BARE;
  sure = '';
  menu: MenuPage | null = null;
  pictures?: PicturesPage;
  find?: ReturnType<typeof searchRows>;
  universe: UniversePage | null = null;
  onTouch?: () => void;
  private lastWarn = '';

  constructor(readonly world: PageWorld, readonly out: Outside, readonly now: () => number = () => performance.now()) {
    this.console = new Console(this.now);
    this.console.onChange = () => this.touch();
    const saved = attempt(() => out.store?.getItem(PLACE), cause => ({ kind: 'controls unavailable', cause }));
    if (!saved.ok) this.console.error(String(saved.error.cause));
    this.hands = new Hands(Profile.read(saved.ok ? saved.value ?? null : null).profile, () => this.context());
    this.hands.onDevice = () => this.touch();
    this.layout.onChange = () => this.touch();
    const settings = attempt(() => JSON.parse(out.store?.getItem('almagest.settings') ?? '{}') as Partial<Settings>,
      cause => ({ kind: 'settings unavailable', cause }));
    if (!settings.ok) this.console.error(String(settings.error.cause));
    else {
      const value = settings.value;
      if (value?.size === 1 || value?.size === 2) this.settings.size = value.size;
      if (value?.effect === 0 || value?.effect === 2) this.settings.effect = value.effect;
      if (value?.hand === 1) this.settings.hand = value.hand;
      const units = value?.units;
      this.settings.units = [2, 3, 2].map((count, i) => Array.isArray(units) && Number.isInteger(units[i]) && units[i]! >= 0 && units[i]! < count ? units[i]! : 0) as say.Units;
    }
    say.use(this.settings.units);
  }
  context(): Context { return this.page ? 'menu' : this.world.mode; }
  get profile() { return this.hands.profile; }
  get hand(): 'keys' | 'pad' | 'touch' { const d = this.hands.device; return d === 'mouse' ? 'keys' : d; }
  sign(id: string): string { const b = hintFor(this.profile.all(id), this.hand === 'touch' ? 'keys' : this.hand); return b ? words(b, this.layout, this.family) : ''; }
    get outside() { return !!this.menu?.shown; }
  touch() { if (this.outside && !this.page) this.page = this.menu!.root(); this.onTouch?.(); }
  tick() {
    const warn = this.universe?.warns()[0] ?? '';
    if (warn && warn !== this.lastWarn) this.console.warn(warn);
    this.lastWarn = warn;
    return this.console.nextTick(this.now());
  }
  rest() { this.page = null; this.back = []; this.typing = null; this.touch(); }
  tell(text: string, colour: 'white' | 'green' | 'amber' = 'white', ms = 2600) {
    this.console.log(text, colour === 'amber' ? 'warning' : 'info', { ms, ...(colour === 'green' ? { tone: 'green' } : {}) });
    this.touch();
  }
  private openConsole(prefix: string) {
    this.console.openWith(prefix); this.sound('open'); this.touch();
    if (!this.console.history) heard(import('../commands/console-history').then(h => { this.console.history = h.paintHistory; this.touch(); }), 'The console did not open');
  }
  sound(id: SoundId) { this.out.sound(id); if (this.hand === 'pad' && this.profile.feel.rumble && (id === 'no' || id === 'shutter')) this.out.shake?.(id === 'no' ? .4 : .6, id === 'no' ? 80 : 120); }

  open(id: PageId, more: Partial<Page> = {}, onTop = false) {
    this.sure = '';
    if (onTop && this.page) this.back.push(this.page); else this.back = [];
    this.page = { id, tab: 0, row: 0, top: 0, ...more };
    this.typing = null;
    this.sound('open');
    this.touch();
  }

  esc(): boolean {
    if (this.console.open) this.console.close();
    else if (this.typing) this.typing = null;
    else if (this.outside && this.page?.id === 'menu') { this.menu!.back(); return true; }
    else if (this.page) this.page = this.back.pop() ?? null;
    else if (this.menu) { this.menu.out(); return true; }
    else return false;
    this.sound('back'); this.touch();
    return true;
  }
  act(id: ActionId, again = false) {
    if (id === 'console') { if (!this.console.open) { this.openConsole(''); return; } this.console.close(); this.sound('back'); this.touch(); return; }
    if (id === 'command') { this.openConsole('/'); return; }
    if (this.console.open) {
      if (id === 'up') { this.console.recall(-1); return; }
      if (id === 'down') { this.console.recall(1); return; }
      if (id === 'accept') { this.enter(); return; }
      if (id === 'back') { this.esc(); return; }
      return;
    }
    if (id === 'up' || id === 'down' || id === 'left' || id === 'right') return this.press(id, again);
    if (id === 'accept') return this.typing ? this.enter() : this.press('set');
    if (id === 'back') { this.esc(); return; }
    this.sound('no');
  }
  title() {
    if (this.page?.id === 'menu') return 'Main menu';
    if (this.page?.id === 'find') return 'Find';
    if (this.page?.id === 'pictures' && this.pictures) return this.pictures.title(this.page.slot);
    return this.universe!.title();
  }
  rows(): Row[] {
    if (!this.page) return [];
    if (this.page.id === 'menu') return this.menu!.rows();
    if (this.page.id === 'find') return this.find?.rows() ?? [];
    if (this.page.id === 'pictures' && this.pictures) return this.pictures.rows(this.page.slot);
    return this.universe!.rows();
  }
  move(by: number) {
    if (!this.page) return;
    const index = this.page.row + by;
    if (!this.rows()[index]) return this.sound('no');
    this.choose(index);
    this.sound('move');
  }
  choose(index: number) {
    if (!this.page || this.page.row === index) return;
    this.sure = '';
    this.page.row = index;
    this.typing = null;
    this.touch();
  }
  press(direction: Dir, again = false) {
    if (!this.page) return;
    if (direction !== 'set') this.typing = null;
    if (direction === 'up' || direction === 'down') return this.move(direction === 'up' ? -1 : 1);
    const row = this.rows()[this.page.row];
    if (!row || row.held) return this.sound('no');
    if (direction === 'set') {
      if (this.typing) return this.enter();
      if (row.run) row.run();
      else if (row.type) { this.typing = { id: row.id, text: row.typed ?? '' }; this.sound('open'); }
      else this.sound('no');
    } else if (direction === 'right' && row.right) row.right[1]();
    else if (row.step) { row.step(direction === 'right' ? 1 : -1, again); this.sound('detent'); }
    else if (!again) this.sound('no');
    this.touch();
  }
  typed(text: string) {
    if (this.console.open) { this.console.input = text.slice(0, 240); this.consoleTyped?.(this.console.input); this.touch(); return; }
    if (this.typing) { this.typing.text = text.slice(0, 40); this.touch(); }
  }
  enter() {
    if (this.console.open) {
      const raw = this.console.input.trim();
      if (!raw) { this.console.close(); this.sound('back'); this.touch(); return; }
      this.console.recordSent(raw);
      this.console.input = '';
      if (raw.startsWith('/')) this.runCommand(raw);
      else this.console.info(raw);
      this.sound('ok');
      this.touch();
      return;
    }
    if (this.typing) {
      const r = this.rows().find(x => x.id === this.typing!.id), ok = r?.type?.(this.typing.text) ?? false;
      this.sound(ok ? 'ok' : 'no'); if (ok) this.typing = null; this.touch();
    } else this.press('set');
  }
  digit(d: string): boolean { const r = this.page && this.rows()[this.page.row]; if (!r?.type) return false; this.typing = this.typing ? { ...this.typing, text: (this.typing.text + d).slice(0, 40) } : { id: r.id, text: d }; this.touch(); return true; }

  runCommand(line: string) {
    const agent = window.almagest;
    if (!agent) return this.console.error('The console is not ready');
    heard(agent.run(line).then(answer => { this.console.info(answer); }), 'The command did not run');
  }
}
