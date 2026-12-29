import { widened } from '../../core/camera';
import type { BareRequest } from '../../engine/bare-choice';
import type { BodyScene } from '../../engine/body/scene';
import type { FlatSpace } from '../../engine/flat-scene';
import type { FlatStars } from '../../engine/flat-stars';
import { galaxy } from '../../engine/level-galaxy';
import { stars, type StarSelection } from '../../engine/level-stars';
import { systems } from '../../engine/level-system';
import type { Cell, World, WorldLevel } from '../../engine/world-level';
import type { FlatBodies } from './bodies';
import type { CatalogueMarks } from './catalogue';
import type { PatchView } from './ground';
import type { ByKind, FlatThings } from './things';

/** What a film shows of a frame beside what the bare picture does. */
export interface BareShot {
  web?: FlatSpace;
  view: string;
  things: boolean;
  depthBar?: number;
}

/** The other galaxies. A mark each, whose rows change where the catalogue does and nowhere else: from here none has anything finer. */
function web(marks: CatalogueMarks): WorldLevel<Cell> {
  return {
    here: () => marks.count ? [{ address: 'web' }] : [],
    size: () => ({ distanceM: 0, radiusM: 0, errorM: 0 }),
    children: () => [],
    flat(_, eye, out) { marks.draw(out, out.space(eye.frames.scene)); },
  };
}

interface Sources {
  model: () => FlatStars;
  selection: StarSelection;
  catalogue: CatalogueMarks;
  bodies: BodyScene | null;
  ground?: FlatBodies;
  things?: FlatThings;
  patches?: PatchView;
}
/** Everything that can be drawn round the eye, from the web of galaxies down to what stands on the ground. */
export function worldLevels(request: BareRequest, { model, selection, catalogue, bodies, ground, things, patches }: Sources,
  shot?: BareShot & { patches: PatchView; byKind: ByKind }): World {
  // Ground beside the picture is there already, only coarser (kinds/planet/land/ask.ts); the rest is chosen a little beyond its edges.
  const camera = widened(request.camera, request.room ?? 0);
  return {
    roots: ['galaxy', 'web', 'systems', ...things && (!shot || shot.things) ? ['things'] : []],
    spaces: [...shot?.web ? [shot.web] : [], { frame: request.frames.scene, cell: [0, 0, 0] }],
    levels: {
      galaxy: galaxy(request.empty),
      stars: stars({ ...request, camera }, model, selection, !!shot),
      web: web(catalogue),
      systems: systems(bodies, shot && (sun => sun ? 9 : 6)),
      ...ground && { ground: ground.level(shot?.patches ?? patches, shot?.depthBar ?? request.depthBar) },
      ...things && { things: things.level(bodies, camera, () => !shot || !ground?.late, shot?.byKind) },
    },
  };
}
