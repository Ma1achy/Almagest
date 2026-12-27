// source: cloud/buildings
import type { Placed } from '../../flora/places/placed';
import type { Vector3 } from '../../craft/laid/scene';
import { Scene } from '../living-ground/kit.ts';
import { country } from '../living-places/land.ts';
import { stage } from '../buildings/scene.ts';
import { VIEWS } from '../buildings/views.ts';
import { quiet, type Family } from './family';

type Raised = Omit<Placed, 'extra' | 'at'> & { at: [number, number, number]; extra?: (sc: Scene, land: unknown, wood: null, eye: Vector3) => void };
const records = new Map<string, Raised>();
function raised(view: string): Raised {
  let r = records.get(view);
  if (!r) records.set(view, r = quiet(() => (stage as unknown as (o: unknown, grow: (P: Raised) => Raised) => Raised)((VIEWS as Record<string, () => unknown>)[view]!(), P => P)));
  return r;
}
const SEA: Readonly<Record<string, number>> = { warehouse: -1.5, stilt: -0.1, light: 0 }, sea = (view: string): number | undefined => view.startsWith('boat-') ? 0 : SEA[view];
export const buildings: Family = {
  views: Object.keys(VIEWS as object), sea,
  record(view) { const { extra: _, ...r } = raised(view), water = sea(view); return (water === undefined ? r : { ...r, ground: { ...r.ground, water } }) as ReturnType<Family['record']>; },
  things(view) {
    const r = raised(view), scene = new Scene(), land = country(r.ground as never);
    quiet(() => r.extra?.(scene, land, null, r.at));
    return scene;
  },
};
