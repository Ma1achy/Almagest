/**
 * A star system's record (universe/systems) as spheres for the body pass, at one moment and for one eye. The record may hold sixty bodies; the picture
 * takes the suns and those that send most light to the eye, `most` in all. Land and air go to the worlds near enough to show them.
 */
import { childFrame, PC_PER_KM, type Frame } from '../../core/frames';
import { draw } from '../../core/chain';
import { phase, rate, seconds, type Moment } from '../../universe/clock';
import { feedsOf } from '../../universe/systems/feeding';
import { gassyOf } from '../../universe/systems/gassy';
import { beat } from '../../universe/systems/pulse';
import { orbitAxes, places, turnOf } from '../../universe/systems/orbit';
import { gravity, luminosity, periodOf, ownSeed, starsUnder, SUN_KG, worldSeed, type Body, type StarSystem, type V3 } from '../../universe/systems/record';
import { acos, Chance } from '../../universe/systems/chance';
import { thinAir, type Air } from './air';
import { EJECTION } from './white-corona';
import { novaShell, shellPower } from './nova-shell';
import type { Land } from './land/relief';
import { airOf as livingAir, fromBody, landOf as livingLand, wet, type Past, type Planet } from './living/record';
import { groundLaw } from './grown';
import { ovalOf } from '../../aurora/field';
import type { OwnGlobe } from '../../aurora/index';
import { AU_M, holeSphere, isDisc, sentAt, youngDisc, type BodyScene, type Sphere } from './scene';
import { discOf } from './hole/index';
import { laidOn, lonely, nodOn } from '../../nods/stand';
import { roundsLaid } from '../../craft/round';

/** Bodies drawn at once: the one setting that bounds what a star system costs a picture. */
export const MOST = 16, MOST_EVER = 32;
/** Seen from nearer than this many radii a rocky world gets its land, and one world its air. */
const LAND_RADII = 700, LANDS = 2;

/**
 * From the record's axes to the scene's, which the system's frame shares: the scene's are left-handed, so one axis turns about, and orbits and turning
 * then run the same way round. The system's plane lies as its seed says: stars' planes do not follow the galaxy's.
 */
export function outward(s: StarSystem): (v: readonly number[]) => V3 {
  const c = new Chance(s.spec.seed >>> 0, 0x5afe), tip = acos(1 - 2 * c.u(0, 0, 0)), n = 2 * Math.PI * c.u(0, 0, 1), st = Math.sin(tip), ct = Math.cos(tip), sn = Math.sin(n), cn = Math.cos(n);
  return v => { const x = v[0]!, y = -v[1]!, z = v[2]!; return [cn * x - sn * ct * y + sn * st * z, sn * x + cn * ct * y - cn * st * z, st * y + ct * z]; };
}

