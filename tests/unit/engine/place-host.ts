import { UniverseChanges } from '../../../src/names/changes';
import { defaultCamera, type CameraState } from '../../../src/core/camera';
import { UniverseClock } from '../../../src/universe/clock';
import { StarSystemHost } from '../../../src/session/star-system';
import { ensureParamDefaults, makeDefaultObs } from '../../../src/session/defaults';
import { systemFrames, type BodyScene } from '../../../src/engine/body/scene';
import { flightFrames } from '../../../src/universe/scene-frames';
import { galaxyScale } from '../../../src/makers/galaxy/scene/units';
import type { ProceduralGalaxyParams } from '../../../src/makers/galaxy/types';
import type { PlaceSession } from '../../../src/app/bench/load-place';

export function makeSessionHost(): PlaceSession & { bodies: BodyScene | null; changes: UniverseChanges } {
  const params = ensureParamDefaults({} as ProceduralGalaxyParams);
  const camera: CameraState = defaultCamera(1280, 720);
  const obs = makeDefaultObs();
  const clock = new UniverseClock();
  let systemOf: BodyScene | null = null;
  let sysFrames: ReturnType<typeof systemFrames> | undefined;

  const host: PlaceSession & {
    bodies: BodyScene | null;
    changes: UniverseChanges;
    renderer: { bodies: BodyScene | null; prepareBodies(): void; getStructureAnchors(): never[]; structure: null };
    showSystem(scene: BodyScene, shown: boolean): void;
  } = {
    params,
    camera,
    obs,
    qualityTier: 'desktop_96k',
    clock,
    bodies: null,
    changes: new UniverseChanges({ seed: obs.universeSeed }),
    starSystem: null as unknown as StarSystemHost,
    renderer: {
      bodies: null,
      prepareBodies() {},
      getStructureAnchors: () => [],
      structure: null,
    },
    showSystem(scene: BodyScene, shown: boolean) {
      host.bodies = shown ? scene : null;
      host.renderer.bodies = host.bodies;
      systemOf = scene;
      sysFrames = systemFrames(scene);
    },
    setBodies(scene: BodyScene | null) {
      host.bodies = scene;
      host.renderer.bodies = scene;
      systemOf = scene;
      sysFrames = scene ? systemFrames(scene) : undefined;
    },
    setObs(patch) { Object.assign(host.obs, patch); },
    setCamera(patch) { Object.assign(host.camera, patch); },
    markModelDirty() {},
    markDirty() {},
    flightFrames() {
      if (systemOf) sysFrames = systemFrames(systemOf);
      return flightFrames(galaxyScale(host.params), sysFrames);
    },
  };
  host.starSystem = new StarSystemHost(host as never);
  return host;
}
