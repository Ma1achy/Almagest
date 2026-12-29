import { cross, len, sub } from '../../core/math/vec';
import { holeSphere, type Sphere } from '../../engine/simulate/worlds/scene';
import { EJECTION } from '../../kinds/cosmos/star/corona/white';
import { gassyOf } from '../../universe/systems/air/gassy';
import { orbitAxes, turnOf } from '../../universe/systems/orbits/orbit';
import { faceSeed, gravity, ownSeed, periodOf, SUN_KG, type Body, type StarSystem, type Vector3 } from '../../universe/systems/record';
import { feedsOf } from '../../universe/systems/stars/feeding/record';
import { discOf } from '../../universe/systems/stars/feeding/hole-disc';
import { novaShell, shellPower } from '../../universe/systems/stars/nova';
import { beat } from '../../universe/systems/stars/pulse';
import { phase, rate, seconds } from '../../universe/time/clock';
import { discPart } from './disc';
import type { SceneOrbits } from './placement';

export function sunParts(s: StarSystem, suns: readonly Body[], orbit: SceneOrbits): Sphere[] {
  const { positionM: pos, moment: time, flip, where, basisInScene } = orbit;
  const spheres: Sphere[] = suns.filter(b => b.fed || b.gone?.kind !== 'black hole' || suns.some(x => x.feeds?.to === b.id)).map(b => {
    const [x, y, z] = basisInScene(turnOf(s, b, time));
    if (b.fed) return holeSphere(b.id, pos(b.id), discOf(b.fed.disc ?? 'thin', b.mass / SUN_KG, b.fed.eddington, s.spec.seed % 65536), [...x, ...y, ...z]);
    const disc = discPart(s, b, orbit);
    if (disc.birth) return { id: b.id, position: pos(b.id), radiusM: b.radius, temperatureK: b.temperature, ...disc };
    if (b.compact) {
      const still = basisInScene(turnOf(s, { ...b, day: Infinity, turn: 0 }, time)).flat();
      return { id: b.id, position: pos(b.id), radiusM: b.radius, temperatureK: b.temperature, compact: { star: b.compact, seed: ownSeed(s, b), day: Math.abs(b.day), mass: b.mass, axes: [...x, ...y, ...z], still, since: s.spec.since ? BigInt(s.spec.since) : 0n }, ...(b.shell ? { shell: { ...b.shell, power: shellPower(b.shell.years), axes: still } } : {}) };
    }
    if (b.make === 'hole') return { id: b.id, position: pos(b.id), radiusM: b.radius, temperatureK: b.temperature };
    if (b.gone) return { id: b.id, position: pos(b.id), radiusM: b.radius, temperatureK: b.temperature };
    const own = ownSeed(s, b), gas = b.gas ?? gassyOf(b, own);
    if (gas) return { id: b.id, position: pos(b.id), radiusM: b.radius, temperatureK: b.temperature, gassy: { gas, seed: b.pattern?.seed ?? own, axes: [...x, ...y, ...z], mass: b.mass, day: Math.abs(b.day), t: b.pattern?.t ?? 0, since: s.spec.since ? BigInt(s.spec.since) : 0n } };
    const now = beat(b, own, time);
    return { id: b.id, position: pos(b.id), radiusM: b.radius * now.wide, temperatureK: b.temperature * now.heat,
      star: { ...s.spec.elements && { elements: s.spec.elements }, seed: faceSeed(s, b), gravity: gravity(b), day: Math.abs(b.day), axes: [...x, ...y, ...z], ...(b.staged ? { mask: b.staged.mask, thrown: b.staged.thrown && EJECTION, flare: b.staged.flare, cycle: b.staged.cycle, deep: b.staged.deep, since: s.spec.since ? BigInt(s.spec.since) : 0n } : {}) } };
  });
  for (const b of suns) {
    const to = b.feeds && suns.find(x => x.id === b.feeds!.to), at = to && spheres.find(x => x.id === to.id), pair = to && s.pairs.find(p => p.members.includes(b.id) && p.members.includes(to.id)); if (!to || !at || !pair) continue;
    const g = where.get(b.id)!, e = where.get(to.id)!, d = sub(g, e), distanceM = len(d), x = d.map(v => v / distanceM) as Vector3, z = orbitAxes(s, pair.about, pair.orbit)[2], y = cross(z, x), seed = ownSeed(s, to), period = periodOf(s, pair.id);
    at.eats = { giver: b.id, seed, period, turn: to.compact ? phase(time, rate(to.day)) + to.turn : 0, crust: to.compact ? [to.compact.pole, to.compact.belt] : [0, 0], feeds: feedsOf(to, b, period, seed, seconds(time), time, s.spec.since ? BigInt(s.spec.since) : 0n), axes: [...flip(x), ...flip(y), ...flip(z)] };
    const shell = to.compact?.kind === 'white dwarf' && novaShell(b.feeds!.rate, seed, at.eats.axes, time); if (shell) at.shell = shell;
  }
  return spheres;
}