type Table = NonNullable<Sphere['reflects']>;
/** Share of light sent back by wavelength: shapes of the spectra of Jupiter, Neptune, Venus, icy moons and dark carbon ground in round numbers (PRIOR, typed from memory); beyond 5 um all glow nearly as black bodies. */
const REFLECT: Record<string, Table> = {
  // Ammonia cloud under haze; methane takes bites out of the red.
  cream: [[.3, .28], [.4, .35], [.5, .47], [.6, .55], [.7, .53], [.73, .38], [.76, .5], [.89, .12], [.94, .4], [1.2, .2], [1.6, .2], [2.2, .05], [5, .05]],
  // Clear cold gas over deep methane: blue.
  blue: [[.3, .5], [.4, .56], [.48, .55], [.54, .44], [.58, .4], [.62, .22], [.66, .2], [.73, .06], [.89, .02], [1.2, .04], [1.6, .05], [2.2, .01], [5, .02]],
  // Water cloud: white.
  white: [[.3, .7], [.45, .78], [.7, .78], [1, .72], [1.5, .4], [2, .2], [3, .05], [5, .04]],
  // Too warm for cloud: sodium and potassium swallow the red, little comes back.
  clear: [[.3, .22], [.4, .16], [.5, .09], [.59, .03], [.7, .03], [.77, .01], [1, .02], [5, .02]],
  sulphur: [[.3, .35], [.38, .48], [.45, .66], [.55, .78], [.7, .83], [1, .82], [1.5, .55], [2, .4], [3, .05], [5, .04]],
  sea: [[.3, .33], [.4, .32], [.48, .27], [.55, .24], [.65, .235], [.8, .27], [1, .27], [1.4, .1], [1.6, .16], [2.2, .1], [5, .03]],
  ice: [[.3, .5], [.4, .62], [.5, .69], [.7, .7], [.9, .68], [1.05, .6], [1.3, .55], [1.5, .15], [1.8, .3], [2, .08], [2.2, .15], [3, .02], [5, .03]],
  stained: [[.3, .16], [.4, .24], [.5, .33], [.6, .4], [.8, .44], [1.05, .42], [1.3, .4], [1.5, .2], [2, .15], [2.2, .2], [3, .03], [5, .04]],
  rock: [[.3, .06], [.4, .09], [.5, .12], [.6, .16], [.75, .19], [1, .2], [1.6, .24], [2.2, .23], [5, .06]],
  soot: [[.3, .032], [.5, .04], [.7, .05], [1, .06], [2.2, .08], [5, .04]],
};
export const colour = (b: Body): Table => REFLECT[b.make === 'giant' ? b.warmth < 170 ? 'cream' : b.warmth < 350 ? 'white' : 'clear' : b.make === 'neptune' ? b.warmth < 110 ? 'blue' : b.warmth < 350 ? 'white' : 'clear'
  : b.make === 'cloud' ? 'sulphur' : b.make === 'ice' ? b.kind === 'dwarf' || b.id.length % 2 ? 'stained' : 'ice' : b.make as 'rock' | 'sea' | 'soot'] ?? REFLECT.rock!;
/** Of all of a sun's light; between .3 and 3 um, weighted roughly as sunlight. */
const bond = (t: Table) => { const w = [[.35, .1], [.45, .18], [.55, .18], [.65, .15], [.8, .18], [1.1, .12], [1.6, .06], [2.2, .03]] as const; return w.reduce((a, [um, k]) => a + k * sentAt(t, um), 0); };

/** Under this pressure no wind moves dust: soil beaten to flour by small hits, as on the Moon. Over it sand and dust drift, and mud once dried and cracked, as on Mars. */
const AIRLESS_PA = 50;
/** Whether every dry world has the old ground close by (land/strewn.ts). Off until a landing on it was drawn beside the old pictures and its cost on a graphics card is known. */
const STREWN_LANDINGS: boolean = false;
/** Kept for as long as the body's record is: the pages of a ground go by the land's own object. */
const lands = new WeakMap<Body, Land>(), airs = new WeakMap<Body, Air>();
export function landOf(s: StarSystem, b: Body): Land {
  let l = lands.get(b);
  if (l) return l;
  const seed = b.land ?? 1 + Math.floor(draw(worldSeed(s, b), 'world.land') * 65535), oldestGyr = Math.min(3.9, Math.max(.1, .9 * s.spec.age)), made = groundLaw(s, b, oldestGyr);
  lands.set(b, l = { seed, gravity: Number(gravity(b).toPrecision(4)), oldestGyr, ...made ? { made } : { inside: worldSeed(s, b) }, ...STREWN_LANDINGS ? { strewn: b.air > AIRLESS_PA ? 'mars' as const : 'moon' as const } : made ? {} : { close: true } });
  return l;
}
/** Thin air of carbon dioxide with dust; thicker, of nitrogen, with little. Beyond two bars the tables do not hold and none is drawn. */
function airOf(s: StarSystem, b: Body): Air | undefined {
  if (b.make === 'cloud') return airs.get(b) ?? (airs.set(b, { ...thinAir, pressurePa: 1.9e5, temperatureK: Math.max(300, b.warmth), molarKg: .044, dust: { ...thinAir.dust, depth: 3, radiusUm: 1 } }), airs.get(b));
  if (!(b.air > 50 && b.air < 2e5) || b.make !== 'rock' && b.make !== 'sea' && b.make !== 'ice') return undefined;
  let a = airs.get(b);
  // Over ice in the cold: nitrogen with methane, and the tar that sunlight makes of it, as deep as the column of gas is over that of Titan.
  if (!a && b.make === 'ice' && b.warmth < 150) { const cold = livingAir(livingPlanet(s, b))!; airs.set(b, a = { ...cold, dust: { ...cold.dust, depth: Number((3 * Math.min(1.5, b.air / gravity(b) / (1.467e5 / 1.352))).toPrecision(3)) } }); }
  if (!a) airs.set(b, a = b.air < 5000 ? { ...thinAir, pressurePa: b.air, temperatureK: Math.max(120, b.warmth), dust: { ...thinAir.dust, depth: .4 * Math.min(1, b.air / 700) } }
    : { ...thinAir, pressurePa: b.air, temperatureK: Math.max(120, b.warmth), molarKg: .029, rayleighM2: 4.6e-31, dust: { ...thinAir.dust, depth: .06, radiusUm: .5 } });
  return a;
}

