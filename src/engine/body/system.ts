import { largest } from '../visible';
import { childFrame, PC_PER_KM, type Frame } from '../../core/frames';
import { phase, rate, seconds, type Moment } from '../../universe/clock';
import { feedsOf } from '../../universe/systems/feeding';
import { gassyOf } from '../../universe/systems/gassy';
import { beat } from '../../universe/systems/pulse';
import { orbitAxes, places, turnOf } from '../../universe/systems/orbit';
import { gravity, luminosity, periodOf, ownSeed, SUN_KG, worldSeed, type Body, type StarSystem, type V3 } from '../../universe/systems/record';
import { acos, Chance } from '../../universe/systems/chance';
import { thinAir, type Air } from './air';
import { EJECTION } from '../../kinds/star/white-corona';
import { novaShell, shellPower } from '../../universe/systems/nova';
import type { Land } from '../../kinds/planet/land/relief';
import { airOf as livingAir, landOf as livingLand, molar, rayleigh, wet, type Planet } from '../../kinds/planet/living/record';
import { drawnLiving, hasPlants, landSeed, livingPlanet, magnetOf, mayShine } from '../../kinds/planet/living/of-body';
import { bond, colour } from './reflect';
import { groundLaw } from './grown';
import { ovalOf } from '../../kinds/aurora/field';
import type { OwnGlobe } from '../../kinds/aurora/index';
import { AU_M, holeSphere, isDisc, youngDisc, type BodyScene, type Sphere } from './scene';
import { discOf } from '../../universe/systems/hole-disc';
import { laidOn, lonely, nodOn } from '../../guide/nods/stand';
import { roundsLaid } from '../../makers/craft/round';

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

/** Under this pressure no wind moves dust: soil beaten to flour by small hits, as on the Moon. Over it sand and dust drift, and mud once dried and cracked, as on Mars. */
const AIRLESS_PA = 50;
/** Whether every dry world has the old ground close by (kinds/planet/land/strewn.ts). Off until a landing on it was drawn beside the old pictures and its cost on a graphics card is known. */
const STREWN_LANDINGS: boolean = false;
/** Kept for as long as the body's record is: the pages of a ground go by the land's own object. */
const lands = new WeakMap<Body, Land>();
export function landOf(s: StarSystem, b: Body): Land {
  let l = lands.get(b);
  if (l) return l;
  const seed = landSeed(s, b), oldestGyr = Math.min(3.9, Math.max(.1, .9 * s.spec.age)), made = groundLaw(s, b, oldestGyr);
  lands.set(b, l = { ...b.mix && { crust: b.mix.layers.crust }, seed, gravity: Number(gravity(b).toPrecision(4)), oldestGyr, ...made ? { made } : { inside: worldSeed(s, b) }, ...STREWN_LANDINGS ? { strewn: b.air > AIRLESS_PA ? 'mars' as const : 'moon' as const } : made ? {} : { close: true } });
  return l;
}
const airs = new WeakMap<Body, Air>();

export function airOf(system: StarSystem, body: Body): Air | undefined {
  const saved = airs.get(body);
  if (saved) return saved;
  const { air, warmth, make, mix } = body;
  let result: Air;
  if (make === 'cloud') {
    // source: body pass cloud deck, tables valid below two bars
    result = { ...thinAir, pressurePa: 1.9e5, temperatureK: Math.max(300, warmth), molarKg: .044,
      dust: { ...thinAir.dust, depth: 3, radiusUm: 1 } };
  } else {
    if (!(air > 50 && air < 2e5) || make !== 'rock' && make !== 'sea' && make !== 'ice') return;
    if (make === 'ice' && warmth < 150) {
      // source: body pass haze column relative to Titan
      const cold = livingAir(livingPlanet(system, body))!;
      const depth = Number((3 * Math.min(1.5, air / gravity(body) / (1.467e5 / 1.352))).toPrecision(3));
      result = { ...cold, dust: { ...cold.dust, depth } };
    } else {
      // source: body pass dust law and optical constants of preset worlds
      result = air < 5000
        ? { ...thinAir, pressurePa: air, temperatureK: Math.max(120, warmth), dust: { ...thinAir.dust, depth: .4 * Math.min(1, air / 700) } }
        : { ...thinAir, pressurePa: air, temperatureK: Math.max(120, warmth), molarKg: .029, rayleighM2: 4.6e-31,
          dust: { ...thinAir.dust, depth: .06, radiusUm: .5 } };
    }
  }
  if (mix) {
    result.molarKg = molar(mix.gases);
    result.rayleighM2 = rayleigh(mix.gases);
  }
  airs.set(body, result);
  return result;
}

