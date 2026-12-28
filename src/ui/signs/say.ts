import { astronomicalUnitM, lightSpeedMS } from '../../core/physics/constants';
import { PC_PER_KM } from '../../core/physics/frames/coordinates';
import { browserOf } from '../../core/runtime/browser';
const LY_M = 9.4607304725808e15, AU_M = astronomicalUnitM, PC_M = 1000 / PC_PER_KM;
const METRIC_LENGTHS = [[1e9 * PC_M, 'Gpc'], [1e6 * PC_M, 'Mpc'], [1e3 * PC_M, 'kpc'], [.1 * PC_M, 'pc'], [1e10, 'AU'], [1e3, 'km'], [1, 'm'], [1e-3, 'mm']] as const;
const UNIT_M: Readonly<Record<string, number>> = { pc: PC_M, AU: AU_M };
const BYTES = [[1e9, 'GB'], [1e6, 'MB'], [1e3, 'kB'], [0, 'B']] as const;
const rounded = (v: number) => Number(v.toPrecision(3)).toLocaleString('en', { maximumSignificantDigits: 3 });
export const LENGTHS = ['km', 'miles'], HEATS = ['°C', '°F', 'K'], NUMBERS = ['1,000.5', '1.000,5'];
export type Units = [length: number, heat: number, numbers: number];
let units: Units = [0, 0, 0];
export const use = (u: Units) => { units = u; };
const local = (t: string) => units[2] ? t.replace(/[.,]/g, c => c === '.' ? ',' : '.') : t;
export const grouped = (n: number, digits = 0) => local(n.toLocaleString('en-GB', {maximumFractionDigits: digits}));
export const altitude = (m: number) => units[0] ? grouped(Math.round(m / .3048)) + ' ft' : grouped(Math.round(m)) + ' m';
export const heat = (k: number) => { const v = [k - 273.15, k * 1.8 - 459.67, k][units[1]]!; return grouped(Math.round(v)) + ' ' + HEATS[units[1]]; };
const three = (n: number) => { const a = Math.abs(n); return grouped(Number(n.toPrecision(3)), a >= 100 ? 0 : a >= 10 ? 1 : 2); };
const large = (n: number) => n >= 1e12 ? three(n / 1e12) + ' trillion' : n >= 1e9 ? three(n / 1e9) + ' billion' : n >= 1e6 ? three(n / 1e6) + ' million' : three(n);
export function said(v: number, unit = ''): string {
  const scale = unit === 'm' ? METRIC_LENGTHS : unit === 'bytes' ? BYTES : undefined;
  if (!scale) return `${rounded(v)} ${unit}`.trim();
  const [from, name] = scale.find(([from]) => Math.abs(v) >= from) ?? scale.at(-1)!;
  return `${rounded(v / (UNIT_M[name] ?? (from || 1)))} ${name}`;
}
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
  const c = Math.abs(ms) / lightSpeedMS;
  return c > 2 ? large(c) + ' c' : c > .01 ? three(c) + ' c' : units[0] ? Math.abs(ms) >= 1609.344 ? three(ms / 1609.344) + ' miles/s' : three(ms * 2.236936) + ' mph' : Math.abs(ms) >= 1000 ? three(ms / 1000) + ' km/s' : three(ms) + ' m/s';
};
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
export const month = (text: string) => { const t = text.trim().toLowerCase(); return t.length < 3 ? -1 : MONTHS.findIndex(m => m.toLowerCase().startsWith(t)); };
export const brief = (ms: number) => date(ms).replace(/^(\d+ \p{L}{3})\p{L}* (-?\d+), /u, '$1 $2 ');
export function date(ms: number, clock = true): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return grouped(Math.round(1970 + ms / 31557600e3)) + ' AD';
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}` + (clock ? `, ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}` : '');
}
export function value(v: number): string {
  const a = Math.abs(v);
  if (a !== 0 && (a < .001 || a >= 1e7)) return local(v.toExponential(2).replace('e+', 'e'));
  return a >= 1000 ? grouped(v) : local(String(Number(v.toPrecision(a >= 100 ? 4 : 3))));
}
export function gaveUp(agent: string): string {
  const { name, chromium } = browserOf(agent);
  return chromium ? `${name} is resting the graphics card. Reload with ${name}'s own reload button, or wait two minutes. If it comes back, restart ${name}.`
    : `${name || 'The browser'} gives this page no graphics card. Reload the page. If it comes back, restart ${name || 'the browser'}.`;
}
export const place = (lat: number, lon: number) => `${Math.abs(lat).toFixed(2)}° ${lat < 0 ? 'S' : 'N'} ${Math.abs(lon).toFixed(2)}° ${lon < 0 ? 'W' : 'E'}`;
