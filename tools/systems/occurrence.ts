/**
 * Counts what the maker of star systems makes, beside what surveys found. `npx vite-node tools/systems/occurrence.ts`. Three samples of a thousand: stars of a galaxy of the catalogue by their addresses, as the
 * sky has them; lone Sun-like stars and lone red dwarfs, for surveys look at those. How often giants come and how large loose rocky
 * planets grow was set by the surveys named here (make.ts, plan); all else is a check. Nothing is fitted to one system or one galaxy.
 */
import { galaxyScene } from '../../src/session/galaxy-scene';
import { deadBeside } from '../../src/session/star-system';
import { HOME } from '../../src/session/universe';
import { StarField } from '../../src/search/far';
import { specOf } from '../../src/search/find';
import { worldKind, type StarAt } from '../../src/names/where';
import { draw, bellDraw, wideChild } from '../../src/core/chain';
import type { Galaxy } from '../../src/photometric/census/galaxy';
import { drawnSeed, galaxySeed, type StarPlace } from '../../src/universe/address';
import { openCatalogue } from '../../src/universe/catalogue';
import { ETA_NOW } from '../../src/universe/cosmology';
import { dwarf, redLight } from '../../src/universe/systems/bodies';
import { company, FAINTEST, lone, widowed } from '../../src/universe/systems/remnant';
import { makeSystem } from '../../src/universe/systems/make';
import { AU, EARTH_KG, EARTH_M, SUN_KG, periodOf, stars, type Body, type StarSystem } from '../../src/universe/systems/record';

const N = Number(process.argv[2] ?? 1000), sky = openCatalogue({ seed: 1 }), galaxy = galaxySeed(1, HOME), field = new StarField(galaxyScene(sky.recordNow(HOME, ETA_NOW).galaxy as Galaxy, drawnSeed(1, HOME)), galaxy);
const found: StarAt[] = [], dead: StarAt[] = []; let asked = 0;
// Cells one after another along the plane at half the disc's reach: no star is chosen.
for (let i = 0; found.length < N && i < 20000; i++) for (let n = 0; n < 228 && found.length < N; n++) { const p: StarPlace = [9, 420 + i % 40, Math.floor(i / 40) - 20, 0, n], s = field.star(p); asked++; if (!s) continue; found.push(s); const d = deadBeside(galaxy, { ...s, in: p }); if (d) dead.push(d); }
const sample = (name: string, mass: (s: number) => number) => Array.from({ length: N }, (_, i) => { const s = wideChild(20261225, 'system', i), m = mass(s), d = dwarf(m); return makeSystem({ seed: s, mass: 1, light: redLight(d.radius, d.temperature), age: .5 + 9 * draw(s, `${name}.age`), metals: -.05 + .2 * bellDraw(s, `${name}.metals`), stars: 1 }); });
const sunlike = sample('sunlike', s => .8 + .4 * draw(s, 'sunlike.mass')), red = sample('red', s => .15 + .4 * draw(s, 'red.mass')), sky1000 = found.map(s => makeSystem(specOf(s)));