/** The ball one is at as a living planet (living/record.ts): seas that are liquid, ground under thick air, and balls of gas. Others stay as they are. */
/** The living planet's record of a body, as the engine draws it. */
export function livingPlanet(s: StarSystem, b: Body): Planet {
  const p = fromBody({ ...b, still: b.locked && s.bodies.some(x => x.id === b.about && x.temperature > 0) }, landOf(s, b).seed, s.spec.age, pastOf(s, b)), imagined = b.carries?.imagined;
  if (imagined === undefined) return p;
  const suns = b.orbit ? sunsOf(s, b) : 1;
  return { ...p, imagined, ...suns > 1 && { suns } };
}
/** Suns that light it about as much as the brightest does: those it circles together. A companion far off is a bright star in its sky. */
function sunsOf(s: StarSystem, b: Body): number { const host = b.kind === 'moon' ? s.bodies.find(x => x.id === b.about) : b, l = host?.about ? starsUnder(s, host.about).map(luminosity) : []; return l.filter(x => x > 0.1 * Math.max(...l)).length; }
/** Its suns as its air and leaves have known them: the warmth of the brightest, and their light over what the Earth gets, at its mean distance (of a moon: its planet's). */
function pastOf(s: StarSystem, b: Body): Past {
  const suns = s.bodies.filter(x => x.kind === 'star' && x.temperature > 0), host = b.about ? s.bodies.find(x => x.id === b.about) : undefined, a = (b.kind === 'moon' ? host?.orbit?.a : b.orbit?.a) ?? AU_M, lum = suns.reduce((n, x) => n + luminosity(x), 0);
  return { world: worldSeed(s, b), star: suns.length ? suns.reduce((p, q) => luminosity(q) > luminosity(p) ? q : p).temperature : 5772, light: lum / (4 * Math.PI * a * a) / 1361 };
}
/** What lies and grows on a planet's ground close by follows from its record: life where its air has the oxygen that leaves made (living/relief.ts paints them by the same), the old dry ground where nothing grows. */
const history = (land: Land, p: Planet): Land => wet(p) && (p.gases.o2 ?? 0) > 0.02 ? { ...land, grown: true, close: true } : STREWN_LANDINGS && !wet(p) ? { ...land, strewn: 'mars' } : land;
const planets = new WeakMap<Body, { planet: Planet; land?: Land; air?: Air } | null>();
export function lives(s: StarSystem, b: Body): { planet: Planet; land?: Land; air?: Air } | null {
  let p = planets.get(b);
  if (p === undefined) {
    const planet = livingPlanet(s, b), bare = livingLand(planet), air = livingAir(planet), land = bare?.planet && history(bare, planet);
    planets.set(b, p = planet.giant || b.make === 'sea' && wet(planet) || b.make === 'rock' && b.air > 2e4 && b.air < 1e6 ? { planet, ...(bare ? { land: land || bare } : {}), ...(air ? { air } : {}) } : null);
  }
  return p;
}

