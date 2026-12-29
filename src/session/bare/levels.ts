import { widened, type CameraState } from '../../core/camera';
import type { BareRequest, ChangeMark } from '../../engine/bare-choice';
import type { BodyScene } from '../../engine/body/scene';
import { changeLevel } from './change-level';
import type { FlatSpace } from '../../engine/flat-scene';
import { stars, type StarSelection } from '../../engine/level-stars';
import { systems } from '../../engine/level-system';
import type { WebSelection } from '../../engine/level-web';
import type { Cell, World, WorldLevel } from '../../engine/world-level';
import type { FlatBodies } from './bodies';
import type { PatchView } from './ground';
import type { ByKind } from '../../engine/open-world';
import type { OpenWorlds } from '../plug/worlds';

export interface BareShot {
  view: string;
  things: boolean;
}

export interface Around {
  begin(data: BareRequest): void;
  news(data: BareRequest): boolean;
  readonly spaces: readonly FlatSpace[];
  readonly roots: readonly string[];
  levels(data: BareRequest, camera: CameraState, web: WebSelection): Record<string, WorldLevel<Cell>>;
  readonly late: readonly string[];
  readonly coming?: number;
  readonly faults: readonly string[];
  readonly held?: unknown;
}

interface Sources {
  around?: Around;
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
  const levels: Record<string, WorldLevel<Cell>> = {
    ...around?.levels(request, camera, webSelection),
    stars: stars(request, selection, !!shot),
    systems: systems(bodies, shot && (sun => sun ? 9 : 6)),
    ...ground && { ground: ground.level(patches, request.depthBar) },
    ...plugged?.levels,
    ...changeMarks?.length && { changes: changeLevel(changeMarks) },
  };
  worlds?.hang(levels);
  return {
    roots: [...around?.roots ?? [], 'systems', ...plugged?.roots ?? [], ...changeMarks?.length ? ['changes'] : []],
    spaces: [...around?.spaces ?? [], ...plugged?.spaces ?? [], { frame: request.frames.scene, cell: [0, 0, 0] }],
    levels,
  };
}
