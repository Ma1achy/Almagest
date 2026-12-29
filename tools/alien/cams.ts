/** The old pictures of each alien place, by the camera's name: for the tool that keeps their views (views.ts) and the test that holds them to their makers (tests/unit/alien-views.ts). */
import { isCousin } from '../../src/alien/cousins';
import { isOther } from '../../src/alien/others';
import { type AlienId, OF_HOLM, alienScene, isWild } from '../../src/alien/places';
import { PLACES } from '../../src/alien/old/wild-worlds/places.ts';
import { type TableView, tableCamera } from '../../src/alien/sky-isles';

export const camsOf = (id: AlienId): readonly string[] => isWild(id) ? Object.keys(PLACES[id]!.cams) : isCousin(id) ? ['eye', 'wide', 'close'] : isOther(id) ? ['stand', 'wide', 'close'] : OF_HOLM[id] ?? [''];
/** The table's things take gigabytes, its camera none. Old views name pictures by where they lay on the machine that made them. */
export const viewSaid = (id: AlienId, cam: string): object => JSON.parse(JSON.stringify(id === 'table' ? tableCamera(cam as TableView) : alienScene({ id, ...cam && { cam } }).view).replaceAll(/"[^"]*\/(plates\/[^"]*)"/g, '"$1"')) as object;