/** Below the tops of a cloud that covers all of a world, so far up, m: from there on one is in it and its ground comes; over them it is the ball of its cloud. */
const DECK_M = 6e4, under = (x: { b: Body; d: number }) => x.b.make === 'cloud' && x.d < x.b.radius + DECK_M;
/** Its oval, where it has a field and air to shine: laid out anew when it has turned by a twenty-fourth. */
const ovals = new WeakMap<Body, { key: string; made: OwnGlobe | null }>();
function aurora(s: StarSystem, b: Body, suns: readonly Body[], to: readonly number[] | null, [x, y, z]: readonly [V3, V3, V3]): Partial<Sphere> {
  const gas = b.make === 'giant' || b.make === 'neptune'; if (!to || !suns.length || !gas && b.air < 500) return {};
  const way = [x, y.map(v => -v), z].map(r => r[0]! * to[0]! + r[1]! * to[1]! + r[2]! * to[2]!), turn = Math.round(Math.atan2(way[1]!, way[0]!) / Math.PI * 12), up = Number(way[2]!.toFixed(2)), key = `${turn},${up}`, had = ovals.get(b); if (had?.key === key) return had.made ? { aurora: { globe: had.made } } : {};
  const a = turn * Math.PI / 12, r = Math.sqrt(Math.max(0, 1 - up * up)), watts = suns.reduce((q, k) => q + luminosity(k), 0), made = ovalOf({ seed: landOf(s, b).seed, massKg: b.mass, radiusM: b.radius, daySeconds: Math.abs(b.day), ageGyr: s.spec.age, make: gas ? b.make === 'giant' ? 'gas' : 'thin' : 'rock', star: { watts, au: Math.hypot(...to) / AU_M, ageGyr: s.spec.age }, air: gas ? 'hydrogen' : b.make === 'sea' ? 'air' : 'carbon dioxide' }, [r * Math.cos(a), r * Math.sin(a), up]);
  ovals.set(b, { key, made }); return made ? { aurora: { globe: made } } : {};
}
/** From a body to the brightest sun, m. */
function sub3(pos: (id: string) => V3, b: Body, suns: readonly Body[]): V3 | null { const k = [...suns].sort((p, q) => luminosity(q) - luminosity(p))[0]; if (!k) return null; const p = pos(b.id), q = pos(k.id); return [q[0] - p[0], q[1] - p[1], q[2] - p[2]]; }
/** The frame of a system that stands at a place of the scene (its units), on the scene's axes. */
export function systemFrame(s: StarSystem, scene: Frame, offset: V3, id = `system-${s.spec.seed}`): Frame {
  return childFrame(scene, { id, kind: 'system', unitPc: PC_PER_KM / 1e3, offset, radius: Math.max(200 * AU_M, ...[...s.bodies, ...s.pairs].map(b => 3 * (b.orbit?.a ?? 0)), ...s.bodies.map(b => b.fed || b.compact ? 200 * b.radius : b.birth ? 1e5 * AU_M : 0)) });
}

