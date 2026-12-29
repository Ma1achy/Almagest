/** The names a visitor gave to worlds and stars, kept on this device, so that Find leads to them from anywhere. In the system itself a name is a change like any other (universe/systems/edit.ts). */
import { soundStar, type GalaxyAt, type StarAt, type Where } from './where';

const KEY = 'almagest.own-names', MOST = 500, LONGEST = 40;
/** Without signs that cannot be seen and without line breaks. */
const clean = (s: string) => Array.from(s.normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim()).slice(0, LONGEST).join('');
interface Own { galaxy: GalaxyAt; star: StarAt; body: string; name: string }
type Kept = Pick<Storage, 'getItem' | 'setItem'>;
export class OwnNames {
  private all: Own[];
  constructor(private readonly store?: Kept) { let text: string | null = null; try { text = store?.getItem(KEY) ?? null; } catch { /* not allowed here */ } this.all = OwnNames.read(text); }
  /** Only what is well formed. */
  private static read(text: string | null): Own[] {
    let v: unknown; try { v = JSON.parse(text ?? '[]'); } catch { return []; }
    return (Array.isArray(v) ? v as (Partial<Own> | null)[] : []).slice(-MOST).flatMap(x => {
      const name = typeof x?.name === 'string' ? clean(x.name) : '';
      try { return x && name && x.galaxy && typeof x.galaxy === 'object' && ('scene' in x.galaxy || 'cell' in x.galaxy) && x.star && soundStar(x.star) && /^[A-Za-z0-9-]{1,12}$/.test(x.body ?? '') ? [{ galaxy: x.galaxy, star: x.star, body: x.body!, name }] : []; } catch { return []; }
    });
  }
  private same(x: Own, galaxy: GalaxyAt, seed: number) { return x.star.seed === seed && JSON.stringify(x.galaxy) === JSON.stringify(galaxy); }
  /** An empty name forgets it. */
  set(galaxy: GalaxyAt, star: StarAt, body: string, name: string) {
    const t = clean(name); this.all = [...this.all.filter(x => !(this.same(x, galaxy, star.seed) && x.body === body)), ...t ? [{ galaxy, star, body, name: t }] : []].slice(-MOST);
    try { this.store?.setItem(KEY, JSON.stringify(this.all)); } catch { /* for this visit */ }
  }
  /** As changes to the system of that star. */
  of(galaxy: GalaxyAt, seed: number): Record<string, string> { return Object.fromEntries(this.all.filter(x => this.same(x, galaxy, seed)).map(x => [`${x.body}.name`, x.name])); }
  list(): { name: string; where: Where & { star: StarAt; body: string } }[] { return this.all.map(x => ({ name: x.name, where: { galaxy: x.galaxy, star: x.star, body: x.body } })).reverse(); }
}
