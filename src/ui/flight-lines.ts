/** The last flight: flown again, or kept as a file. It comes with the engine. */
import { DT } from '../controls/hands';
import { isFlight, read, write, type Track } from '../controls/track';
import type { Digicam } from './digicam';
import type { Row } from './rows';
import * as say from './say';

export class FlightLines {
  constructor(private readonly m: Digicam) {}
  rows(): Row[] {
    const m = this.m, t = m.engine!.lastFlight; if (!t) return [];
    return [{ id: 'flight-again', name: 'Last flight', text: say.duration(Math.max(1, Math.round(t.steps * DT))), run: () => this.go(t), does: 'Fly' },
      { id: 'flight-save', name: 'Save flight', run: () => { m.out.download(new Blob([write(t)], { type: 'application/json' }), 'almagest-flight.json'); m.sound('saved'); m.tell('Saved', 'green'); }, does: 'Save' }];
  }
  go(t: Track) {
    const m = this.m, e = m.engine!; if (!e.flyAgain(t)) { m.sound('no'); m.tell('This flight cannot be opened', 'amber'); return; }
    m.closePage(); m.mode = e.mode; m.sound('ok'); m.touch();
  }
  known(text: string) { return isFlight(text); }
  /** A file that was dropped or opened. */
  open(text: string) { try { this.go(read(text)); } catch (x) { console.error(x); this.m.sound('no'); this.m.tell('This flight cannot be opened', 'amber'); } }
  /** The bottom line while one is flown. */
  get left() { const a = this.m.engine!.again!; return say.duration(Math.max(0, Math.round((a.track.steps - a.step) * DT))); }
}