/** What lies and grows on a planet's ground close by follows from its record: life where its air has the oxygen that leaves made (kinds/planet/living/relief.ts paints them by the same), the old dry ground where nothing grows. */
const history = (land: Land, p: Planet): Land => hasPlants(p) ? { ...land, grown: true, close: true } : STREWN_LANDINGS && !wet(p) ? { ...land, strewn: 'mars' } : land;
/** The ball one is at as a living planet (kinds/planet/living/record.ts): seas that are liquid, ground under thick air, and balls of gas. Others stay as they are. */
const planets = new WeakMap<Body, { planet: Planet; land?: Land; air?: Air } | null>();
export function lives(s: StarSystem, b: Body): { planet: Planet; land?: Land; air?: Air } | null {
  let p = planets.get(b);
  if (p === undefined) {
    const planet = livingPlanet(s, b), bare = livingLand(planet), air = livingAir(planet), land = bare?.planet && history(bare, planet);
    planets.set(b, p = drawnLiving(b, planet) ? { planet, ...(bare ? { land: land || bare } : {}), ...(air ? { air } : {}) } : null);
  }
  return p;
}

/** Below the tops of a cloud that covers all of a world, so far up, m: from there on one is in it and its ground comes; over them it is the ball of its cloud. */
const DECK_M = 6e4, under = (x: { b: Body; d: number }) => x.b.make === 'cloud' && x.d < x.b.radius + DECK_M;
const hasLand = (x: { b: Body; d: number }) => (x.b.make === 'rock' || x.b.make === 'ice' || under(x)) && x.b.radius > 2.5e5 && x.d < LAND_RADII * x.b.radius;

export function surfaceOf(s: StarSystem, b: Body): Pick<Sphere, 'land' | 'planet' | 'radiusM'> {
  const life = lives(s, b);
  const land = life?.land ?? (hasLand({ b, d: b.radius }) ? landOf(s, b) : undefined);
  return { radiusM: b.radius, land, planet: life?.planet };
}

/** Its oval, where it has a field and air to shine: laid out anew when it has turned by a twenty-fourth. */
const ovals = new WeakMap<Body, { key: string; made: OwnGlobe | null }>();
function aurora(s: StarSystem, b: Body, suns: readonly Body[], to: readonly number[] | null, [x, y, z]: readonly [V3, V3, V3]): Partial<Sphere> {
  if (!to || !suns.length || !mayShine(b)) return {};
  const way = [x, y.map(v => -v), z].map(r => r[0]! * to[0]! + r[1]! * to[1]! + r[2]! * to[2]!), turn = Math.round(Math.atan2(way[1]!, way[0]!) / Math.PI * 12), up = Number(way[2]!.toFixed(2)), key = `${turn},${up}`, had = ovals.get(b); if (had?.key === key) return had.made ? { aurora: { globe: had.made } } : {};
  const a = turn * Math.PI / 12, r = Math.sqrt(Math.max(0, 1 - up * up)), watts = suns.reduce((q, k) => q + luminosity(k), 0), made = ovalOf(magnetOf(s, b, watts, Math.hypot(...to) / AU_M), [r * Math.cos(a), r * Math.sin(a), up]);
  ovals.set(b, { key, made }); return made ? { aurora: { globe: made } } : {};
}
/** From a body to the brightest sun, m. */
export function sub3(pos: (id: string) => V3, b: Body, suns: readonly Body[]): V3 | null { const k = [...suns].sort((p, q) => luminosity(q) - luminosity(p))[0]; if (!k) return null; const p = pos(b.id), q = pos(k.id); return [q[0] - p[0], q[1] - p[1], q[2] - p[2]]; }
/** The frame of a system that stands at a place of the scene (its units), on the scene's axes. */
export function systemFrame(s: StarSystem, scene: Frame, offset: V3, id = `system-${s.spec.seed}`): Frame {
  return childFrame(scene, { id, kind: 'system', unitPc: PC_PER_KM / 1e3, offset, radius: Math.max(200 * AU_M, ...[...s.bodies, ...s.pairs].map(b => 3 * (b.orbit?.a ?? 0)), ...s.bodies.map(b => b.fed || b.compact ? 200 * b.radius : b.birth ? 1e5 * AU_M : 0)) });
}

