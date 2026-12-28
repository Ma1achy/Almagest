import { widened } from '../engine/render/camera/flight/state';
import type { BareRequest, ChangeMark } from '../engine/render/frame/choice';
import type { BodyScene } from '../engine/simulate/worlds/scene';
import { changeLevel } from './saving/change-level';
import type { OpenUniverse } from './world';
import { stars, type StarSelection } from '../engine/render/star-life/level';
import { systems } from '../engine/render/level/system';
import type { WebSelection } from '../engine/render/level/web';
import type { Cell, World, WorldLevel } from '../engine/render/level/world';
import type { FlatBodies } from './bodies';
import type { PatchView } from './things/ground';
import type { ByKind } from '../engine/render/level/open-world';
import type { OpenWorlds } from './plug/worlds';

export interface BareShot {
  view: string;
  things: boolean;
}

interface Sources {
  around: OpenUniverse;
  selection: StarSelection;
  webSelection: WebSelection;
  bodies: BodyScene | null;
  ground?: FlatBodies;
  worlds?: OpenWorlds;
  patches?: PatchView;
  changeMarks?: readonly ChangeMark[];
}
export function worldLevels(request: BareRequest, { around, selection, webSelection, bodies, ground, worlds, patches, changeMarks }: Sources,
  shot?: BareShot & { byKind: ByKind }): World {
  const camera = widened(request.camera, request.room ?? 0);
  const plugged = worlds?.levels({ request, camera, bodies, shot });
  const charts = around.charts?.byFrame.size ? around.charts : undefined;
  const levels: Record<string, WorldLevel<Cell>> = {
    ...around.levels(request, camera, webSelection),
    stars: stars(request, selection, !!shot),
    systems: systems(bodies, shot && (sun => sun ? 9 : 6), charts?.byFrame),
    ...charts && { orbits: charts },
    ...ground && { ground: ground.level(patches, request.depthBar) },
    ...plugged?.levels,
    ...changeMarks?.length && { changes: changeLevel(changeMarks) },
  };
  worlds?.hang(levels);
  return {
    roots: [...around.roots, 'systems', ...charts ? ['orbits'] : [], ...plugged?.roots ?? [], ...changeMarks?.length ? ['changes'] : []],
    spaces: [...around.spaces, ...plugged?.spaces ?? [], { frame: request.frames.scene, cell: [0, 0, 0] }],
    levels,
  };
}
