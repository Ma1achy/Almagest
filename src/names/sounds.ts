// Words from written sound rules. No name is stored: a word is a whole number written out in
// the sounds of a tongue, and can be turned back into that number.
//
// A tongue is a start, vowels, middles and endings: start vowel (middle vowel)* middle ending.
// Every place that names things keeps only part of a tongue's sounds, chosen by its key, so its
// names are kin to each other and unlike those of the next place in the same tongue.
import { refused } from './refuse';

export interface Tongue { id: string; start: string[]; vowel: string[]; first: string[]; later: string[]; end: string[] }
const T = (id: string, start: string, vowel: string, first: string, later: string, end: string): Tongue => {
  const [a, b, c, d, e] = [start, vowel, first, later, end].map(s => s.split(' ').map(p => p === '_' ? '' : p)) as [string[], string[], string[], string[], string[]];
  return { id, start: a, vowel: b, first: c, later: d, end: e };
};
/** Written for this project. Moods in the ids; no tongue copies a real language, though each leans on sounds that go together in some. */
export const TONGUES: readonly Tongue[] = [
  T('soft', '_ l m n s v r th f h c t br', 'a e i o', 'l ll r rr n nn v th s nd lv rv ld rn m lm', 'l r n v s m', 'a en ith or an is eth une elle ine ora ane'),
  T('north', 'b br d dr f g gr h hr k sk st t tr v th', 'a e i o u', 'g gg k lk rk nd rd ld st rg lv dr sk rm lm nn', 'd g r l n v', 'ar en ald ir ek ul orn ask oth und a el'),
  T('open', '_ h k l m n p r t v w', 'a e i o u', 'h k l m n p r t v w', 'k l m n r t v', 'a e i o u ai ea oa ua ani ele olo'),
  T('dry', '_ b d f h j k m n q r s t z sh', 'a i u e', 'b d f h j k l m n q r s t z sh rr bd fr sm zr ll mr', 'b d h l m r s', 'a ar im un ash ir et ud em esh ara'),
  T('marble', '_ c d f l m n p r s t v pr tr cl', 'a e i o u', 'l r n t d c b m v st nt rt nd mb sc lt ct str', 'l r n t d m', 'a um is ens ia or ane era ine o ora ena'),
  T('paper', '_ k s t n h m y r g sh ch', 'a i u e o', 'k s t n m r g z sh ch nd nz mb', 'k s t n m r', 'a i o e an en in on ara emi'),
  T('valley', '_ b br c d g gl gw h m n p pr r rh t tr', 'a e i o y', 'dd l ll n nn r rr th ff nt rd rth dr gl lm', 'l n r d th', 'an yn en ydd or eth on ed ach el an a'),
  T('birch', '_ b br d dr g k kr l m n p r s sl st t v z', 'a e i o u', 'b d g l m n r s t v z sh st dr sl vn rk lk sn', 'l n r v m d', 'a ov in ets ara en ika ol an ir ava im'),
  T('drum', '_ b d k l m n s t w y z f', 'a e i o u', 'b d k l m mb n nd ng s t w z mp nt', 'l m n b k t', 'a e i o u amba ele ola undo eni ari'),
  T('high', '_ c ch h k m n p s t y w', 'a i u', 'c ch k l ll m n p s t y nt mp sk rm nch', 'l m n r p', 'a i u ay is us ar an uma illa ari'),
  T('lake', '_ h k l m n p r s t v', 'a e i o u', 'k kk l ll lm lv m n nn nt r rv s ss t tt h', 'l n r s t v', 'a i o e en as ari ola ikka ut ela'),
  T('heather', '_ b br c cl cr d dr f g gl k m n r s st t', 'a e i o u ea', 'll nn rr r n l nd rl lm rn sc v ck', 'l n r d g', 'ach an ock in al en ay ie och ane or'),
  T('glass', '_ s z l v c cr gl f ph th', 'a e i o eo', 'l r n s z ph th ll st lph nth', 'l r n s', 'ine is a ene ith ia os ara elle une eon'),
  T('deep', 'b d g m n r v dr gr br th l h', 'o u a ou', 'b mb d nd g ng r l lm rm ld rg v m', 'm r l n d b', 'or um ol un oth uld a o ond ur orn ane'),
  T('quick', 'p t k b d f n s ch pl tr tw sn', 'i e a o', 'p pp t tt k ck b bb nk mp nt ll ss', 'l n t k p', 'it et ot ip in a o ek el ow ey ett'),
  T('lotus', '_ b d dh g h j k m n p r s sh t v y ch', 'a i u e o', 'd dh l m n nd r rv s sh t v j k kr ndr ny', 'l m n r v d', 'a i an am ara ika uri esh ava ani ita'),
  T('salon', '_ b bl br c ch d f fl g l m n p r s t tr v j', 'a e i o ou au', 'l ll r n nn t tt v ss s ch gn mb nt rl lm', 'l r n v', 'ette elle aine ay eau ier in on ois ine ot'),
  T('hamlet', '_ b bl br c ch cl d f fl g h l m n p r s sh st t th w', 'a e i o u ea', 'l ll r rr n nd nt rn rl ld lt st sk ck th mb mm', 'l r n d m', 'er ow en et ey ock ath ell ern am in ard'),
  T('tomb', '_ c f l m n p r s t th v z', 'a e i u', 'cn l lth m n nth r rc rn rth s sl t tr v lv nd', 'l r n s v', 'a e al as ena eth i ur una ane ith'),
  T('islet', '_ c ch d g h k l m n p ph pr r s t th z', 'a e i o', 'd g k l m n nth ph r rch s st t th lk mn', 'l m n r d', 'os a on is ene ia ora eus ides ion'),
  T('steppe', '_ b d g j k m n s t y', 'a e o u i', 'b d g k l lg m n ng r rd rg s t y lt', 'd l n r g', 'ai ak an ar en ur un ei ul oi'),
  T('harbour', '_ b d f g h j k l m n p r s t v w z', 'a e i o u ee', 'l r n d k m v st nd ld rk ft rst rn ll ss', 'l r n d', 'en er el a em ard is ick old ast'),
];