/** One record for as long as the body's own is: the picture's tables go by it. */
const discs = new WeakMap<Body, ReturnType<typeof youngDisc>>();
function youngOf(b: Body) { let d = discs.get(b); if (!d && isDisc(b.birth)) discs.set(b, d = youngDisc(b.birth)); return d!; }
const len = (v: readonly number[]) => Math.sqrt(v[0]! * v[0]! + v[1]! * v[1]! + v[2]! * v[2]!);
/** What is in the picture at `time` for an eye at `eye` (m on the system's axes; none: by their own light alone). */
export function placed(s: StarSystem, frame: Frame, time: Moment, eye: V3 | null, most = MOST, kept?: string, view?: { focalPx: number; before: readonly Sphere[] }): BodyScene {
  const flip = outward(s), where = places(s, time), suns = s.bodies.filter(b => b.kind === 'star'), pos = (id: string) => flip(where.get(id)!);
  const far = (b: Body) => { const p = pos(b.id); return eye ? len([p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]]) : AU_M; };
  const all = s.bodies.filter(b => b.kind !== 'star').map(b => {
    const p = where.get(b.id)!, d = far(b), lit = suns.reduce((a, x) => { const q = where.get(x.id)!; return a + luminosity(x) / Math.max(1, (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2); }, 0);
    return { b, d, size: b.radius / d, light: lit * (b.radius / d) ** 2 };
  }).sort((x, y) => Number(y.size > .01) - Number(x.size > .01) || y.light - x.light || (x.b.id < y.b.id ? -1 : 1));
  // The ball that is nearest by its own size is never left out: the camera may stand in its frame.
  const near = [...all].sort((x, y) => y.size - x.size);
  const limit = Math.max(1, Math.min(most, MOST_EVER) - suns.length);
  const first = near.filter((x, i) => !i || x.b.id === kept).slice(0, limit);
  const others = all.filter(x => !first.includes(x));
  if (eye && all.length > limit) {
    const candidates = others.map(({ b, d }) => ({
      key: b.id, radiusPx: (view?.focalPx ?? 1) * Math.max(b.radius, b.ring?.depth ? b.ring.outer : 0) / d,
    }));
    const picked = largest(candidates, limit - first.length, new Set(view?.before.map(s => s.id)));
    const ids = new Set(picked.map(x => x.key));
    first.push(...others.filter(x => ids.has(x.b.id)));
  } else first.push(...others.slice(0, limit - first.length));
  const rest = first, close = near.filter(x => rest.includes(x));
  const at = close[0], life = at && at.d < LAND_RADII * at.b.radius ? lives(s, at.b) : null;
  const detail = (all: typeof close, slots: number, field: 'land' | 'air') => {
    if (!view || all.length <= slots) return all.slice(0, slots).map(x => x.b);
    const previous = new Set(view.before.filter(s => s[field]).map(s => s.id));
    const candidates = all.map(x => ({ key: x.b.id, b: x.b, radiusPx: x.size * view.focalPx }));
    return largest(candidates, slots, previous).map(x => x.b);
  };
  const grounds = close.filter(hasLand);
  const landed = new Set(detail(grounds.filter(x => !life?.land || x !== at), LANDS - Number(!!life?.land), 'land'));
  const skies = close.filter(x => x.d < 3 * LAND_RADII * x.b.radius && (x.b.make !== 'cloud' || under(x)) && airOf(s, x.b));
  const airy = life?.air ? at!.b : detail(skies, 1, 'air')[0];
  const omittedGrounds = grounds.filter(x => !landed.has(x.b) && !(life?.land && x === at)).length;
  const omittedAir = skies.filter(x => x.b !== airy).length;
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
      star: { ...s.spec.elements && { elements: s.spec.elements }, seed: (s.spec.seed ^ Math.imul(b.id.charCodeAt(0), 0x9e3779b1)) >>> 0, gravity: gravity(b), day: Math.abs(b.day), axes: [...x, -y[0], -y[1], -y[2], ...z], ...(b.staged ? { mask: b.staged.mask, thrown: b.staged.thrown && EJECTION, flare: b.staged.flare, cycle: b.staged.cycle, deep: b.staged.deep, since: s.spec.since ? BigInt(s.spec.since) : 0n } : {}) } };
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
    spheres.push({ id: b.id, moon: b.kind === 'moon', position: pos(b.id), radiusM: b.radius, temperatureK: 0, albedo: Number(bond(table).toFixed(3)), reflects: table, gravity: gravity(b),
      spin: { pole: z, periodS: Math.abs(b.day), axes: [...x, -y[0], -y[1], -y[2], ...z], way: b.day < 0 ? 1 : -1 },
      ...(b.make === 'giant' || b.make === 'neptune' || b.make === 'cloud' ? { inertia: 20000 } : b.make === 'sea' ? { inertia: 8000 } : {}),
      ...(b.ring && b.ring.depth > 0 ? { ring: { ...b.ring, kelvin: Math.max(b.warmth, 20) } } : {}),
      ...(landed.has(b) ? { land: landOf(s, b) } : {}), ...(airy === b ? { air: airOf(s, b)! } : {}), ...(life && at!.b === b ? life : {}), ...(at?.b === b && at.d < 30 * b.radius ? aurora(s, b, suns, sub3(pos, b, suns), [x, y, z]) : {}) });
  }
  // What goes round the world one is at.
  const craft = at && at.d < LAND_RADII * at.b.radius ? roundsLaid(s, at.b, flip) : [];
  // The small find of the world one is at, where it has one.
  const own = at && spheres.find(x => x.id === at.b.id)?.land ? nodOn(s, at.b, life?.planet ?? null) : null, laid = [...craft, ...own ? [laidOn(s, at!.b, own)] : [], ...at ? lonely(s, at.b.id, flip) : []];
  return { frame, time, spheres, omittedBalls: all.length - rest.length, omittedGrounds, omittedAir, detailed: 2, calm: .04, ...laid.length && { laid } };
}
