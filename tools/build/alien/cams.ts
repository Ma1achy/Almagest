import { isCousin } from '../../../src/makers/life/alien/site-catalogue/cousins';
import { isOther } from '../../../src/makers/life/alien/species/others';
import { type AlienId, OF_HOLM, alienScene, isWild } from '../../../src/makers/life/alien/site-catalogue';
import { ALIEN_SYSTEMS } from '../../../src/ui/search/alien-systems';
import { PLACES } from '../../../src/makers/life/alien/planetary-habitats/places.ts';
import { type TableView, tableCamera } from '../../../src/makers/life/alien/sky/isles';

const worded = (id: AlienId): string[] => ALIEN_SYSTEMS.filter(a => a.view.id === id && a.view.words).map(a => [a.view.cam ?? '', ...Object.entries(a.view.words!).map(([k, x]) => `${k}=${x}`)].join(' '));
export const camsOf = (id: AlienId): readonly string[] => [...(isWild(id) ? Object.keys(PLACES[id]!.cams) : isCousin(id) ? ['eye', 'wide', 'close'] : isOther(id) ? ['stand', 'wide', 'close'] : OF_HOLM[id] ?? ['']), ...worded(id)];
export const viewSaid = (id: AlienId, said: string): object => { const [cam, ...rest] = said.split(' ') as [string, ...string[]], words = Object.fromEntries(rest.map(w => w.split('=') as [string, string])); return JSON.parse(JSON.stringify(id === 'table' ? tableCamera(cam as TableView) : alienScene({ id, ...cam && { cam }, ...rest.length && { words } }).view).replaceAll(/"[^"]*\/(plates\/[^"]*)"/g, '"$1"')) as object; };