const planets = (s: StarSystem) => s.bodies.filter(b => b.kind === 'planet'), earths = (b: Body) => b.mass / EARTH_KG, R = (b: Body) => b.radius / EARTH_M, au = (b: Body) => b.orbit!.a / AU, days = (s: StarSystem, b: Body) => periodOf(s, b.id) / 86400;
const each = (l: StarSystem[], f: (s: StarSystem, b: Body) => boolean) => l.reduce((a, s) => a + planets(s).filter(b => f(s, b)).length, 0) / l.length, some = (l: StarSystem[], f: (s: StarSystem) => boolean) => l.filter(f).length / l.length;
const pc = (x: number, d = 1) => (100 * x).toFixed(d) + ' %', out: string[] = [], row = (...c: string[]) => out.push('| ' + c.join(' | ') + ' |');
const kepler = (s: StarSystem) => planets(s).filter(b => R(b) >= 1 && R(b) < 4 && days(s, b) < 400), with1 = sunlike.filter(s => kepler(s).length);
row('What', 'Ours', 'Measured', 'By'); row('---', '---', '---', '---');
const many = (n: number) => pc(some(sky1000, s => stars(s).length === n)), of = (n: number) => pc(some(sky1000, s => stars(s).length > n));
row('Stars of the sky alone / two / three / more', `${many(1)} / ${many(2)} / ${many(3)} / ${of(3)}`, '56 / 33 / 8 / 3 % (Sun-like only; red dwarfs are oftener alone)', 'Raghavan 2010, arXiv 1007.0414');
row('Sun-like: giants from 30 Earths at 2 to 8 AU, each 100 stars', (100 * each(sunlike, (_, b) => earths(b) >= 30 && au(b) >= 2 && au(b) < 8)).toFixed(1), '14.1 +2.0 -1.8', 'Fulton 2021, arXiv 2105.11584');
row('The same at 8 to 32 AU', (100 * each(sunlike, (_, b) => earths(b) >= 30 && au(b) >= 8 && au(b) < 32)).toFixed(1), '8.9 +3.0 -2.4', 'the same');
row('Sun-like with a hot Jupiter (over 60 Earths, under 10 days)', pc(some(sunlike, s => planets(s).some(b => earths(b) > 60 && days(s, b) < 10)), 2), '1.2 +- 0.38 %; under half of that by transits', 'Wright 2012, arXiv 1205.2273');
row('Sun-like with planets of 1 to 4 Earth radii within 400 days', pc(with1.length / N), '30 +- 3 %', 'Zhu 2018, arXiv 1802.09526');
row('How many those have', (with1.reduce((a, s) => a + kepler(s).length, 0) / with1.length).toFixed(2), '3.0 +- 0.3', 'the same');
row('Red dwarfs: planets of 1 to 4 Earth radii within 200 days, each star', each(red, (s, b) => R(b) >= 1 && R(b) < 4 && days(s, b) < 200).toFixed(2), '2.5 +- 0.2', 'Dressing and Charbonneau 2015, arXiv 1501.01623');
const rocky = sunlike.flatMap(s => planets(s).filter(b => ['rock', 'sea', 'cloud', 'ice'].includes(b.make) && earths(b) > .1 && !b.locked).map(b => s.bodies.some(m => m.about === b.id && !m.twin && m.mass > .004 * b.mass)));
row('Free-turning rocky worlds with a moon over 1/250 of their mass', pc(rocky.filter(Boolean).length / rocky.length), '1 in 12, from 1 in 45 to 1 in 4 (computed, not seen)', 'Elser 2011, arXiv 1105.4616');
// All stars of a volume, as a survey counts: whole cells of level 12 with the 8, 64 and 512 finer ones inside. One of a thousand systems a cell is enough.
const near: StarAt[] = [], lost: StarAt[] = [];
for (let q = 0; q < 24; q++) for (let level = 12; level <= 15; level++) { const k = 2 ** (level - 12), at = [3360 + 97 * q, 11 * q, 0]; for (let x = 0; x < k; x++) for (let y = 0; y < k; y++) for (let z = 0; z < k; z++) for (let n = 0; n < 1728; n = n === 227 ? 1500 : n + 1) { const p: StarPlace = [level, at[0]! * k + x, at[1]! * k + y, at[2]! * k + z, n], s = field.star(p); if (!s) { if (n < 228 && n % 40 === 39) break; continue; } near.push(s); const d = deadBeside(galaxy, { ...s, in: p }); if (d && d.dead! < 8) lost.push(d); } }
const some3 = near.filter((_, i) => i % Math.max(1, Math.floor(near.length / 3000)) === 0), kept3 = some3.map(s => makeSystem(specOf(s))), ours = kept3.reduce((a, s) => a + stars(s).filter(b => b.gone?.kind === 'white dwarf').length, 0) / some3.length, single = lost.length / near.length;
row('White dwarfs for each 100 stars over .35 suns, all of a volume', `${(100 * (ours + single)).toFixed(1)} (${near.length} stars, mean age ${(near.reduce((a, s) => a + s.age, 0) / near.length).toFixed(1)} Gyr)`, 'about 18, OUR conversion: 4.5 in a thousand cubic parsecs (measured) among some 80 stars, of which we take 3 in 10 to be over .35 suns (Kroupa 2001)', 'density: Hollands 2018, arXiv 1805.12590; the rest ours');
row('Of those, in company: OPEN FAULT of the star field (remnant.ts)', pc(ours / (ours + single)), 'about 25 %', 'Toonen 2017, A&A 602, A16');
const suns = sky1000.flatMap(stars), gone = suns.filter(b => b.gone), dwarfs = gone.filter(b => b.gone!.kind === 'white dwarf').length, alone = dead.filter(d => d.dead! < 8).length;
// The law alone, for every star there is: born by Kroupa's masses, evenly over ten billion years. Stars in company are counted with it.
{ const xi = (m: number) => m < .5 ? m ** -1.3 : .5 * m ** -2.3; let paired = 0, single2 = 0, all = 0; for (let T = .25; T < 10; T += .5) { const top = Math.min(100, (10 / T) ** .4), l = lone(T); let above = 0; for (let m = .0815; m < top; m *= 1.03) { const w = xi(m) * m * .03; all += w * (1 + 1.35 * company(m)); if (m > FAINTEST) above += w; paired += w * company(m) * widowed(m, T).share; } single2 += l.each * above; }
row('The same by the law alone, every star down to .08 suns', `${(100 * (paired + single2) / all).toFixed(1)}, ${pc(paired / (paired + single2), 0)} of them in company`, 'about 5.6, OUR conversion of the same density; about 25 % in company', 'as above'); }
row('White dwarfs for each 100 bright stars of the sky, in company / alone', `${(100 * dwarfs / N).toFixed(1)} / ${(100 * alone / N).toFixed(1)}`, 'not to be compared: these stars are picked by light', '-');
row('Neutron stars and black holes, in company / alone', `${gone.length - dwarfs} / ${dead.length - alone}`, 'none near enough to count; a law, not a measurement', '-');
out.push('', `Asked for ${asked} addresses to find ${found.length} stars.`, ''); row('A thousand systems of the sky hold', 'number'); row('---', '---');
const bodies = sky1000.flatMap(s => s.bodies.map(b => ({ s, b }))), kinds = new Map<string, number>(), add = (k: string) => kinds.set(k, (kinds.get(k) ?? 0) + 1);
for (const { b } of bodies) add(b.kind === 'star' ? b.gone ? `stars: ${b.gone.kind}` : 'stars: shining' : b.twin ? 'twin planets' : b.kind === 'moon' ? b.radius < 2e5 ? 'moons: small, caught or broken' : `moons: ${b.make}${b.air > 2e4 ? ' with air' : ''}` : b.kind === 'planet' ? `planets: ${worldKind(b)}` : b.kind === 'dwarf' ? 'small worlds of the belts' : 'comets');
for (const [k, n] of [...kinds].sort()) row(k, String(n)); row('rings', String(bodies.filter(x => x.b.ring).length));
row('moons that tides melt or warm (over 1 W m-2)', String(bodies.filter(x => (x.b.tide ?? 0) > 1).length)); row('largest moon that is no twin, Earth masses', Math.max(...bodies.filter(x => x.b.kind === 'moon' && !x.b.twin).map(x => earths(x.b))).toFixed(3));
row('mean mass of the main star, suns', (sky1000.reduce((a, s) => a + stars(s)[0]!.mass / SUN_KG, 0) / N).toFixed(2));
// Moons are rare as living worlds: counted among more stars.
let seas = 0, seaMoons = 0, among = 0; for (const s of sunlike) { among++; for (const b of s.bodies) if (b.make === 'sea') { if (b.kind === 'moon') seaMoons++; else seas++; } }
row(`seas among ${among} lone Sun-like stars: planets / moons`, `${seas} / ${seaMoons}`);
console.log(out.join('\n'));
