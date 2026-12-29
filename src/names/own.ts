/** The names a visitor gave to worlds and stars, kept on this device, so that Find leads to them from anywhere. In the system itself a name is a change like any other (universe/systems/edit.ts). */
import { USUAL_UNIVERSE } from './universe';
import { galaxyKey, starKey, soundStar, type GalaxyAt, type StarAt, type Where } from './where';

const KEY = 'almagest.own-names', MOST = 500, LONGEST = 40;
/** Without signs that cannot be seen and without line breaks. */
const clean = (s: string) => Array.from(s.normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim()).slice(0, LONGEST).join('');
interface Own { universe?: number; galaxy: GalaxyAt; star: StarAt; body: string; name: string }
type Kept = Pick<Storage, 'getItem' | 'setItem'>;
export class OwnNames {
  private all: Own[];
  constructor(private readonly store?: Kept, private readonly universe: () => number = () => USUAL_UNIVERSE) { let text: string | null = null; try { text = store?.getItem(KEY) ?? null; } catch { /* not allowed here */ } this.all = OwnNames.read(text); }
  /** Only what is well formed. */
  private static read(text: string | null): Own[] {
    let v: unknown; try { v = JSON.parse(text ?? '[]'); } catch { return []; }
    return (Array.isArray(v) ? v as (Partial<Own> | null)[] : []).slice(-MOST).flatMap(x => {
      const name = typeof x?.name === 'string' ? clean(x.name) : '';
      try { return x && name && x.galaxy && typeof x.galaxy === 'object' && ('scene' in x.galaxy || 'cell' in x.galaxy) && x.star && soundStar(x.star) && /^[A-Za-z0-9-]{1,12}$/.test(x.body ?? '') ? [{ universe: x.universe, galaxy: x.galaxy, star: x.star, body: x.body!, name }] : []; } catch { return []; }
    });
  }
  private same(x: Own, galaxy: GalaxyAt, star: StarAt | number) {
    return (x.universe ?? USUAL_UNIVERSE) === this.universe() && galaxyKey(x.galaxy) === galaxyKey(galaxy) && (typeof star === 'number' ? x.star.seed === star : starKey(x.star) === starKey(star));
  }
  /** An empty name forgets it. */
  set(galaxy: GalaxyAt, star: StarAt, body: string, name: string) {
    const t = clean(name); this.all = [...this.all.filter(x => !(this.same(x, galaxy, star) && x.body === body)), ...t ? [{ universe: this.universe(), galaxy, star, body, name: t }] : []].slice(-MOST);
    try { this.store?.setItem(KEY, JSON.stringify(this.all)); } catch { /* for this visit */ }
  }
  /** As changes to the system of that star. */
  of(galaxy: GalaxyAt, star: StarAt | number): Record<string, string> {
    const found = this.all.filter(x => this.same(x, galaxy, star));
    if (typeof star === 'number' && new Set(found.map(x => starKey(x.star))).size > 1) return {};
    return Object.fromEntries(found.map(x => [`${x.body}.name`, x.name]));
  }
  list(): { name: string; where: Where & { star: StarAt; body: string } }[] { return this.all.filter(x => (x.universe ?? USUAL_UNIVERSE) === this.universe()).map(x => ({ name: x.name, where: { galaxy: x.galaxy, star: x.star, body: x.body } })).reverse(); }
}
