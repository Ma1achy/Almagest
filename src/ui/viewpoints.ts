import { optics } from '../engine/camera/optical-zoom';
import { type CameraControlMode } from '../core/camera';
import { armPose } from './arm-pose';
import type { PageSession as RendererSession } from '../session/page-session';

export function viewpoints(session: RendererSession, switchCameraMode: (mode: CameraControlMode) => void) {
  const {camera} = session;
  return {
    flyArm: () => {
      switchCameraMode('fly');
      session.setCamera(armPose());
    },
    zoomArm: () => {
      switchCameraMode('orbit');
      camera.panGal = [0.95, 0.42, 0.0];
      const lens=optics(camera,session.obs);
      if (lens.adjustable) {
        session.setCamera({focalLength_mm:lens.relay*lens.focal*48/camera.zoom});
        return;
      }
      if (camera.orbitDistance) camera.orbitDistance *= camera.zoom/48;
      camera.zoom = 48;
    },
    // A scenario with an in-situ observer (the Milky Way) returns to it.
    observer: () => {
      const pose = session.activeScenario.camera.pose;
      if (pose) session.setCamera(structuredClone(pose));
    },
    resetCam: () => {
      switchCameraMode('orbit');
      camera.mode = 'orbit';
      camera.inclDeg = session.activeScenario.camera.inclDeg;
      camera.azDeg = session.activeScenario.camera.azDeg;
      camera.paDeg = session.activeScenario.camera.paDeg;
      session.setCamera({zoom:session.activeScenario.camera.zoom,digitalZoom:1});
      camera.panGal = [0, 0, 0];
    },
  };
}
