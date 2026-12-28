// source: cloud/buildings
import type { Placed } from '../living-places/build.ts';
import { Scene } from '../living-ground/kit.ts';
import { country } from '../../../life/flora/sites/causes/land';
import { stage } from '../buildings/scene.ts';
import { VIEWS } from '../buildings/views.ts';
import { quiet, type Family } from './family';

type Raised = Placed & { at: [number, number, number] };
const records = new Map<string, Raised>();
function raised(view: string): Raised {
  let r = records.get(view);
  if (!r) records.set(view, r = quiet(() => stage(VIEWS[view]!(), P => P)));
  return r;
}
const SEA: Readonly<Record<string, number>> = { warehouse: -1.5, stilt: -0.1, light: 0 };
const sea = (view: string): number | undefined => view.startsWith('boat-') ? 0 : SEA[view];
export const buildings: Family = {
  views: Object.keys(VIEWS), sea,
  record(view) {
    const { extra: _, ...r } = raised(view), water = sea(view);
    return (water === undefined ? r : { ...r, ground: { ...r.ground, water } }) as ReturnType<Family['record']>;
  },
  things(view) {
    const r = raised(view), scene = new Scene(), land = country(r.ground);
    quiet(() => r.extra?.(scene, land, null, r.at));
    return scene;
  },
};
