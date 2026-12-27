// Names, and back. Every name is a function of the universe's seed and the address, so all who look see the same one.
//
// Words of regions and galaxies are whole numbers written in sounds (sounds.ts), and the numbers are the address in parts: `Loronot,
// Kepea` is the galaxy Loronot in the region Kepea, and is found from anywhere with no list. A star has no address one could write as a word:
// its word comes from its seed, many stars bear it, and the way back goes through the stars at hand (search/find.ts) or its number.
import type { Address, Vec3 } from '../universe/interface';
import { TILE } from '../universe/interface';
import type { Sky } from '../universe/catalogue';
import type { Body, StarSystem } from '../universe/systems/record';
import { cellOf, shellOf } from './saving/pack';
import { realOf } from './saving/real';
import { Lexicon, shuffle, TONGUES } from './place/sounds';
import { mix } from './mix';
import { isAddress, worldKind, type GalaxyAt, type StarAt, type Where } from './place/where';
import { MOON, RINGED, WORLD } from './words';

/** Side of a region, Mpc. */
export const REGION = 256;
export interface Named { /** As one would say it. */ name: string; /** With all it lies in, outermost last. */ full: string }

const floor = (c: readonly number[], n: number) => c.map(v => Math.floor(v / n)) as Vec3;
const wrap = (v: number, n: number) => ((v % n) + n) % n;
const high = (n: number) => Math.floor(n / 4294967296);
/** Text as a number, for scenes that have no address. */
const textKey = (s: string) => mix(...Array.from(s, c => c.codePointAt(0)!));

/** Two peoples named the galaxies of a region: even numbers have words of the one, odd ones of the other. A word both could make is the first one's. */
class Speech {
  constructor(private readonly a: Lexicon, private readonly b: Lexicon) {}
  private readonly his = (w: string) => this.a.reads(w);
  word(n: number) { return n & 1 ? this.b.word((n - 1) / 2, this.his) : this.a.word(n / 2); }
  index(w: string) { const n = this.a.index(w); if (n !== null) return 2 * n; const m = this.b.index(w, this.his); return m === null ? null : 2 * m + 1; }
  as(order: number) { return new Speech(this.a.as(order), this.b.as(order)); }
}
/** A satellite's slot as a small number: its rung, mass bin and place there (pack.ts), and back. */
const satNumber = (s: number) => { const lane = Math.floor(s / 4096) - 4096; return (s % 4096) * 1024 + (lane >> 6) * 16 + (lane & 63); };
const satSlot = (n: number) => { const q = Math.floor(n / 1024), m = n % 1024; return (4096 + 64 * (m >> 4) + (m & 15)) * 4096 + q; };

/** The part of the catalogue that names need. Without it galaxies of the catalogue have only their numbers. */
export type Tiles = Pick<Sky, 'hosts'>;

export class Namer {
  private readonly regions: Lexicon[]; private readonly seen = new Map<string, Speech>(); private readonly tongues = new Map<number, Lexicon>();
  constructor(private readonly sky: Tiles | null, readonly seed = 1) { this.regions = TONGUES.map((t, i) => new Lexicon(t, mix(seed, 11, i), 1, 4, [16, 12, 14, 24])); }

  // --- regions
  /** Regions in one row, dealt out to the tongues block by block, so that each tongue has few words to make and they stay short. */
  private tongueOf(r: Vec3) { const n = Number(shellOf(r)), T = TONGUES.length; return shuffle(n % T, T, mix(this.seed, 12, Math.floor(n / T))); }
  private regionAt(t: number, i: number): Vec3 { const T = TONGUES.length; return cellOf(BigInt(i * T + shuffle(t, T, mix(this.seed, 12, i), true))); }
  /** Two tongues can make one word: the first of them keeps it. */
  private readonly keep = TONGUES.map((_, t) => (w: string) => { for (let q = 0; q < t; q++) if (this.regions[q]!.reads(w)) return true; return false; });
  /** Word of a region: no other region has it. */
  regionWord(r: Vec3): string | null { const t = this.tongueOf(r), n = Number(shellOf(r)); return n > 1e9 ? null : this.regions[t]!.word(Math.floor(n / TONGUES.length), this.keep[t]); }
  regionOf(word: string): Vec3 | null { for (let t = 0; t < TONGUES.length; t++) { const n = this.regions[t]!.index(word, this.keep[t]); if (n !== null) return this.regionAt(t, n); } return null; }
  private speech(r: Vec3) {
    const k = r.join(); let v = this.seen.get(k);
    if (!v) {
      if (this.seen.size > 500) this.seen.clear();
      const T = TONGUES.length, a = this.tongueOf(r), b = (a + 1 + mix(this.seed, 16, ...r) % (T - 1)) % T;
      this.seen.set(k, v = new Speech(new Lexicon(TONGUES[a]!, mix(this.seed, 13, ...r)), new Lexicon(TONGUES[b]!, mix(this.seed, 17, ...r))));
    }
    return v;
  }

