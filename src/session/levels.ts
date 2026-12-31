import { widened } from '../engine/render/camera/flight/state';
import type { BareRequest, ChangeMark } from '../engine/render/frame/choice';
import type { SystemView } from '../engine/render/level/system';
import type { BodyScene } from '../engine/simulate/worlds/scene';
import { changeLevel } from './saving/change-level';
import type { OpenUniverse } from './world';
import type { StarSelection } from '../engine/render/star-life/level';
import { designBranches } from './worlds/design/branches';
import { starBranches } from './worlds/branches';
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
  scenes?: Map<string, SystemView>;
  supplied?: ReadonlyMap<string, BodyScene>;
  ground?: FlatBodies;
  worlds?: OpenWorlds;
  patches?: PatchView;
  changeMarks?: readonly ChangeMark[];
}
export function worldLevels(request: BareRequest, { around, selection, webSelection, bodies, scenes = new Map(), supplied, ground, worlds, patches, changeMarks }: Sources,
  shot?: BareShot & { byKind: ByKind }): World {
  const camera = widened(request.camera, request.room ?? 0);
  const plugged = worlds?.levels({ request, camera, bodies, systems: scenes, shot });
  const known = bodies || supplied?.size || around.charts?.byFrame.size;
  const surroundings = around.levels(request, camera, webSelection);
  const { without } = request.debug, designsAlone = !!without?.includes('galaxies');
  const levels: Record<string, WorldLevel<Cell>> = {
    ...surroundings,
    galaxies: designBranches(surroundings.galaxies, supplied ?? new Map(bodies ? [[bodies.frame.id, bodies]] : []), designsAlone),
    ...starBranches(request, selection, supplied ?? new Map(bodies ? [[bodies.frame.id, bodies]] : []), scenes, around.charts, around.nearby, around.designs, !!shot, !!ground),
    ...ground && { ground: ground.level(patches, request.depthBar, worlds?.groundTake && { universe: worlds.universe, take: worlds.groundTake, moment: request.time }, without?.includes('waters')) },
    ...plugged?.levels,
    ...changeMarks?.length && { changes: changeLevel(changeMarks) },
  };
  worlds?.hang(levels);
  return {
    roots: [...new Set([...around.roots, 'galaxies']), ...known ? ['stars'] : [], ...plugged?.roots ?? [], ...changeMarks?.length ? ['changes'] : []],
    spaces: [...around.spaces, ...plugged?.spaces ?? [], { frame: request.frames.scene, cell: [0, 0, 0] }],
    levels,
    // source: design/branches.ts, a designed place hangs on the level of the galaxies, which without them holds the designs alone
    without: without?.filter(level => level !== 'galaxies'),
  };
}
