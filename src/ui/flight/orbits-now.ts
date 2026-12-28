import { moment, seconds } from '../../universe/time/clock';
import { places, turnOf } from '../../universe/systems/orbits/orbit';
import { gravityM3KgS2 as G } from '../../core/physics/orbits/period';
import { type StarSystem } from '../../universe/systems/record';
import { add, type Vector3 } from './travel';

export function orbits(system: StarSystem, clock: bigint) {
  const t = moment(clock), positions = places(system,t);
  return { seconds:seconds(t), bodies:system.bodies.map(b=>{
    const positionM = positions.get(b.id)!;
    const accelerationMps2 = system.bodies.reduce((sum,other)=>{
      if (other === b) return sum;
      const delta = add(positions.get(other.id)!,positionM,-1);
      // source: Newton's law of gravitation. G in universe/systems/record.ts.
      return add(sum,delta,G*other.mass/Math.hypot(...delta)**3);
    },[0,0,0] as Vector3);
    return {id:b.id,positionM,accelerationMps2,axes:turnOf(system,b,t),orbit:b.orbit};
  }) };
}
