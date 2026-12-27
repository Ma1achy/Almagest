/** The example pictures: `npx vite-node tools/observe/examples.ts NAME OUT [small]`. Scenes are stand-ins (standins.ts); stars to V 6.5 are real, fainter ones made up in the right number. */
import { writeFileSync, mkdirSync } from 'node:fs';
import { GEAR, bayer, box, type Gear } from '../../src/observe/gear';
import { night, townFrom, type Night, type Town } from '../../src/observe/sky/night';
import { fromUnixMs } from '../../src/universe/time/clock';
import { centuries, fromHorizontal, julian, precess, toHorizontal, type Equatorial, type Place } from '../../src/observe/sky/ephemeris';
import { madeUpStars, realStars, type Star } from '../../src/observe/sky/stars';
import { expose, falloff, gather, type Glow, type View } from '../../src/observe/expose';
import { develop, type DevelopOptions } from '../../src/observe/develop';
import { eyePicture, eyeGear } from '../../src/observe/eyeview';
import { surfaceMagnitude } from '../../src/observe/light';
import { andromeda, aurora, milkyWay, orion, ridge } from './standins';
import { png } from './png';

const [name = '', out = 'out', size] = process.argv.slice(process.argv.findIndex(a => a.endsWith('examples.ts')) + 1), small = size === 'small';
mkdirSync(out, { recursive: true });
const TEIDE: Place = { latDeg: 28.25, lonDeg: -16.6, heightM: 2100 }, YORK: Place = { latDeg: 54.2, lonDeg: -1.2, heightM: 100 };
const jd = (s: string) => julian(fromUnixMs(Date.parse(s)));
const ofDate = (q: Equatorial, t: number) => precess(q, centuries(t));
function sky(centre: Equatorial, wide: number, faint: number, t: number): Star[] { return [...realStars(), ...madeUpStars(centre, wide, 6.5, faint)].map(s => ({ ...s, ...ofDate(s, t) })); }

interface Shot { place: Place; when: string; gear: Gear; seconds: number; count: number; gain?: number; aim: View['aim']; faint: number; wide: number; glow?: (faint: number, t: number) => Glow[]; town?: Town; haze: number; flux?: number; horizon?: [number, number]; develop: DevelopOptions; noMoon?: boolean; airC?: number; near?: [number, number]; seeing?: number; eye?: boolean; rollDeg?: number }
const core = { place: TEIDE, when: '2027-07-05T00:30:00Z', aim: { altDeg: 24, azDeg: 184 }, gear: GEAR.camera24, faint: 11.5, wide: 48, haze: .04, horizon: [4, 9] as [number, number], glow: (f: number) => [milkyWay(f)], develop: { middle: .035, lift: 6 }, eye: true };
const inTown: Town = { zenithV: townFrom(18.6), led: .5 };
const M31 = { raDeg: 10.685, decDeg: 41.269 }, M42 = { raDeg: 83.822, decDeg: -5.391 };
const SHOTS: Record<string, Shot> = {
  phone: { ...core, gear: GEAR.phone, seconds: 16, count: 1, faint: 9.5, develop: { middle: .04, lift: 6 } },
  mountain: { ...core, seconds: 15, count: 1, gain: 1 },
  town: { ...core, place: { ...TEIDE, heightM: 100 }, seconds: 15, count: 1, gain: 1, haze: .15, town: inTown },
  'town-short': { ...core, place: { ...TEIDE, heightM: 100 }, seconds: 2.5, count: 1, gain: 1, haze: .15, town: inTown },
  'moon-new': { ...core, seconds: 13, count: 1, gain: 1, when: '2027-07-04T00:35:00Z', develop: { whiteAt: 25, lift: 4 } },
  'moon-full': { ...core, seconds: 13, count: 1, gain: 1, when: '2027-07-18T23:35:00Z', develop: { whiteAt: 25, lift: 4 } },
  andromeda: { place: TEIDE, when: '2027-10-01T00:30:00Z', aim: M31, gear: GEAR.camera200, seconds: 60, count: 60, faint: 14.5, wide: 6.5, haze: .04, glow: (_f, t) => { const q = ofDate(M31, t); return [andromeda(q.raDeg, q.decDeg)]; }, develop: { skyOff: .92, middle: .02, lift: 12 }, rollDeg: 35 },
  'andromeda-one': { place: TEIDE, when: '2027-10-01T00:30:00Z', aim: M31, gear: GEAR.camera200, seconds: 60, count: 1, faint: 14.5, wide: 6.5, haze: .04, glow: (_f, t) => { const q = ofDate(M31, t); return [andromeda(q.raDeg, q.decDeg)]; }, develop: { skyOff: .92, middle: .02, lift: 12 }, rollDeg: 35 },
  orion: { place: YORK, when: '2027-01-07T22:30:00Z', aim: M42, gear: GEAR.newton, seconds: 60, count: 60, faint: 16.5, wide: 1.4, haze: .12, town: { zenithV: townFrom(20.5) }, glow: (_f, t) => { const q = ofDate(M42, t); return [orion(q.raDeg, q.decDeg)]; }, develop: { skyOff: .95, middle: .004, lift: 60 } },
  aurora: { place: YORK, when: '2027-03-08T22:30:00Z', aim: { altDeg: 24, azDeg: 355 }, gear: GEAR.camera14, seconds: 8, count: 1, gain: 1, faint: 9, wide: 62, haze: .1, town: { zenithV: townFrom(21) }, horizon: [9, 3], glow: (f, t) => [milkyWay(f), aurora(YORK, t, { edgeKm: 330, redKr: 14, greenKr: 9, northAz: 352 })], develop: { middle: .05, lift: 4 }, eye: true },
};
function crop(g: Gear, by: number): Gear { return by === 1 ? g : { ...g, sensor: { ...g.sensor, width: Math.round(g.sensor.width / by / 2) * 2, height: Math.round(g.sensor.height / by / 2) * 2, pixelUm: g.sensor.pixelUm * by } }; }

