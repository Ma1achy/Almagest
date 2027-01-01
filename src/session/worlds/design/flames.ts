import { add, len, scale, sub, type Vector3 } from '../../../core/math/vec';
import type { Frame } from '../../../core/physics/frames/coordinates';
import { perMicron } from '../../../core/physics/light/planck';
import { pointIn } from '../../../engine/render/light/near-lamps';
import { skyBandsUm } from '../../../engine/render/light/sky/bands';
import type { Flame } from '../../../engine/render/volume/clouds/pack';
import { fireFrame, type BodyScene } from '../../../engine/simulate/worlds/scene';
import { glowAt } from '../../../makers/built/made/bright';
import { glowK } from '../../../makers/built/made/plumes/plume';

const powerOf = ({ wSrUm }: Flame) => wSrUm.reduce((sum, x) => sum + x, 0);

// source: OURS, flames nearer to one another than they are long light the smoke round them as one
export function gathered(flames: readonly Flame[]): Flame[] {
  const held: Flame[] = [];
  for (const flame of [...flames].sort((a, b) => powerOf(b) - powerOf(a))) {
    const i = held.findIndex(one => len(sub(one.fromM, flame.fromM)) < len(sub(one.toM, one.fromM))), one = held[i];
    if (!one) { held.push(flame); continue; }
    const share = powerOf(flame) / (powerOf(one) + powerOf(flame)), between = (a: Vector3, b: Vector3) => add(scale(a, 1 - share), b, share);
    const fromM = between(one.fromM, flame.fromM);
    held[i] = { fromM, toM: between(one.toM, flame.toM), wSrUm: one.wSrUm.map((x, k) => x + flame.wSrUm[k]!),
      radiusM: Math.max(...[one, flame].map(each => each.radiusM + len(sub(each.fromM, fromM)))) };
  }
  return held;
}

export function flamesOver(scene: BodyScene, ground: Frame): Flame[] {
  return gathered((scene.fires ?? []).flatMap(fire => {
    const own = fireFrame(scene, fire);
    if (!own) return [];
    return fire.plumes.filter(({ klm, litM }) => klm > 0 && litM > 0).map(plume => {
      const { at, dir, litM, allM, klm } = plume, glow = glowAt(klm / (4 * Math.PI), glowK(plume));
      // source: ESTIMATE, a plume shines evenly along its bright part, whose middle is where the maker found the middle of its light
      return { fromM: pointIn(own, at, ground), toM: pointIn(own, add(at, scale(dir, 2 * litM)), ground), radiusM: allM, wSrUm: skyBandsUm.map(um => glow(um) / perMicron(um)) };
    });
  }));
}
