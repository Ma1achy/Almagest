/**
 * The main menu: the place outside every universe, with no wheel and no camera words. Behind it stands the last view, turning slowly. It has pages
 * of its own at the left (the menu, a new universe, the saved ones, one of them); settings and pictures open beside it as they are inside.
 *
 * It comes with the engine (`Digicam.attach`). `begin` opens it at the start, `out` from inside; whatever leads to a place ends it (`Engine.entering`).
 */
import type { Digicam, PageId } from './digicam';
import type { Row } from './rows';
import { cap, meter, METER, room, type Frame, type Laid } from './paint';
import { draw as sign } from './search-page';
import { AMBER, BLACK, DIM, GREEN, GREY, WHITE, fit, measure, type Dots } from './screen';
import { commonIn, type Common } from '../universe/common';
import type { SavedView } from './engine';

/** Pages it draws itself. */
const OWN: readonly PageId[] = ['menu', 'universe', 'causes', 'universes', 'made'];
/** Pages that fill the window: nothing stands beside them. */
const WHOLE: readonly PageId[] = ['picture', 'share', 'when', 'strip'];

export class MenuPage {
  /** One is outside. */ shown = false;
  /** There is a view to go on from. */ private was = false; /** One came from inside: Esc leads back there. */ private inside = false;
  /** The view behind the menu, with what its universe has; and whether another stands there now, for who chooses a new universe. */
  private view: { at: SavedView; how: Common; label: string } | null = null; private away = false; private own_ = false;
  constructor(private readonly m: Digicam) {}

  // ---------------------------------------------------------------- in and out

  /** The start of a visit: the last view stands behind, where there is one. */
  begin() {
    const e = this.m.engine!, l = e.shelf.left, u = l && e.shelf.of(l.made);
    if (l && e.restore(l.view, false, u ? commonIn(u) : undefined)) { e.history.forget(); e.entered = l.made; this.was = true; this.m.mode = e.mode; }
    this.show();
  }
  /** Out of the universe one is in. */
  out() { this.m.universe?.stamp(); this.was = this.inside = true; this.show(); this.m.sound('back'); }
  private show() { const m = this.m, e = m.engine!; this.view = { at: e.saved(), how: e.common, label: `${m.universe!.name()}, ${e.name()}` }; this.away = false; m.rest(); m.hidden = false; m.awake = true; this.shown = true; e.drift(true); m.page = this.root(); m.touch(); }
  root() { return { id: 'menu' as const, tab: 0, row: 0, top: 0 }; }
  /** Back to where one was, from where the view has turned to. */
  goOn() {
    const m = this.m, e = m.engine!; if (m.universe?.making) return m.sound('no');
    if (this.away) this.lay(); this.end(() => e.comeBack()); m.sound('ok');
  }
  /** Another scene comes behind the menu; `putBack` brings the first one again. */
  goAway() { this.away = true; }
  putBack() { const go = () => { if (this.away && this.shown) { this.lay(); this.m.touch(); } }; if (!this.away || !this.shown) return; if (this.m.out.hold) this.m.out.hold(go); else go(); }
  private lay() { const e = this.m.engine!, v = this.view!; this.away = false; this.own_ = true; e.drift(false); e.restore(v.at, false, v.how); e.history.forget(); this.own_ = false; e.drift(true); }
  /** Into the scene that stands behind the menu now. */
  goInto() { this.away = false; this.end(() => this.m.engine!.comeBack()); }
  /** Something else leads into a place: the menu is over. */
  leave() { if (this.shown && !this.own_) this.end(() => this.m.engine!.drift(false)); }
  private end(then: () => void) { const m = this.m; this.shown = this.away = this.inside = false; then(); m.rest(); m.mode = m.engine!.mode; m.touch(); }
  /** Esc in the menu itself. */
  back() { if (this.inside) this.goOn(); else this.m.sound('no'); }

  // ---------------------------------------------------------------- lines

  rows(): Row[] {
    const m = this.m, e = m.engine!, U = m.universe!, open = (id: PageId, more = {}) => () => m.open(id, more, true), held = U.making;
    return [
      { id: 'go-on', name: this.was ? 'Continue' : 'Start', ...(this.was ? { text: this.away ? this.view!.label : `${U.name()}, ${e.name()}` } : {}), run: () => this.goOn(), held },
      { id: 'universe', name: 'New universe', run: open('universe') },
      { id: 'universes', name: 'Universes', run: open('universes') },
      { id: 'pictures', name: 'Pictures', run: open('places') },
      { id: 'settings', name: 'Settings', run: open('settings') },
      { id: 'about', name: 'About', run: open('settings', { tab: m.tabs({ id: 'settings', tab: 0, row: 0, top: 0 }).indexOf('About') }) },
    ];
  }
  /** The line inside that leads here. */
  entry(): Row { return { id: 'main-menu', name: 'Main menu', run: () => this.out(), does: 'Open' }; }

  // ---------------------------------------------------------------- the picture

