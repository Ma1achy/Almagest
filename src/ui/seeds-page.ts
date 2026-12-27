/** Edit, New seeds: five galaxies, everything rolled again except what was changed. The chosen one is in the scene. It comes with the engine. */
import type { ProceduralGalaxyParams } from '../makers/galaxy/types';
import type { Digicam, Dir, Duty } from './digicam';
import type { PageEngine as Engine } from './page-engine';
import type { Frame, Laid } from './paint';
import type { Row } from './rows';
import { draw, formFrom } from './search-page';
import { BLACK, GREEN, GREY, type Dots } from './screen';

const WIDE = 42, HIGH = 24, STEP = 44;
export class SeedsPage {
  private five: { seed: number; params: ProceduralGalaxyParams }[] = []; private at = -1; private key = '';
  /** Seed of the galaxy one came with, and what was changed of it. */ private first = 0; private kept: Row[] = [];
  constructor(private readonly m: Digicam, private readonly changed: (e: Engine) => Row[]) {}
  private begin(e: Engine) {
    const now = e.session.params, key = e.session.activeScenario.id, chosen = this.five[this.at];
    // Another galaxy by another way, Undo among them: five for that one.
    if (key === this.key && (chosen ? now.seed === chosen.seed : now.seed === this.first)) return;
    this.key = key; this.first = now.seed; this.kept = this.changed(e); this.five = e.kin(now.seed); this.at = -1;
  }
  rows(): Row[] { const e = this.m.engine!; this.begin(e); return this.kept; }
  private choose(i: number) {
    const m = this.m, e = m.engine!; this.begin(e); const x = this.five[i]; if (!x) return m.sound('no');
    // However many are looked at, one Undo leads back.
    e.takeSeed(x.seed, x.params, this.at >= 0); this.at = i; m.sound('move'); m.touch();
  }
  duty(): Record<Dir, Duty> {
    const m = this.m, e = m.engine!; this.begin(e); const n = this.five.length;
    return { left: ['', this.at > 0 ? () => this.choose(this.at - 1) : null], right: ['Choose', this.at < n - 1 ? () => this.choose(this.at + 1) : null], up: ['', () => { m.page!.row = -1; m.sound('move'); m.touch(); }],
      down: ['Five more', () => { this.five = e.kin(this.five.at(-1)?.seed ?? 1); this.at = -1; this.choose(0); }], set: [this.at < 0 ? '' : 'Take', this.at < 0 ? null : () => { this.key = ''; m.closePage(); m.sound('ok'); m.tell(e.name(), 'green'); }] };
  }
  draw(d: Dots, e: Engine, f: Frame, laid: Laid) {
    this.begin(e); const edge = f.narrow ? f.W - 8 : f.cx - 66, y = (f.narrow ? f.cy - 74 : f.H - 31) - 34, n = Math.min(this.five.length, Math.floor((edge - 6) / STEP)), x0 = edge - n * STEP + 2, tilt = e.session.camera.inclDeg;
    this.five.slice(0, n).forEach((g, i) => {
      const x = x0 + i * STEP, on = i === this.at; d.rect(x, y, WIDE, HIGH, BLACK); draw(d, { kind: 'galaxy', form: formFrom(g.params, tilt) }, x, y + 4); d.frame(x, y, WIDE, HIGH, on ? GREEN : GREY);
      laid.zones.push({ id: 'seed-' + i, label: 'Galaxy ' + g.seed, x, y, w: WIDE, h: HIGH, on, act: () => { this.m.page!.row = 0; this.choose(i); } });
    });
    if (n) laid.areas.push({ x: x0 - 6, y: y - 6, w: n * STEP + 10, h: HIGH + 12 });
  }
}