/** Mixes whole numbers into 32 bits. */
export function mix(...v: number[]): number {
  let h = 0x9e3779b9;
  for (const x of v) { h ^= x | 0; h = Math.imul(h ^ h >>> 16, 0x7feb352d); h = Math.imul(h ^ h >>> 15, 0x846ca68b); h ^= h >>> 16; h = (h + 0x632be59b) | 0; }
  return h >>> 0;
}
/** A shuffle of 0 to w - 1 that can be undone (four rounds between two halves; what falls outside goes round again). */
export function shuffle(n: number, w: number, key: number, back = false): number {
  const a = Math.ceil(Math.sqrt(w)), b = Math.ceil(w / a);
  do {
    let l = Math.floor(n / b), r = n % b;
    if (!back) for (let i = 0; i < 4; i++) { if (i & 1) r = (r + mix(key, i, l)) % b; else l = (l + mix(key, i, r)) % a; }
    else for (let i = 3; i >= 0; i--) { if (i & 1) r = ((r - mix(key, i, l)) % b + b) % b; else l = ((l - mix(key, i, r)) % a + a) % a; }
    n = l * b + r;
  } while (n >= w);
  return n;
}
/** A fair draw of about `share` of a list, in its own order, at least `least`. */
function part(list: string[], share: number, least: number, key: number) {
  const order = list.map((_, i) => i).sort((i, j) => mix(key, i) - mix(key, j)).slice(0, Math.min(list.length, Math.max(least, Math.round(list.length * share))));
  return order.sort((i, j) => i - j).map(i => list[i]!);
}
/** Words that sound wrong: a sound three times, a syllable twice, mouthfuls. */
const CLUMSY = /(.)\1\1|([^aeiouy]+[aeiouy]+)\2|([^aeiouy]{2,})[aeiouy]+\3|^(.)[aeiouy]\4|(.)[aeiouy]\5[aeiouy]\5|[aeiouy]{3}|iy|yi|uw|wu|wo[ou]|ngn|[^aeiouy]{4}|uo[^aeiouy]+uo|ie[^aeiouy]+ie|^y[eiy]|ll[aeiou]+ll|rr[aeiou]+r|r[aeiou]rr|nn[aeiou]nn?$|^(..).?\6|(?:ea|ou|au|eo|ee|ch|sh).*(?:ea|ou|au|eo|ee)|([aeiou][^aeiouy]+[aeiou])[^aeiouy]*\7/;
/** Up to three syllables, one consonant three times is too much. */
const THRICE = /([^aeiouy]).*\1.*\1/, LIQUID = /[lr][aeiouy]+[lr]+[aeiouy]+[lr]|[lr][^aeiouy]*[aeiouy]+[lr]+[^aeiouy]*[aeiouy]+[lr]+[aeiouy]+/, SAME = /(?=.{6})(?:.*([^aeiouy])[aeiouy]+\1[aeiouy])|([aeiouy]+)[^aeiouy]+\2[^aeiouy]+\2[^aeiouy]+\2/;
export const clumsy = (w: string, long = false) => CLUMSY.test(w) || THRICE.test(w) || LIQUID.test(w) || SAME.test(w) || w.length > (long ? 11 : 10) || (w.length > 9 && !/(?:[aeiouy]+[^aeiouy]+){3}[aeiouy]/.test(w)) || w.length < 4;
/** Tries a number may take before it goes without a word, by length: long words fail more often and have room to spare. */
const TRIES: readonly number[] = [3, 5, 14, 24];