/** One record for as long as the body's own is: the picture's tables go by it. */
const discs = new WeakMap<Body, ReturnType<typeof youngDisc>>();
function youngOf(b: Body) { let d = discs.get(b); if (!d && isDisc(b.birth)) discs.set(b, d = youngDisc(b.birth)); return d!; }
const len = (v: readonly number[]) => Math.sqrt(v[0]! * v[0]! + v[1]! * v[1]! + v[2]! * v[2]!);
/** What is in the picture at `time` for an eye at `eye` (m on the system's axes; none: by their own light alone). */
export function placed(s: StarSystem, frame: Frame, time: Moment, eye: V3 | null, most = MOST, kept?: string): BodyScene {
  const flip = outward(s), where = places(s, time), suns = s.bodies.filter(b => b.kind === 'star'), pos = (id: string) => flip(where.get(id)!);
  const far = (b: Body) => { const p = pos(b.id); return eye ? len([p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]]) : AU_M; };
  const all = s.bodies.filter(b => b.kind !== 'star').map(b => {
    const p = where.get(b.id)!, d = far(b), lit = suns.reduce((a, x) => { const q = where.get(x.id)!; return a + luminosity(x) / Math.max(1, (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2); }, 0);
    return { b, d, size: b.radius / d, light: lit * (b.radius / d) ** 2 };
  }).sort((x, y) => Number(y.size > .01) - Number(x.size > .01) || y.light - x.light || (x.b.id < y.b.id ? -1 : 1));
  // The ball that is nearest by its own size is never left out: the camera may stand in its frame.
  const near = [...all].sort((x, y) => y.size - x.size), first = near.filter((x, i) => !i || x.b.id === kept), rest = [...first, ...all.filter(x => !first.includes(x))].slice(0, Math.max(1, Math.min(most, MOST_EVER) - suns.length)), landed = new Set(near.filter(x => rest.includes(x))
    .filter(x => (x.b.make === 'rock' || x.b.make === 'ice' || under(x)) && x.b.radius > 2.5e5 && x.d < LAND_RADII * x.b.radius).slice(0, LANDS).map(x => x.b)), airy = near.find(x => rest.includes(x) && x.d < 3 * LAND_RADII * x.b.radius && (x.b.make !== 'cloud' || under(x)) && airOf(s, x.b))?.b;
  const at = near.find(x => rest.includes(x)), life = at && at.d < LAND_RADII * at.b.radius ? lives(s, at.b) : null;
  // A black hole that nothing falls into sends no light: the record has it, the picture has nothing to show until it bends what is behind.
  const spheres: Sphere[] = suns.filter(b => b.fed || b.gone?.kind !== 'black hole' || suns.some(x => x.feeds?.to === b.id)).map(b => {
    const [x, y, z] = turnOf(s, b, time).map(flip) as [V3, V3, V3];
    if (b.fed) return holeSphere(b.id, pos(b.id), discOf(b.fed.disc ?? 'thin', b.mass / SUN_KG, b.fed.eddington, s.spec.seed % 65536), [...x, -y[0], -y[1], -y[2], ...z]);
    // A disc keeps its axes: they do not turn with the star. Right-handed as one sees them, as in birthScene: the scene's own are left-handed.
    if (b.birth && isDisc(b.birth)) return { id: b.id, position: pos(b.id), radiusM: b.radius, temperatureK: b.temperature, birth: { disc: youngOf(b), axes: [...flip([1, 0, 0]), ...flip([0, 1, 0]), ...flip([0, 0, 1])], since: s.spec.since ? BigInt(s.spec.since) : 0n } };
    if (b.compact) {
      const s0 = turnOf(s, { ...b, day: Infinity, turn: 0 }, time).map(flip) as [V3, V3, V3];
      return { id: b.id, position: pos(b.id), radiusM: b.radius, temperatureK: b.temperature, compact: { star: b.compact, seed: ownSeed(s, b), day: Math.abs(b.day), mass: b.mass, axes: [...x, ...y, ...z], still: [...s0[0], ...s0[1], ...s0[2]], since: s.spec.since ? BigInt(s.spec.since) : 0n }, ...(b.shell ? { shell: { ...b.shell, power: shellPower(b.shell.years), axes: [...s0[0], ...s0[1], ...s0[2]] } } : {}) };
    }
    // A hole fed by a star: what falls in is drawn with the pair (feeding.ts); it has no face of its own.
    if (b.make === 'hole') return { id: b.id, position: pos(b.id), radiusM: b.radius, temperatureK: b.temperature };
    // What is left of a star is an even ball: no grains, no spots, no flares.
    if (b.gone) return { id: b.id, position: pos(b.id), radiusM: b.radius, temperatureK: b.temperature };
    const own = ownSeed(s, b), gas = b.gas ?? gassyOf(b, own);
    if (gas) return { id: b.id, position: pos(b.id), radiusM: b.radius, temperatureK: b.temperature, gassy: { gas, seed: b.pattern?.seed ?? own, axes: [...x, ...y, ...z], mass: b.mass, day: Math.abs(b.day), t: b.pattern?.t ?? 0, since: s.spec.since ? BigInt(s.spec.since) : 0n } };
    const now = beat(b, own, time);
    return { id: b.id, position: pos(b.id), radiusM: b.radius * now.wide, temperatureK: b.temperature * now.heat,
      star: { seed: (s.spec.seed ^ Math.imul(b.id.charCodeAt(0), 0x9e3779b1)) >>> 0, gravity: gravity(b), day: Math.abs(b.day), axes: [...x, -y[0], -y[1], -y[2], ...z], ...(b.staged ? { mask: b.staged.mask, thrown: b.staged.thrown && EJECTION, flare: b.staged.flare, cycle: b.staged.cycle, deep: b.staged.deep, since: s.spec.since ? BigInt(s.spec.since) : 0n } : {}) } };
  });
  // A star that fills its lobe, and what it feeds.
  for (const b of suns) {
    const to = b.feeds && suns.find(x => x.id === b.feeds!.to), at = to && spheres.find(x => x.id === to.id), pair = to && s.pairs.find(p => p.members.includes(b.id) && p.members.includes(to.id)); if (!to || !at || !pair) continue;
    const g = where.get(b.id)!, e = where.get(to.id)!, d = g.map((v, i) => v - e[i]!) as V3, x = d.map(v => v / len(d)) as V3, z = orbitAxes(s, pair.about, pair.orbit)[2], y: V3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]], seed = ownSeed(s, to), period = periodOf(s, pair.id);
    at.eats = { giver: b.id, seed, period, turn: to.compact ? phase(time, rate(to.day)) + to.turn : 0, crust: to.compact ? [to.compact.pole, to.compact.belt] : [0, 0], feeds: feedsOf(to, b, period, seed, seconds(time), time, s.spec.since ? BigInt(s.spec.since) : 0n), axes: [...flip(x), ...flip(y), ...flip(z)] };
    const shell = to.compact?.kind === 'white dwarf' && novaShell(b.feeds!.rate, seed, at.eats.axes, time); if (shell) at.shell = shell;
  }
  for (const { b } of rest) {
    // The ground's rows: x and the pole as they are, and the middle one turned about, so that a proper turn leads from the system's axes to them.
    const [x, y, z] = turnOf(s, b, time).map(flip) as [V3, V3, V3], table = colour(b);
    spheres.push({ id: b.id, position: pos(b.id), radiusM: b.radius, temperatureK: 0, albedo: Number(bond(table).toFixed(3)), reflects: table, gravity: gravity(b),
      spin: { pole: z, periodS: Math.abs(b.day), axes: [...x, -y[0], -y[1], -y[2], ...z], way: b.day < 0 ? 1 : -1 },
      ...(b.make === 'giant' || b.make === 'neptune' || b.make === 'cloud' ? { inertia: 20000 } : b.make === 'sea' ? { inertia: 8000 } : {}),
      ...(b.ring && b.ring.depth > 1e-5 ? { ring: { ...b.ring, kelvin: Math.max(b.warmth, 20) } } : {}),
      ...(landed.has(b) ? { land: landOf(s, b) } : {}), ...(airy === b ? { air: airOf(s, b)! } : {}), ...(life && at!.b === b ? life : {}), ...(at?.b === b && at.d < 30 * b.radius ? aurora(s, b, suns, sub3(pos, b, suns), [x, y, z]) : {}) });
  }
  // What goes round the world one is at.
  const craft = at && at.d < LAND_RADII * at.b.radius ? roundsLaid(s, at.b, flip) : [];
  // The small find of the world one is at, where it has one.
  const own = at && spheres.find(x => x.id === at.b.id)?.land ? nodOn(s, at.b, life?.planet ?? null) : null, laid = [...craft, ...own ? [laidOn(s, at!.b, own)] : [], ...at ? lonely(s, at.b.id, flip) : []];
  return { frame, time, spheres, detailed: 2, calm: .04, ...laid.length && { laid } };
}
