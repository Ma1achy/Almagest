/** Numbers as a person says them: two figures, a fitting unit, small counts in words. Always the same for the same number. */
import { log } from '../../universe/det';
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
/** Two figures: 1234 is 1200. */
export function two(x: number, figures = 2): number { if (!x) return 0; const a = Math.abs(x); let p = 1; while (a / p >= 10 ** figures) p *= 10; while (a / p < 10 ** (figures - 1)) p /= 10; const r = Math.round(x / p) * p; return p < 1 ? Math.round(r * Math.round(1 / p)) / Math.round(1 / p) : r; }
const plain = (x: number) => { const [a, b] = String(two(x)).split('.'); return a!.replace(/\B(?=(\d{3})+$)/g, a!.length > 4 ? ',' : '') + (b ? `.${b.slice(0, 3)}` : ''); };
export const num = (x: number): string => Number.isInteger(two(x)) && x >= 0 && two(x) <= 12 ? WORDS[two(x)]! : Math.abs(x) >= 1e9 ? `${plain(x / 1e9)} billion` : Math.abs(x) >= 1e6 ? `${plain(x / 1e6)} million` : plain(x);
const some = (x: number, one: string, many = `${one}s`) => { const r = two(x), w = num(r); return `${w} ${r === 1 ? one : many}`; };
export const len = (m: number) => m >= 1500 ? some(m / 1000, 'kilometre') : m >= 1.05 ? some(m, 'metre') : m >= 0.0095 ? some(Math.round(m * 100), 'centimetre') : some(m * 1000, 'millimetre');
export const mass = (kg: number) => kg >= 950 ? some(kg / 1000, 'tonne') : kg >= 0.95 ? some(kg < 10 ? Math.round(kg) : kg, 'kilo') : some(kg * 1000, 'gram');
export function time(h: number): string { const d = h / 24; return h < 0.5 / 60 ? some(Math.max(1, Math.round(h * 3600)), 'second') : h < 1.5 ? some(Math.max(1, Math.round(h * 60)), 'minute') : h < 48 ? some(h < 12 ? Math.round(h) : h, 'hour') : d < 720 ? some(d < 12 ? Math.round(d) : d, 'day') : years(d / 365.25); }
export const years = (y: number): string => y < 0.95 ? time(y * 8766) : y >= 1e9 ? some(y / 1e9, 'billion year', 'billion years').replace('one billion year', 'a billion years') : y >= 1e6 ? some(y / 1e6, 'million year', 'million years').replace('one million year', 'a million years') : some(y < 12 ? Math.max(1, Math.round(y)) : y, 'year');
/** Degrees C, with the word that belongs to them. */
export const degrees = (c: number) => { const r = Math.abs(c) < 100 ? Math.round(c) : two(c, c > 1000 ? 2 : 3); return r === 0 ? 'zero degrees' : r < 0 ? `${num(-r)} ${r === -1 ? 'degree' : 'degrees'} below zero` : `${num(r)} ${r === 1 ? 'degree' : 'degrees'}`; };
/** 'twice', 'half', 'three times': for before 'as heavy as' and 'the width of'. */
export function times(x: number): string {
  if (x >= 0.9 && x <= 1.12) return 'about'; if (x >= 1.75 && x < 2.3) return 'twice'; if (x > 1) return x < 1.75 ? x < 1.19 ? 'a little more than' : x < 1.3 ? 'a quarter more than' : x < 1.42 ? 'a third more than' : 'one and a half times' : `${num(x < 12 ? Math.round(x) : x)} times`;
  const q = 1 / x; return q < 1.45 ? 'three quarters of' : q < 1.75 ? 'two thirds of' : q < 2.4 ? 'half' : q < 3.4 ? 'a third of' : q < 4.5 ? 'a quarter of' : q < 5.5 ? 'a fifth of' : q < 8 ? 'a seventh of' : q < 12 ? 'a tenth of' : q < 70 ? `a ${num(Math.round(q / 10) * 10)}${q < 15 ? 'th' : 'th'} of`.replace('20th', 'twentieth').replace('30th', 'thirtieth').replace('40th', 'fortieth').replace('50th', 'fiftieth').replace('60th', 'sixtieth').replace('70th', 'seventieth') : 'a small part of';
}
export const share = (x: number) => x > 0.97 ? 'nearly all' : x > 0.84 ? 'nine tenths' : x > 0.775 ? 'four fifths' : x > 0.71 ? 'three quarters' : x > 0.63 ? 'two thirds' : x > 0.57 ? 'three fifths' : x > 0.53 ? 'more than half' : x > 0.46 ? 'half' : x > 0.36 ? 'two fifths' : x > 0.29 ? 'a third' : x > 0.225 ? 'a quarter' : x > 0.18 ? 'a fifth' : x > 0.145 ? 'a sixth' : x > 0.105 ? 'an eighth' : x > 0.083 ? 'a tenth' : x > 0.055 ? 'a fifteenth' : 'a small part';
export const speed = (ms: number) => ms < 1.5 ? `${len(ms)} a second` : `${num(two(ms * 3.6))} kilometres an hour`;
export const flow = (m3: number) => m3 >= 1e6 ? some(m3 / 1e6, 'million tonnes', 'million tonnes') + ' of water a second' : m3 < 1 ? `${num(two(m3 * 1000))} litres a second` : `${some(m3, 'tonne')} of water a second`;
export const area = (km2: number) => `${num(two(km2))} square ${two(km2) === 1 ? 'kilometre' : 'kilometres'}`;
export const place = (deg: number, pos: string, neg: string) => Math.round(Math.abs(deg)) === 0 ? pos === 'north' ? 'the equator' : 'the line of zero' : `${num(Math.round(Math.abs(deg)))} ${Math.round(Math.abs(deg)) === 1 ? 'degree' : 'degrees'} ${deg >= 0 ? pos : neg}`;
/** What a 70 kg visitor would seem to weigh. */
export const you = (g: number) => mass(70 * g / 9.81);
type Like = readonly (readonly [number, string])[];
const HIGH: Like = [[0.02, 'a thumb is long'], [0.1, 'a hand is wide'], [0.45, 'a knee is high'], [0.9, 'a table is high'], [1.7, 'a person'], [2.1, 'a door'], [5, 'a giraffe'], [9, 'a two-storey house'], [25, 'a church tower'], [55, 'a sixteen-storey block'], [110, 'a cathedral spire'], [320, 'the Eiffel Tower'], [830, 'the tallest tower on Earth'], [8800, 'Everest']];
const HEAVY: Like = [[0.02, 'a mouse'], [0.3, 'a rat'], [1.2, 'a hedgehog'], [4.5, 'a house cat'], [6, 'a fox'], [11, 'a badger'], [28, 'a sheepdog'], [70, 'a person'], [190, 'a lion'], [480, 'a horse'], [1400, 'a small car'], [4500, 'an elephant'], [12000, 'a full lorry']];
const find = (l: Like, x: number) => { let b: readonly [number, string] | null = null, d = 0.24; for (const e of l) { const q = Math.abs(log(x / e[0])); if (q < d) { d = q; b = e; } } return b?.[1] ?? null; };
/** 'as heavy as a horse', or null when nothing known is within a quarter of it. */
export const heavyLike = (kg: number) => find(HEAVY, kg);
export const highLike = (m: number) => { const r = find(HIGH, m); return r && !/ (long|wide|high)$/.test(r) ? r : null; };
const COMPASS = ['east', 'east by north', 'north-east', 'north by east', 'north', 'north by west', 'north-west', 'west by north', 'west', 'west by south', 'south-west', 'south by west', 'south', 'south by east', 'south-east', 'east by south'];
/** Degrees from east, as the settlements' record has them. */
export const compass = (deg: number) => COMPASS[Math.round(deg / 22.5) % 16]!;