  // --- galaxies
  /** Tiles of a region in one row: levels 6 and 7 (one tile), 8, 9, 10, then the small haloes of 11. Dwarfs of level 12 have only a number. */
  private tileOf(at: Address): { region: Vec3; tile: Vec3; serial: number; small: boolean } {
    const tile = floor(at.cell, TILE), n = 2 ** Math.max(0, at.level - 7), region = at.level === 6 ? tile.map(v => 2 * v) as Vec3 : floor(tile, n), q = tile.map(v => wrap(v, n)), i = at.level < 7 ? 0 : (q[0]! * n + q[1]!) * n + q[2]!;
    return { region, tile, small: at.level > 10, serial: at.level === 6 ? 0 : i + [1, 2, 10, 74, 0][at.level - 7]! };
  }
  regionOfGalaxy(at: Address): Vec3 { return this.tileOf(at).region; }
  /** Words of a galaxy, its own first, then its hosts'; the region. Null where there is no such galaxy or no catalogue. */
  private words(at: Address): { words: (string | null)[]; region: Vec3 } | null {
    if (!this.sky) return null;
    const { tile } = this.tileOf(at), t = this.sky.hosts(at.level, tile);
    let rank = -1;
    for (let i = 0; i < t.count; i++) if (t.slot[i] === at.path[0] && at.cell.every((c, a) => t.lattice[3 * i + a] === c)) { rank = i; break; }
    return rank < 0 ? null : this.wordsAtRank(at, rank);
  }
  wordsAtRank(at: Address, rank: number) {
    const { region, serial, small } = this.tileOf(at);
    if (at.level > 11) return { words: at.path.map(() => null), region };
    const lex = this.speech(region), n = (m => 4 * Math.floor(m / 2) + m % 2 + (small ? 2 : 0))(rank * (small ? 4096 : 586) + serial), words = [lex.word(n)];
    let key = mix(this.seed, 14, at.level, ...at.cell, at.path[0]!);
    for (const s of at.path.slice(1)) { words.unshift(lex.as(key).word(satNumber(s))); key = mix(key, s % 4294967296, high(s)); }
    return { words, region };
  }
  /** The galaxy of a word in a region, if there is one. Makes one tile of haloes at most. */
  galaxyOf(word: string, region: Vec3): Address | null {
    const n = this.sky && this.speech(region).index(word);
    if (n === null || !this.sky) return null;
    const small = n % 4 > 1, m = Math.floor(n / 4) * 2 + n % 2, wide = small ? 4096 : 586, rank = Math.floor(m / wide);
    let s = m % wide, level: number;
    if (small) level = 11; else { level = s === 0 ? 6 : s < 2 ? 7 : s < 10 ? 8 : s < 74 ? 9 : 10; s -= [0, 1, 2, 10, 74][level - 6]!; }
    if (rank > 2000) return null;
    const w = 2 ** Math.max(0, level - 7);
    if (level === 6 && region.some(v => v & 1)) return null;
    const tile = level === 6 ? region.map(v => v / 2) as Vec3 : [region[0] * w + Math.floor(s / w / w), region[1] * w + Math.floor(s / w) % w, region[2] * w + s % w] as Vec3, t = this.sky.hosts(level, tile);
    return rank < t.count ? { level, cell: [t.lattice[3 * rank]!, t.lattice[3 * rank + 1]!, t.lattice[3 * rank + 2]!], path: [t.slot[rank]!] } : null;
  }
  /** The address a word would have among the galaxies that fell into `host`. Whether one is there the catalogue must say. */
  satelliteOf(word: string, host: Address): Address | null {
    let key = mix(this.seed, 14, host.level, ...host.cell, host.path[0]!);
    for (const s of host.path.slice(1)) key = mix(key, s % 4294967296, high(s));
    const n = this.speech(this.tileOf(host).region).as(key).index(word);
    return n === null ? null : { ...host, path: [...host.path, satSlot(n)] };
  }

