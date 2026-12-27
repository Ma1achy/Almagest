/** The old pictures of each alien place, by the camera's name: for the tool that keeps their views (views.ts) and the test that holds them to their makers (tests/unit/makers/alien/places/check.ts). */
import { isCousin } from '../../src/makers/alien/places/cousins';
import { isOther } from '../../src/makers/alien/life/others';
import { type AlienId, OF_HOLM, alienScene, isWild } from '../../src/makers/alien/places';
import { ALIEN_SYSTEMS } from '../../src/makers/alien/systems';
import { PLACES } from '../../src/makers/alien/wild-worlds/places.ts';
import { type TableView, tableCamera } from '../../src/makers/alien/sky/isles';

/** Those that the old words change stand after the others, `camera word=value`. */
const worded = (id: AlienId): string[] => ALIEN_SYSTEMS.filter(a => a.view.id === id && a.view.words).map(a => [a.view.cam ?? '', ...Object.entries(a.view.words!).map(([k, x]) => `${k}=${x}`)].join(' '));
export const camsOf = (id: AlienId): readonly string[] => [...(isWild(id) ? Object.keys(PLACES[id]!.cams) : isCousin(id) ? ['eye', 'wide', 'close'] : isOther(id) ? ['stand', 'wide', 'close'] : OF_HOLM[id] ?? ['']), ...worded(id)];
/** The table's things take gigabytes, its camera none. Old views name pictures by where they lay on the machine that made them. */
export const viewSaid = (id: AlienId, said: string): object => { const [cam, ...rest] = said.split(' ') as [string, ...string[]], words = Object.fromEntries(rest.map(w => w.split('=') as [string, string])); return JSON.parse(JSON.stringify(id === 'table' ? tableCamera(cam as TableView) : alienScene({ id, ...cam && { cam }, ...rest.length && { words } }).view).replaceAll(/"[^"]*\/(plates\/[^"]*)"/g, '"$1"')) as object; };
