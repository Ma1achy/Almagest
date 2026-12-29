/** Numbers and units as people read them. */
import { browserOf } from '../core/browser';

export const LY_PC = 0.30660139378555;
const LY_M = 9.4607304725808e15, AU_M = 149597870700;
/** How lengths, heat and numbers are written: km or miles, °C, °F or K, and 1,000.5 or 1.000,5. */
export const LENGTHS = ['km', 'miles'], HEATS = ['°C', '°F', 'K'], NUMBERS = ['1,000.5', '1.000,5'];
export type Units = [length: number, heat: number, numbers: number];
let units: Units = [0, 0, 0];
export const use = (u: Units) => { units = u; };
/** Points and commas change places. */
const local = (t: string) => units[2] ? t.replace(/[.,]/g, c => c === '.' ? ',' : '.') : t;
export const grouped = (n: number, digits = 0) => local(n.toLocaleString('en-GB', {maximumFractionDigits: digits}));
/** Kelvin in the unit in use, whole. */
/** A height over a world's zero: whole metres or feet. */
export const altitude = (m: number) => units[0] ? grouped(Math.round(m / .3048)) + ' ft' : grouped(Math.round(m)) + ' m';
export const heat = (k: number) => { const v = [k - 273.15, k * 1.8 - 459.67, k][units[1]]!; return grouped(Math.round(v)) + ' ' + HEATS[units[1]]; };
const three = (n: number) => { const a = Math.abs(n); return grouped(Number(n.toPrecision(3)), a >= 100 ? 0 : a >= 10 ? 1 : 2); };
const large = (n: number) => n >= 1e12 ? three(n / 1e12) + ' trillion' : n >= 1e9 ? three(n / 1e9) + ' billion' : n >= 1e6 ? three(n / 1e6) + ' million' : three(n);
export function length(m: number): string {
  if (!Number.isFinite(m)) return '';
  const a = Math.abs(m);
  if (units[0] && a >= .01 && a < 3e10) return a < .3048 ? three(m / .0254) + ' in' : a < 400 ? three(m / .3048) + ' ft' : large(m / 1609.344) + ' miles';
  if (a > 0 && a < .01) return wavelength(m * 1e6);
  if (a < 1) return three(m * 100) + ' cm';
  if (a < 1000) return three(m) + ' m';
  if (a < 3e10) return large(m / 1000) + ' km';
  if (a < .05 * LY_M) return three(m / AU_M) + ' AU';
  return large(m / LY_M) + ' light years';
}
export const speed = (ms: number) => {
  const c = Math.abs(ms) / 299792458;
  return c > 2 ? large(c) + ' c' : c > .01 ? three(c) + ' c' : units[0] ? Math.abs(ms) >= 1609.344 ? three(ms / 1609.344) + ' miles/s' : three(ms * 2.236936) + ' mph' : Math.abs(ms) >= 1000 ? three(ms / 1000) + ' km/s' : three(ms) + ' m/s';
};
/** How long until something, in its two largest parts. */
export function wait(s: number): string {
  const m = Math.max(1, Math.round(s / 60)), h = Math.floor(m / 60), d = Math.floor(h / 24), y = Math.floor(d / 365);
  return y ? `${grouped(y)} y ${d % 365} d` : d > 2 ? d + ' d' : h ? `${h} h ${String(m % 60).padStart(2, '0')} min` : m + ' min';
}
export function duration(s: number): string {
  const a = Math.abs(s);
  return a < 1e-3 ? three(s * 1e6) + ' µs' : a < .3 ? '1/' + Math.round(1 / a) + ' s' : a < 120 ? three(s) + ' s' : a < 7200 ? three(s / 60) + ' min' : a < 172800 ? three(s / 3600) + ' h' : a < 6.3e7 ? three(s / 86400) + ' days' : large(s / 31557600) + ' years';
}
export function wavelength(um: number): string {
  if (um < 1e-12) return (um * 1e9).toExponential(1) + ' fm';
  if (um < 1e-6) return three(um * 1e9) + ' fm';
  if (um < 1e-3) return three(um * 1e6) + ' pm';
  if (um < 1) return three(um * 1e3) + ' nm';
  if (um < 1000) return three(um) + ' µm';
  if (um < 1e4) return three(um / 1e3) + ' mm';
  if (um < 1e6) return three(um / 1e4) + ' cm';
  return um < 1e9 ? three(um / 1e6) + ' m' : large(um / 1e9) + ' km';
}
export const REGIONS: readonly [name: string, longest: number][] = [['Gamma', 1e-5], ['X-ray', .01], ['Ultraviolet', .4], ['Visible', .7], ['Infrared', 25], ['Far infrared', 1000], ['Radio', Infinity]];
export const region = (um: number) => REGIONS.find(r => um < r[1])![0];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** Which month somebody typed, from 0; -1 for none. Three letters are enough. */
export const month = (text: string) => { const t = text.trim().toLowerCase(); return t.length < 3 ? -1 : MONTHS.findIndex(m => m.toLowerCase().startsWith(t)); };
/** `24 Dec 2026 16:17`: where there is no room for long months. */
export const brief = (ms: number) => date(ms).replace(/^(\d+ \p{L}{3})\p{L}* (-?\d+), /u, '$1 $2 ');
export function date(ms: number, clock = true): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return grouped(Math.round(1970 + ms / 31557600e3)) + ' AD';
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}` + (clock ? `, ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}` : '');
}
/** A value of a control, as short as its size allows. */
export function value(v: number): string {
  const a = Math.abs(v);
  if (a !== 0 && (a < .001 || a >= 1e7)) return local(v.toExponential(2).replace('e+', 'e'));
  return a >= 1000 ? grouped(v) : local(String(Number(v.toPrecision(a >= 100 ? 4 : 3))));
}
/** What to do when the browser gives a page no graphics device. Only Chromium turns hosts away for two minutes, and only its own reload lifts that. */
export function gaveUp(agent: string): string {
  const { name, chromium } = browserOf(agent);
  return chromium ? `${name} is resting the graphics card. Reload with ${name}'s own reload button, or wait two minutes. If it comes back, restart ${name}.`
    : `${name || 'The browser'} gives this page no graphics card. Reload the page. If it comes back, restart ${name || 'the browser'}.`;
}
export const place = (lat: number, lon: number) => `${Math.abs(lat).toFixed(2)}° ${lat < 0 ? 'S' : 'N'} ${Math.abs(lon).toFixed(2)}° ${lon < 0 ? 'W' : 'E'}`;
