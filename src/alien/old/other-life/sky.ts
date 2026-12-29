// The old maker's own text (cloud/other-life 6fc4f4dc8, photoreal/tools/objects/other-life/sky.ts). Do not edit; ask it from outside.
// Light and air of each place, and what a picture is asked with.
import { type Band, BANDS, World } from './matter.ts';
export interface Shot { w: World; view: Record<string, number | number[] | string>; film: Record<string, string | number> }
/** Light and air of each place. Star in W/m2/um above the air at the three wavelengths of the band (black body of `star` K, dimmed by distance). */
export function sky(site: string, band: Band): Record<string, number | number[]> { const um = BANDS[band].um, B = (T: number, k: number) => um.map(u => k * 1.191e8 / u ** 5 / (Math.exp(14388 / (u * T)) - 1)), vis = band === 'visible', near = band === 'near', ray = (d: number) => um.map(u => d * (0.55 / u) ** 4), haze = (d: number, p: number) => um.map(u => d * (0.55 / u) ** p), base = { um: [...um], wide: BANDS[band].wide }; void vis; void near;
  const S: Record<string, Record<string, number | number[]>> = {
    slag: { star: B(4300, 1.9e-4), sun: [205, 9], gas: ray(0.16), haze: haze(0.30, 0.9), white: [0.90, 0.80, 0.62], hazeg: 0.72, scale: 9000, warm: 500, cloud: 0.12, sunr: 0.012 },
    brim: { star: B(5600, 5.5e-5), sun: [215, 32], gas: ray(0.004), haze: haze(0.05, 1.2), white: [0.97, 0.96, 0.85], hazeg: 0.6, scale: 3000, warm: 120, sunr: 0.0012 },
    clang: { star: B(5000, 6e-5), sun: [212, 24], gas: ray(0.22), haze: haze(0.22, 0.5), white: [0.95, 0.94, 0.92], hazeg: 0.7, scale: 7000, warm: 224, cloud: 0.42, sunr: 0.003 },
    tallow: { star: B(5772, 7.4e-7), sun: [200, 26], gas: ray(0.2), haze: um.map(u => 2.2 * (0.55 / u) ** 1.6), white: um.map(u => 0.985 * Math.exp(-0.085 * Math.exp(-(u - 0.55) / 0.07))), hazeg: 0.62, scale: 18000, warm: 92, sunr: 0.0005 },
    pan: { star: B(5400, 5.0e-5), sun: [218, 30], gas: ray(0.07), haze: haze(0.08, 1), white: [0.95, 0.93, 0.88], scale: 9000, warm: 300, sunr: 0.0045, cloud: 0.1 },
    dusk: { star: B(5772, 6.8e-5), sun: [78, 2.6], gas: ray(0.16), haze: haze(0.0004, 1), white: [0.97, 0.97, 0.97], hazeg: 0.6, scale: 1.6e5, warm: 152, stars: 60000, sunr: 0.0046, dusk: 0.10 },
    press: { star: B(4800, 4e-5), sun: [215, 38], gas: ray(2.4), haze: haze(0.5, 0.3), white: [0.97, 0.96, 0.94], hazeg: 0.75, scale: 2600, warm: 350, sunr: 0.02 },
  }; return { ...base, ...S[site]! }; }