export class Lexicon {
  private readonly t: Tongue; private readonly sizes: number[] = []; private readonly rooms: number[] = [];
  private readonly parts: Map<string, number>[];
  /** Orders the words; the sounds do not depend on it. */ private order: number;
  /** `share`: how much of the tongue is kept. */
  constructor(tongue: Tongue, key: number, share = 0.8, private readonly layers = 4, private readonly tries = TRIES) {
    this.order = key;
    const k = (i: number) => mix(key, 900 + i);
    this.t = { id: tongue.id, start: part(tongue.start, share, 7, k(0)), vowel: part(tongue.vowel, share, 3, k(1)), first: part(tongue.first, share, 7, k(2)), later: part(tongue.later, share, 4, k(3)), end: part(tongue.end, share, 6, k(4)) };
    this.parts = [this.t.start, this.t.vowel, this.t.first, this.t.later, this.t.end].map(l => new Map(l.map((s, i) => [s, i])));
    for (let q = 0, w = this.t.start.length * this.t.vowel.length * this.t.first.length * this.t.end.length; q < layers; q++, w *= this.t.later.length * this.t.vowel.length) { this.sizes.push(w); this.rooms.push(Math.floor(w / tries[q]!)); }
  }
  /** The same sounds, other words for the same numbers: another place of the same people. */
  as(order: number): Lexicon { const l = Object.create(this) as Lexicon; l.order = order; return l; }
  get room() { return this.rooms.reduce((a, b) => a + b, 0); }
  /** How many numbers have words of two syllables, three, four, five. */ get steps(): readonly number[] { return this.rooms; }
  private write(v: number, layer: number): string {
    const { start, vowel, first, later, end } = this.t;
    let take = (l: string[]) => { const s = l[v % l.length]!; v = Math.floor(v / l.length); return s; };
    let w = take(start) + take(vowel) + take(first);
    for (let i = 0; i < layer; i++) w += take(vowel) + take(later);
    return w + take(end);
  }
  /** The first way to read a word in these sounds. */
  private read(w: string): { layer: number; v: number } | null {
    const [S, V, F, L, E] = this.parts as [Map<string, number>, Map<string, number>, Map<string, number>, Map<string, number>, Map<string, number>], z = this.t;
    let best: { layer: number; v: number } | null = null;
    for (const [e, ei] of E) {
      if (!w.endsWith(e)) continue;
      const runs = w.slice(0, -e.length).match(/[aeiou]+|[^aeiou]+/g) as string[] | null;
      if (!runs) continue;
      if ('aeiou'.includes(runs[0]![0]!)) runs.unshift('');
      // y is a vowel in some tongues: cut runs by hand there
      const cut = V.has('y') ? runsWithY(w.slice(0, -e.length)) : runs, layer = (cut.length - 3) / 2;
      if (!Number.isInteger(layer) || layer < 0 || layer >= this.layers) continue;
      let v = 0, m = 1, ok = true;
      const add = (i: number | undefined, n: number) => { if (i === undefined) ok = false; else { v += i * m; m *= n; } };
      add(S.get(cut[0]!), z.start.length); add(V.get(cut[1]!), z.vowel.length); add(F.get(cut[2]!), z.first.length);
      for (let i = 0; i < layer && ok; i++) { add(V.get(cut[3 + 2 * i]!), z.vowel.length); add(L.get(cut[4 + 2 * i]!), z.later.length); }
      add(ei, z.end.length);
      if (ok && (!best || layer < best.layer || (layer === best.layer && v < best.v))) best = { layer, v };
    }
    return best;
  }
  /** Could these sounds make the word at all? */
  reads(word: string) { return this.read(word.toLowerCase()) !== null; }
  /** The word of number n, or null where none will do. Different numbers never share a word. `taken`: words to pass over. */
  word(n: number, taken?: (w: string) => boolean): string | null {
    let layer = 0;
    while (layer < this.layers && n >= this.rooms[layer]!) n -= this.rooms[layer++]!;
    if (layer >= this.layers) return null;
    for (let q = 0; q < this.tries[layer]!; q++) { const w = this.at(n, layer, q); if (w && !taken?.(w)) return w[0]!.toUpperCase() + w.slice(1); }
    return null;
  }
  private at(n: number, layer: number, q: number) {
    const v = shuffle(n + q * this.rooms[layer]!, this.sizes[layer]!, mix(this.order, layer)), w = this.write(v, layer);
    if (clumsy(w, layer > 1) && !(layer > 2 && w.length === 12 && !CLUMSY.test(w)) || refused(w)) return null;
    const r = this.read(w);
    return r && r.layer === layer && r.v === v ? w : null;
  }
  /** The number of a word, or null if it is not one of these. */
  index(word: string, taken?: (w: string) => boolean): number | null {
    const w = word.toLowerCase(), r = this.read(w);
    if (!r) return null;
    const x = shuffle(r.v, this.sizes[r.layer]!, mix(this.order, r.layer), true), room = this.rooms[r.layer]!, n = x % room;
    if (x >= room * this.tries[r.layer]!) return null;
    let before = 0;
    for (let i = 0; i < r.layer; i++) before += this.rooms[i]!;
    return this.word(before + n, taken)?.toLowerCase() === w ? before + n : null;
  }
}
function runsWithY(w: string) { const r = (w.match(/[aeiouy]+|[^aeiouy]+/g) ?? []) as string[]; if (r.length && 'aeiouy'.includes(r[0]![0]!)) r.unshift(''); return r; }
