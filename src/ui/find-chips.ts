import { heard } from '../core/spawn';
import type { Found, Open } from '../search/tagged';
import type { SearchClient } from '../search/worker';
import type { Digicam } from './digicam';
import { askedOf, offered, TAG_SIFT_WORDS } from './find-tags';
import { Sift } from './sift';
import type { Dots } from './screen';
import type { Zone } from './paint';
import { drawField, drawLines, type Chip, type Hand } from './tag-draw';

const MOST_FOUND = 40;

export class FindChips {
  readonly sift: Sift;
  found: Found[] = []; busy = false; failed = false;
  private asked = ''; private open: Open | null = null; private openFor = '';
  constructor(private readonly m: Digicam, private readonly client: () => SearchClient | null, private readonly counting: () => boolean) {
    this.sift = new Sift(() => { const p = m.page; if (p?.id === 'find') { p.row = 0; p.top = 0; } m.touch(); });
    this.sift.words = TAG_SIFT_WORDS;
  }
  get on() { return this.sift.chips.length > 0; }
  reset() { if (this.on || this.sift.q) this.sift.clear(); this.asked = this.openFor = ''; this.open = null; this.found = []; this.busy = this.failed = false; }
  left() { this.asked = ''; this.busy = false; }
  moved() { this.left(); this.openFor = ''; }
  answers(): Found[] {
    const c = this.client(), question = askedOf(this.sift), key = JSON.stringify(question);
    if (!c || key === this.asked) return this.found;
    this.asked = key; this.found = []; this.busy = true; this.failed = false;
    heard((async () => {
      try {
        for await (const x of c.find(question, { max: MOST_FOUND })) { if (this.asked !== key) return; if ('id' in x) { this.found.push(x); this.m.touch(); } }
      } catch (e) { console.error(e); if (this.asked === key) { this.failed = true; this.m.console.error('Search failed'); } }
      finally { if (this.asked === key) { this.busy = false; this.m.touch(); } }
    })(), 'The search could not go on');
    return this.found;
  }
  empties(): string | null { const id = this.open?.without.find(t => t.count > 0)?.id; return this.sift.chips.find(c => c.word.id === id)?.word.name ?? null; }
  private offers(): Chip[] {
    const c = this.client(), question = askedOf(this.sift), key = JSON.stringify(question);
    if (c && key !== this.openFor && !this.counting()) {
      this.openFor = key;
      heard(c.open(question).then(open => { if (this.openFor !== key) return; if (!open) { this.openFor = ''; return; } this.open = open; this.m.touch(); }), 'The tags could not be counted');
    }
    this.sift.q = this.m.page?.q ?? '';
    return this.open ? offered(this.sift, this.open) : [];
  }
  private get hand(): Hand { return { press: id => { const p = this.m.page; if (p?.q) p.q = ''; this.sift.q = ''; this.sift.press(id); this.m.sound('ok'); }, deny: id => { this.sift.deny(id); this.m.sound('ok'); } }; }
  field(d: Dots, right: number, y: number, most: number, z: Zone[], finger: number): boolean {
    if (!this.on) return false;
    drawField(d, this.sift.chips.map(c => ({ id: c.word.id, name: c.word.name, on: !c.not, not: c.not })), this.m.page?.q ?? '', right, y - 4, most, z, this.hand, 'Name, kind, place or date', finger);
    return true;
  }
  lines(d: Dots, right: number, y: number, most: number, lines: number, z: Zone[], finger: number): number { return drawLines(d, this.offers(), right, y, most, lines, z, this.hand, finger); }
}
