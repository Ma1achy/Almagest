import { giantScene, GIANT_VIEWS } from '../../../kinds/land/planet/giants/views';

const views = new Map(GIANT_VIEWS.map(view => [view.id, view]));
export const giantDesignNames = [...views.keys()];

export function designedGiant(name: string) {
  const view = views.get(name);
  return view && { name: view.name, scene: giantScene(view) };
}