const s = SHOTS[name]; if (!s) throw new Error(`one of: ${Object.keys(SHOTS).join(' ')}`);
const t = jd(s.when), gear = small ? crop(s.gear, 4) : s.gear, aim = 'altDeg' in s.aim ? s.aim : ofDate(s.aim, t), centre = 'altDeg' in s.aim ? fromHorizontal(s.aim, s.place, t) : s.aim;
const n: Night = night({ place: s.place, jd: t, air: { heightM: s.place.heightM, haze: s.haze }, town: s.town, solarFlux: s.flux ?? 130, noStars: s.horizon != null });
const view: View = { gear, exposure: { seconds: s.seconds, count: s.count, gain: s.gain }, night: n, place: s.place, jd: t, aim, stars: sky(centre, s.wide, s.faint, t), glows: s.glow?.(s.faint, t), horizon: s.horizon && ridge(...s.horizon), airC: s.airC ?? 8, rollDeg: s.rollDeg };
const start = Date.now(), raw = expose(view), pic = develop(raw, { airC: s.airC ?? 8, ...s.develop, flat: s.horizon ? undefined : (x, y) => falloff(gear, x, y) });
png(`${out}/${name}.png`, pic.width, pic.height, pic.rgb);
if (s.eye) { const e = eyePicture({ ...view, gear: eyeGear(small ? 600 : 1500, s.gear) }); png(`${out}/${name}-eye.png`, e.width, e.height, e.rgb); }
const at = toHorizontal('altDeg' in aim ? fromHorizontal(aim, s.place, t) : aim, s.place, t), L = n.toward(at);
const facts = { name, when: s.when, gear: s.gear.name, seconds: s.seconds, count: s.count, height: +at.altDeg.toFixed(1), sunHeight: +n.sunAlt.toFixed(1), moonHeight: +n.moon.altDeg.toFixed(1), moonLit: +n.moon.lit.toFixed(2), sky: Object.fromEntries(Object.entries(L).map(([k, v]) => [k, +surfaceMagnitude(v).toFixed(2)])), skyElectrons: raw.sky.map(x => +(x * s.seconds).toFixed(1)), full: raw.full, stars: raw.stars, seconds_to_make: (Date.now() - start) / 1000 };
writeFileSync(`${out}/${name}.json`, JSON.stringify(facts, null, 1)); console.log(JSON.stringify(facts));
void [bayer, box, gather];