  get own() { return OWN.includes(this.m.page?.id ?? 'menu'); }
  /** Lists that open beside the menu have the whole height: no wheel stands under them. */
  frame(f: Frame): Frame { return { ...f, right: f.edge, bottom: f.H - (f.narrow ? 34 : 44), cx: f.narrow ? f.cx : f.edge + 66, cy: f.H + 54 }; }
  /** True when that was all there is to draw. */
  draw(d: Dots, f: Frame, laid: Laid): boolean {
    const m = this.m, p = m.page!, own = this.own;
    // Nothing a hand does here is the scene's.
    laid.areas.push({ x: 0, y: 0, w: f.W, h: f.H });
    if (!own) { if (!f.narrow && f.H >= 330 && f.W >= 560 && !WHOLE.includes(p.id)) this.column(d, f, laid, this.rows(), 'Almagest', p.id === 'places' ? 'pictures' : p.id === 'settings' ? p.tab === 3 ? 'about' : 'settings' : ''); return false; }
    this.column(d, f, laid, m.rows(), p.id === 'menu' ? 'Almagest' : m.title(), null); if (p.id === 'causes') this.sheet(d, f); this.foot(d, f, laid);
    laid.said = [m.told?.text, p.id === 'menu' ? 'Main menu' : m.title(), m.rows()[p.row]?.name].filter(Boolean).join(', ');
    return true;
  }
  /** A title and its lines, large, from the left. `lit`: beside another page, the line that led there. */
  private column(d: Dots, f: Frame, laid: Laid, rows: readonly Row[], title: string, lit: string | null) {
    const m = this.m, p = m.page!, z = laid.zones, low = f.H < 330, x = f.narrow ? 18 : low ? 30 : 48, home = lit !== null || p.id === 'menu', most = f.W - x - (f.narrow ? 6 : 14), G = f.narrow ? 5 : 9;
    let k = home && !f.narrow && !low ? 4 : 3; while (k > 1 && measure(title) * k > most) k--;
    const y0 = low ? 18 : Math.round(f.H * (f.narrow ? .13 : .17)); d.text(fit(title, most / k), x, y0, WHITE, k);
    // The names are large, the values too where the longest line has room for it; a name gives way to its value.
    const K = 2, wide = Math.max(0, ...rows.map(r => r.text && !home ? measure(r.text) + (r.share === undefined ? 0 : METER / 2 + 8) : 0)), all = Math.max(0, ...rows.map(r => measure(r.name))), V = (Math.min(all, 60) + wide) * 2 + 50 > most ? 1 : 2, sliders = rows.some(r => r.share !== undefined), said = Math.max(0, ...rows.map(r => r.text && !home ? measure(r.text) : 0)), names = Math.min(all, Math.floor((most - (!said ? 0 : f.narrow && sliders ? said + 8 + METER + G * K : wide * V + 44)) / K));
    const pitch = low ? 25 : 32, top = y0 + 9 * k + (low ? 16 : 32), foot = f.H - (low ? 26 : 44), fits = Math.max(1, Math.floor((foot - top) / pitch)), first = lit === null ? p.top = Math.max(0, Math.min(Math.max(p.top, p.row - fits + 1), p.row, rows.length - fits)) : 0;
    const column = x + (names + G) * K, under = home && !low && !(f.narrow && f.H < 420);
    // What stands apart gets a little more room, while there is some.
    const gaps = rows.map((r, i) => i > first && (r.apart || under && rows[i - 1]!.text) ? 14 : 0), spare = top + rows.length * pitch + gaps.reduce<number>((a, b) => a + b, 0) <= foot; let down = 0;
    if (lit === null) laid.list = { x: x - 6, y: top - 8, w: most + 12, h: foot - top + 8 };
    if (first > 0) d.icon('tri-up', x - 14, top, GREY); if (first + fits < rows.length) d.icon('tri-down', x - 14, top + (fits - 1) * pitch, GREY);
    rows.slice(first, first + fits).forEach((r, n) => {
      const i = first + n; if (spare) down += gaps[i]!; const y = top + n * pitch + down, name = fit(r.name, names), on = lit === null && i === p.row, c = r.held ? DIM : r.id === lit || r.lit ? GREEN : WHITE, w = measure(name) * K, typing = lit === null && m.typing?.id === r.id ? m.typing : null;
      if (on) { d.rect(x - 3 * K, y - 2 * K, w + 6 * K, 12 * K, WHITE); d.text(name, x, y, r.held ? DIM : BLACK, K); } else d.text(name, x, y, c, K);
      const act = () => { if (lit !== null) { m.page = this.root(); m.page.row = i; } const again = m.page!.row === i; m.choose(i); if (r.run && (!r.step || again) || again && r.type) m.press('set'); };
      z.push({ id: 'row-' + r.id, label: r.name + (r.text ? ', ' + r.text : ''), x: x - 6, y: y - Math.round((pitch - 8 * K) / 2), w: Math.min(most, r.text && !home ? column - x + measure(r.text) * V + 12 : w + 12), h: pitch - 1, on: r.lit, act });
      if (home) { if (r.text) { if (!under) d.text(fit(r.text, f.W - x - w - 24), x + w + 12, y + 4, GREY); else d.text(fit(r.text, most), x, y + 8 * K + 7, GREY); } return; }
      if (typing) {
        const X = column, Y = y + 7 * (K - V), room = Math.min(110 * V, f.W - X - 12); let shown = typing.text; while (measure(shown) * V > room - 6) shown = shown.slice(1);
        const end = d.text(shown, X, Y, WHITE, V); d.rect(end + 1, Y - 1, V, 9 * V, GREEN); d.rect(X, Y + 9 * V + 1, room, V, GREEN);
        z.push({ id: 'type-' + r.id, label: r.name, x: X, y: y - 7, w: room, h: pitch - 2, act: () => {}, field: { text: typing.text, hint: '' } }); return;
      }
      if (!r.text) return;
      const Y = y + 7 * (K - V), end = d.text(fit(r.text, (f.W - column - (r.share === undefined ? 26 : METER + (f.narrow ? 12 : 26))) / V), column, Y, c, V);
      if (r.share !== undefined) {
        const X = Math.min(f.W - METER - (f.narrow ? 6 : 14), column + Math.max(0, ...rows.map(q => q.text ? measure(q.text) : 0)) * V + 24); meter(d, X, V === 1 ? Y : y + 4, r.share, !!r.held);
        if (r.set) z.push({ id: 'meter-' + r.id, label: r.name + ' from least to most', x: X - 2, y: y - 7, w: METER + 4, h: pitch - 2, act: () => {}, slide: (sx, _y, again) => { m.choose(i); r.set!(Math.min(1, Math.max(0, (sx * (METER + 4) - 4) / (METER - 4))), again); } });
      } else if (r.right) {
        // It belongs to the value, so it stands beside it.
        const [word, go] = r.right, X = end + 12, w = measure(word), Y = y + 7 * (K - 1); d.icon('tri-right', X, Y + 1, on ? WHITE : GREY); d.text(word, X + 9, Y, on ? WHITE : GREY);
        z.push({ id: 'more-' + r.id, label: r.name + ', ' + word, x: X - 4, y: y - 7, w: w + 18, h: pitch - 2, act: () => { m.choose(i); go(); } });
      } else if (on && r.step) {
        // What the arrow keys do, for a finger and a mouse as well.
        const at = Y + 4 * V - 3; d.icon('tri-left', end + 7, at, WHITE); d.icon('tri-right', end + 21, at, WHITE);
        z.push({ id: 'less-' + r.id, label: r.name + ', the one before', x: end + 2, y: y - 7, w: 14, h: pitch - 2, act: () => m.press('left') }, { id: 'more-' + r.id, label: r.name + ', the next one', x: end + 17, y: y - 7, w: 14, h: pitch - 2, act: () => m.press('right') });
      }
    });
  }
  /** What the causes make of real stars: a few worlds, and how many stars have what. At the right, or under the lines on a narrow screen. */
  private sheet(d: Dots, f: Frame) {
    const n = this.m.universe!.worlds(); if (!n) return;
    const low = f.H < 330, across = f.narrow ? Math.floor((f.W - 32) / 44) : low ? 3 : 4, w = across * 44, x = f.narrow ? 16 : f.W - w - (low ? 24 : 48), top = f.narrow ? Math.round(f.H * .13) + 27 + 32 + 32 * (this.m.rows().length + 1) + 6 : low ? 45 : Math.round(f.H * .17) + 59;
    const said = [`${n.planets} of ${n.stars} stars with planets`, `${n.giants} with a giant`, `${n.seas} with a sea`], lines = Math.max(1, Math.min(low ? 5 : 6, Math.floor((f.H - 44 - top - 16 - 12 * said.length) / 19)));
    if (f.H - 44 - top < 40) return;
    n.worlds.slice(0, across * lines).forEach((s, i) => sign(d, s, x + i % across * 44, top + Math.floor(i / across) * 19));
    const y = top + Math.max(1, Math.ceil(Math.min(n.worlds.length, across * lines) / across)) * 19 + 8; said.forEach((t, i) => { if (y + i * 12 < f.H - 32) d.text(t, x + 4, y + i * 12, GREY); });
  }
  /** What is told, and the way back. */
  private foot(d: Dots, f: Frame, laid: Laid) {
    const m = this.m, t = m.told, y = f.H - 20, x = f.narrow ? 18 : f.H < 330 ? 30 : 48; let at = x;
    if (m.page!.id !== 'menu' || this.inside) {
      const k = m.hand === 'touch' ? '' : m.sign('back'), from = at; if (k) at += cap(d, k, at, y - 2) + 4; at = d.text(m.typing ? 'Cancel' : 'Back', at, y);
      laid.zones.push({ id: 'line-stop', label: 'Back', ...room({ x: from, y: y - 1, w: at - from, h: 10 }), act: () => { m.esc(); } }); at += 14;
    }
    const warn = t ? '' : m.universe?.warns()[0] ?? ''; if (warn) d.text(fit(warn, f.W - at - 8), at, y, AMBER);
    if (t) d.text(fit(t.text, f.W - at - 8), at, y, t.colour === 'green' ? GREEN : t.colour === 'amber' ? AMBER : WHITE);
  }
}