  // --- stars and worlds
  private lexicon(g: GalaxyAt): Lexicon {
    const key = isAddress(g) ? mix(this.seed, g.level, ...g.cell, ...g.path.flatMap(p => [p % 4294967296, high(p)])) : mix(textKey(g.scene), g.seed % 4294967296, high(g.seed)), old = this.tongues.get(key);
    if (old) return old;
    // Half of all galaxies speak like their region, the rest have a tongue of their own.
    const h = mix(key, 15), t = isAddress(g) && h & 1 ? this.tongueOf(this.tileOf(g).region) : (h >>> 1) % TONGUES.length, made = new Lexicon(TONGUES[t]!, key);
    if (this.tongues.size > 60) this.tongues.clear();
    this.tongues.set(key, made);
    return made;
  }
  /** Word of a star: from its seed, short, and shared by many. */
  starWord(g: GalaxyAt, star: Pick<StarAt, 'seed'>): string {
    const lex = this.lexicon(g), room = lex.steps[0]! + lex.steps[1]!, a = star.seed % 4294967296, b = high(star.seed);
    for (let q = 0; ; q++) { const w = lex.word(mix(a, b, q) % room); if (w) return w; if (q > 40) return `Star ${a % 100000}`; }
  }
  /** Names of every body of a star's system by id. Those of one star are kin; a third of stars have plain words for what each world is. */
  bodyNames(g: GalaxyAt, star: Pick<StarAt, 'seed'>, s: StarSystem): Map<string, string> {
    const word = this.starWord(g, star), a = star.seed % 4294967296, b = high(star.seed), u = (lane: number, id = 0) => mix(a, b, lane, id) / 4294967296, out = new Map<string, string>(), used = new Set<string>([word]);
    const lex = this.lexicon(g).as(mix(a, b, 7)), room = lex.steps[0]!, kin = u(1), lead = word[0]!.toLowerCase(), like = kin < .4 ? (w: string) => w[0]!.toLowerCase() === lead : kin < .75 ? (w: string) => w.endsWith(word.slice(-1)) : () => true;
    let n = 1;
    const made = () => { for (let q = 0; q < 160; q++) { const w = lex.word(n++ % room); if (w && !used.has(w) && (q > 120 || like(w))) { used.add(w); return w; } } const w = `World ${n}`; used.add(w); return w; };
    const pick = (list: readonly string[], id: number) => { for (let q = 0; q < 12; q++) { const w = list[Math.floor(u(20 + q, id) * list.length)]!; if (!used.has(w)) { used.add(w); return w; } } return made(); };
    const plain = u(2) < .35, suns = s.bodies.filter(x => x.kind === 'star').length, name = (x: Body, i: number) => {
      switch (x.kind) {
        case 'star': return suns > 1 ? `${word} ${x.id}` : word;
        case 'comet': return `Comet ${made()}`;
        case 'moon': return plain ? pick(MOON, i) : made();
        default: return plain ? pick(x.ring && u(3, i) < .6 ? RINGED : WORLD[worldKind(x)], i) : made();
      }
    };
    s.bodies.forEach((x, i) => out.set(x.id, name(x, i)));
    return out;
  }

  /** Name of anything, or null where it has only its number. `system`: the record of the star, needed for a body. */
  name(w: Where, system?: StarSystem): Named | null {
    let outer: string[], own: string | null;
    if (isAddress(w.galaxy)) {
      const g = this.words(w.galaxy);
      if (!g) return null;
      own = g.words[0]!; outer = [...g.words, this.regionWord(g.region)].map(v => v ?? '?');
    } else {
      const real = realOf(w.galaxy.scene);
      own = real ?? this.lexicon(w.galaxy).word(mix(w.galaxy.seed % 4294967296, high(w.galaxy.seed)) % 4096) ?? `Galaxy ${w.galaxy.seed}`; outer = [own];
    }
    if (!w.star) return own ? { name: own, full: outer.join(', ') } : null;
    const star = this.starWord(w.galaxy, w.star);
    if (!w.body || !system) return w.body ? null : { name: star, full: [star, ...outer].join(', ') };
    const names = this.bodyNames(w.galaxy, w.star, system), body = system.bodies.find(b => b.id === w.body), said = names.get(w.body);
    if (!body || !said) return null;
    const up = body.kind === 'star' ? [] : body.kind === 'moon' ? [names.get(body.about!)!, star] : [star], full = [said, ...up, ...outer].join(', ');
    return w.point ? { name: `A place on ${said}`, full: `A place on ${full}` } : { name: said, full };
  }
}
