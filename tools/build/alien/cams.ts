import { broken } from '../../../src/core/result';
import { beltShots } from '../../../src/makers/life/alien/island-ecology/belt';
import { camera, cameraName } from '../../../src/makers/life/alien/habitats/views';
import { cousinCamera } from '../../../src/makers/life/alien/sites/cousin-view';
import { isCousin } from '../../../src/makers/life/alien/sites/cousins';
import { isOther } from '../../../src/makers/life/alien/species/others';
import { type AlienId, OF_HOLM, alienScene, isWild } from '../../../src/makers/life/alien/sites';
import { ALIEN_SYSTEMS } from '../../../src/session/worlds/design/alien-systems';
import { PLACES } from '../../../src/makers/life/alien/habitats/places.ts';
import { type TableView, tableCamera } from '../../../src/makers/life/alien/sky/isles';

const worded = (id: AlienId): string[] => ALIEN_SYSTEMS.filter(a => a.view.id === id && a.view.words).map(a => [a.view.cam ?? '', ...Object.entries(a.view.words!).map(([k, x]) => `${k}=${x}`)].join(' '));
export const camsOf = (id: AlienId): readonly string[] => [...(isWild(id) ? Object.keys(PLACES[id]!.cams) : isCousin(id) ? ['eye', 'wide', 'close'] : isOther(id) ? ['stand', 'wide', 'close'] : OF_HOLM[id] ?? ['']), ...worded(id)];
function makerView(id: AlienId, cam: string, words: Record<string, string>) {
  if (id === 'belt') {
    const shot = beltShots[cam];
    return shot ? shot(words).view : broken(`Unknown belt camera ${cam}`);
  }
  if (id === 'table') return tableCamera(cam as TableView);
  if (isCousin(id)) return cousinCamera(id, cam || undefined);
  if (isWild(id)) {
    const name = cameraName(id, cam), result = camera(name, words);
    return result.ok ? result.value : broken(`Invalid recorded camera ${name} (${result.error.kind})`);
  }
  return alienScene({ id, ...cam && { cam }, ...Object.keys(words).length && { words } }).view;
}

export function viewSaid(id: AlienId, said: string): object {
  const [cam, ...rest] = said.split(' ') as [string, ...string[]];
  const words = Object.fromEntries(rest.map(w => w.split('=') as [string, string]));
  const view = makerView(id, cam, words);
  return JSON.parse(JSON.stringify(view).replaceAll(/"[^"]*\/(plates\/[^"]*)"/g, '"$1"')) as object;
}
