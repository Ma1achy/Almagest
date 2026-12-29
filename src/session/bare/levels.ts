import { widened } from '../../core/camera';
import type { BareRequest } from '../../engine/bare-choice';
import type { BodyScene } from '../../engine/body/scene';
import type { FlatSpace } from '../../engine/flat-scene';
import type { FlatStars } from '../../engine/flat-stars';
import { sessionGalaxy } from '../../engine/level-galaxy';
import { galaxies, opensM, type Galaxies } from '../../engine/level-galaxies';
import { stars, type StarSelection } from '../../engine/level-stars';
import { systems } from '../../engine/level-system';
import { webLevel, type WebSelection } from '../../engine/level-web';
import type { WebTree } from '../../engine/web-tree';
import type { World } from '../../engine/world-level';
import type { FlatBodies } from './bodies';
import type { CatalogueMarks } from './catalogue';
import type { PatchView } from './ground';
import type { ByKind, FlatThings } from './things';

/** What a film shows of a frame beside what the bare picture does. */
export interface BareShot {
  view: string;
  /** Whether they are drawn. They are placed round the eye in any case, so that they stand once they are shown. */ things: boolean;
}

/** The universe round the eye. `sent`: cells whose marks the page has. `deliveries`: so many of its tiles have come. */
export interface Universe { tree: WebTree; space: FlatSpace; galaxies: Galaxies; sent?: Set<number>; deliveries?: number }

interface Sources {
  /** None: the old session's galaxy and its neighbours (level-galaxy.ts). */ universe?: Universe;
  model: () => FlatStars;
  selection: StarSelection;
  webSelection: WebSelection;
  catalogue: CatalogueMarks;
  bodies: BodyScene | null;
  ground?: FlatBodies;
  things?: FlatThings;
  /** Takes the ground's patches in place of their own colour. */ patches?: PatchView;
}
/** Everything that can be drawn round the eye, from the web of galaxies down to what stands on the ground. */
export function worldLevels(request: BareRequest, { universe, model, selection, webSelection, catalogue, bodies, ground, things, patches }: Sources,
  shot?: BareShot & { patches: PatchView; byKind: ByKind }): World {
  // Ground beside the picture is there already, only coarser (kinds/planet/land/ask.ts); the rest is chosen a little beyond its edges.
  const camera = widened(request.camera, request.room ?? 0);
  const web = universe
    ? webLevel({ tree: universe.tree, space: universe.space, camera, selection: webSelection, sent: universe.sent, maxDelivery: universe.deliveries, opensM })
    : catalogue.level(camera, request.frames.scene, webSelection);
  return {
    roots: [...universe ? [] : ['galaxy'], 'web', 'systems', ...things ? ['things'] : []],
    spaces: [...universe ? [universe.space] : request.web ? [request.web] : [], { frame: request.frames.scene, cell: [0, 0, 0] }],
    levels: {
      ...universe ? { galaxies: galaxies(universe.galaxies, universe.tree, universe.space, camera) } : { galaxy: sessionGalaxy(request.empty, camera, model) },
      stars: stars(request, selection, !!shot),
      web,
      systems: systems(bodies, shot && (sun => sun ? 9 : 6)),
      ...ground && { ground: ground.level(shot?.patches ?? patches) },
      ...things && { things: things.level(bodies, camera, request.ahead, !shot || shot.things, shot?.byKind) },
    },
  };
}
