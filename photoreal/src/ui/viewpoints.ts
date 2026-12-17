import { optics } from '../rosse-core/optical-zoom';
import { mat3ToQuat, type CameraControlMode } from '../rosse-core/camera';
import type { RendererSession } from '../session/renderer-session';

export function viewpoints(session: RendererSession, switchCameraMode: (mode: CameraControlMode) => void) {
  const {camera} = session;
  return {
    flyArm: () => {
      switchCameraMode('fly');
      session.setCamera({fovYDeg:55});
      camera.flyPos = [1.05, -1.55, 0.28];
      const lookAt: [number, number, number] = [-0.1, 0.12, 0.0];
      const fx = lookAt[0] - camera.flyPos[0];
      const fy = lookAt[1] - camera.flyPos[1];
      const fz = lookAt[2] - camera.flyPos[2];
      const fn = Math.hypot(fx, fy, fz);
      const bx = -fx / fn;
      const by = -fy / fn;
      const bz = -fz / fn;
      let rx = by;
      let ry = -bx;
      let rz = 0;
      const rn = Math.max(Math.hypot(rx, ry, rz), 1e-6);
      rx /= rn;
      ry /= rn;
      rz /= rn;
      const dx = by * rz - bz * ry;
      const dy = bz * rx - bx * rz;
      const dz = bx * ry - by * rx;
      camera.flyQuat = mat3ToQuat(new Float32Array([rx, ry, rz, dx, dy, dz, bx, by, bz]));
      camera.flyBankRad = 0;
      camera.mode = 'fly';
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
