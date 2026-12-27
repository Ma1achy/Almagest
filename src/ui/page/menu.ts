import type { Digicam, PageId } from '../camera/digicam';
import type { Row } from '../drawing/rows/index';
import { cap, meter, METER, room, type Frame, type Laid } from '../drawing/paint';
import { follow, scrollBar } from '../signs/scroll-bar';
import { BLACK, DIM, GREEN, GREY, WHITE, fit, measure, type Dots } from '../drawing/screen';

export class MenuPage {
  shown = false;
  private was = false;
  private inside = false;
  constructor(private readonly m: Digicam) {}

  begin() {
    const e = this.m.world, left = e.shelf.left;
    if (left && e.restore(left.view)) {
      e.entered = left.made && e.shelf.of(left.made) ? left.made : 0;
      this.was = true;
    }
    this.show();
  }
  out() { this.m.universe?.stamp(); this.was = this.inside = true; this.show(); this.m.sound('back'); }
  private show() {
    this.m.rest();
    this.shown = true;
    this.m.world.drift(true);
    this.m.page = this.root();
    this.m.touch();
  }
  root() { return { id: 'menu' as const, tab: 0, row: 0, top: 0 }; }
  goOn() {
    if (this.m.universe?.making) return this.m.sound('no');
    this.m.world.comeBack();
    this.leave();
    this.m.sound('ok');
  }
  leave() {
    this.shown = this.inside = false;
    this.m.world.drift(false);
    this.m.rest();
  }
  back() { if (this.inside) this.goOn(); else this.m.sound('no'); }
  rows(): Row[] {
    const m = this.m, e = m.world, lacking = { text: 'Not in yet', held: true }, U = m.universe!, open = (id: PageId, more = {}) => () => m.open(id, more, true), held = U.making;
    return [
      { id: 'go-on', name: this.was ? 'Continue' : 'Start', ...(this.was ? { text: `${U.name()}, ${e.name()}` } : {}), run: () => this.goOn(), held },
      { id: 'universe', name: 'New universe', run: open('universe') },
      { id: 'universes', name: 'Universes', run: open('universes') },
      { id: 'pictures', name: 'Pictures', ...lacking },
      { id: 'settings', name: 'Settings', ...lacking },
      { id: 'about', name: 'About', ...lacking },
    ];
  }
  frame(f: Frame): Frame { return { ...f, right: f.edge, bottom: f.H - (f.narrow ? 34 : 44), cx: f.narrow ? f.cx : f.edge + 66, cy: f.H + 54 }; }
  draw(d: Dots, f: Frame, laid: Laid): boolean {
    const m = this.m, p = m.page!;
    // Nothing a hand does here is the scene's.
    laid.areas.push({ x: 0, y: 0, w: f.W, h: f.H });
    const rows = m.rows(), bottom = this.column(d, f, laid, rows, p.id === 'menu' ? 'Almagest' : m.title());
    const hint = rows[p.row]?.says;
    if (hint && bottom < f.H - 48) d.text(fit(hint, f.W - 36), f.narrow ? 18 : f.H < 330 ? 30 : 48, bottom + 4, GREY);
    this.foot(d, f, laid);
    laid.said = [m.console.latest()?.text, p.id === 'menu' ? 'Main menu' : m.title(), rows[p.row]?.name, hint].filter(Boolean).join(', ');
    return true;
  }
  private column(d: Dots, f: Frame, laid: Laid, rows: readonly Row[], title: string) {
    const m = this.m, p = m.page!, z = laid.zones, low = f.H < 330, left = f.narrow ? 18 : low ? 30 : 48, home = p.id === 'menu', G = f.narrow ? 7 : 9;
    const x = left;
    const most = f.W - x - (f.narrow ? 6 : 14);
    let k = home && !f.narrow && !low ? 4 : 3; while (k > 1 && measure(title) * k > most) k--;
    const y0 = low ? 18 : Math.round(f.H * (f.narrow ? .13 : .17)); d.text(fit(title, most / k), left, y0, WHITE, k);
    // The names are large, the values too where the longest line has room for it; a name gives way to its value.
    const K = 2, all = Math.max(0, ...rows.map(r => measure(r.name)));
    const extra = (r: Row) => r.share !== undefined ? METER + 8 : r.right ? measure(r.right[0]) + 26 : r.step ? 34 : 10;
    const value = (scale: number) => Math.max(0, ...rows.map(r => r.text && !home ? measure(r.text) * scale + extra(r) : 0));
    const V = !f.narrow && Math.min(all, 70) * K + G * K + value(2) <= most ? 2 : 1;
    const values = Math.min(value(V), most / 2);
    const names = Math.min(all, Math.floor((most - values - G * K) / K));
    const longest = Math.max(0, ...rows.map(r => r.share !== undefined && r.text ? measure(r.text) : 0));
    const pitch = low ? 25 : 32, top = y0 + 9 * k + (low ? 16 : 32), foot = f.H - (low ? 26 : 44), fits = Math.max(1, Math.floor((foot - top) / pitch)), first = follow(p, rows.length, fits);
    const column = x + (names + G) * K, under = home && !low && !(f.narrow && f.H < 420);
    // What stands apart gets a little more room, while there is some.
    const gaps = rows.map((r, i) => i > first && (r.apart || under && rows[i - 1]!.text) ? 14 : 0), spare = top + rows.length * pitch + gaps.reduce<number>((a, b) => a + b, 0) <= foot; let down = 0;
    laid.list = { x: left - 6, y: top - 8, w: most + x - left + 12, h: foot - top + 8 };
    scrollBar(d, m, laid, f.W - (f.narrow ? 7 : 12), top, fits * pitch - 12, rows.length, fits);
    rows.slice(first, first + fits).forEach((r, n) => {
      const i = first + n;
      if (spare) down += gaps[i]!;
      const y = top + n * pitch + down, on = i === p.row;
      const c = r.held ? DIM : r.lit ? GREEN : WHITE;
      const needed = r.text ? measure(r.text) * V + extra(r) : 0;
      const room = most - G * K - Math.min(values, needed);
      const width = r.text && !home ? Math.max(names, Math.floor(room / K)) : most / K;
      const name = fit(r.name, width), w = measure(name) * K, typing = m.typing?.id === r.id ? m.typing : null;
      const valueX = Math.max(x + w + G * K, Math.min(column, x + most - needed));
      if (on) { d.rect(x - 3 * K, y - 2 * K, w + 6 * K, 12 * K, WHITE); d.text(name, x, y, r.held ? DIM : BLACK, K); } else d.text(name, x, y, c, K);
      const act = () => { const again = m.page!.row === i; m.choose(i); if (r.run && (!r.step || again) || again && r.type) m.press('set'); };
      z.push({ id: 'row-' + r.id, label: r.name + (r.text ? ', ' + r.text : ''), x: left - 6, y: y - Math.round((pitch - 8 * K) / 2), w: x - left + Math.min(most, r.text && !home ? valueX - x + measure(r.text) * V + 8 : w + 12), h: pitch - 1, on: r.lit, act });
      if (home) { if (r.text) { if (!under) d.text(fit(r.text, f.W - x - w - 24), x + w + 12, y + 4, GREY); else d.text(fit(r.text, most), x, y + 8 * K + 7, GREY); } return; }
      if (typing) {
        const X = valueX, Y = y + 7 * (K - V), room = Math.min(110 * V, f.W - X - 12); let shown = typing.text; while (shown && measure(shown) * V > room - 6) shown = shown.slice(1);
        const end = d.text(shown, X, Y, WHITE, V); d.rect(end + 1, Y - 1, V, 9 * V, GREEN); d.rect(X, Y + 9 * V + 1, room, V, GREEN);
        z.push({ id: 'type-' + r.id, label: r.name, x: X, y: y - 7, w: room, h: pitch - 2, act: () => {}, field: { text: typing.text, hint: '' } }); return;
      }
      if (!r.text) return;
      const Y = y + 7 * (K - V), end = d.text(fit(r.text, (x + most - valueX - extra(r)) / V), valueX, Y, c, V);
      if (r.share !== undefined) {
        const X = f.narrow ? f.W - METER - 6 : Math.min(f.W - METER - 14, valueX + longest * V + 24);
        meter(d, X, V === 1 ? Y : y + 4, r.share, !!r.held);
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
    return top + Math.min(fits, rows.length) * pitch + down;
  }
  /** The way back; messages and warnings go through the console. */
  private foot(d: Dots, f: Frame, laid: Laid) {
    const m = this.m, y = f.H - 20, x = f.narrow ? 18 : f.H < 330 ? 30 : 48; let at = x;
    if (m.page!.id !== 'menu' || this.inside) {
      const k = m.hand === 'touch' ? '' : m.sign('back'), from = at; if (k) at += cap(d, k, at, y - 2) + 4; at = d.text(m.typing ? 'Cancel' : 'Back', at, y);
      laid.zones.push({ id: 'line-stop', label: 'Back', ...room({ x: from, y: y - 1, w: at - from, h: 10 }), act: () => { m.esc(); } });
    }
  }
}
