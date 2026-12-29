/** cloud/buildings: houses, a castle, a church, an abbey through the years, boats, each on land levelled for it. */
import type { Placed } from '../../flora/old/placed';
import type { V3 } from '../../craft/laid/scene';
import { Scene } from '../old/living-ground/kit.ts';
import { country } from '../old/living-places/land.ts';
import { stage } from '../old/buildings/scene.ts';
import { VIEWS } from '../old/buildings/views.ts';
import { quiet, type Family } from './family';

type Raised = Omit<Placed, 'extra' | 'at'> & { at: [number, number, number]; extra?: (sc: Scene, land: unknown, wood: null, eye: V3) => void };
const records = new Map<string, Raised>();
/** What the old stage hands to whoever makes the land: it stops there. */
function raised(view: string): Raised {
  let r = records.get(view);
  if (!r) records.set(view, r = quiet(() => (stage as unknown as (o: unknown, grow: (P: Raised) => Raised) => Raised)((VIEWS as Record<string, () => unknown>)[view]!(), P => P)));
  return r;
}
const SEA: Readonly<Record<string, number>> = { warehouse: -1.5, stilt: -0.1, light: 0 }, sea = (view: string): number | undefined => view.startsWith('boat-') ? 0 : SEA[view];
export const buildings: Family = {
  views: Object.keys(VIEWS as object), sea,
  // The hills far behind were solved by planet-climate and are not there, as in the other living places.
  record(view) { const { extra: _, ...r } = raised(view), water = sea(view); return (water === undefined ? r : { ...r, ground: { ...r.ground, water } }) as ReturnType<Family['record']>; },
  things(view) {
    const r = raised(view), scene = new Scene(), land = country(r.ground as never);
    quiet(() => r.extra?.(scene, land, null, r.at));
    return scene;
  },
};
