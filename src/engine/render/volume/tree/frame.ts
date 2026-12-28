import { cameraFrame, cameraRotationMatrix, type CameraState } from '../../../../core/camera/state';
import { walkOctree, type CellView } from '../../../../universe/web/octree';
import type { Vector3 } from './residency';
import { VT_PREDICT_S, type VtScene } from '../scene/index';

type Scene = Pick<VtScene, 'tree' | 'res' | 'content' | 'places'>;

function request(scene: Scene, eye: Vector3, velocity: Vector3, pix: number, view?: CellView) {
  const eyes: Vector3[] = [eye];
  for (const t of VT_PREDICT_S) eyes.push([eye[0] + velocity[0]*t, eye[1] + velocity[1]*t, eye[2] + velocity[2]*t]);
  const world = view ? scene.places.findIndex(p => p.scale === 1 && p.centre.every(x => x === 0) &&
    p.rotation.every((x, k) => x === (k % 4 === 0 ? 1 : 0))) : -1;
  const requests = scene.content.map((content, i) => {
    const m = scene.tree.systems[i]!;
    const local = eyes.map(p => {
      const axis = (a: number) => m[a]! * p[0] + m[a+4]! * p[1] + m[a+8]! * p[2] + m[a+12]!;
      return { eye: [axis(0), axis(1), axis(2)] as Vector3, pix };
    });
    return scene.res.branch(i, content, local);
  });
  walkOctree(view, requests, world);
  return { scene, eye: [...eye] as Vector3, velocity: [...velocity] as Vector3, pix, requests };
}

const same = (a: Vector3, b: Vector3) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

export class TreeFrame {
  private pending?: ReturnType<typeof request>;

  gather(scene: Scene | null, view: CellView, velocity: Vector3) {
    const pix = 2 / Math.max(Math.fround(view.focalPx), 1e-6);
    this.pending = undefined;
    if (!scene || ![...view.eye, ...velocity, pix].every(x => Number.isFinite(Math.fround(x)))) {
      walkOctree(view);
      return;
    }
    this.pending = request(scene, view.eye, velocity, pix, view);
  }

  fills(scene: Scene, eye: Vector3, velocity: Vector3, pix: number, frame: number) {
    const prior = this.pending;
    this.pending = undefined;
    const cut = prior && prior.scene === scene && prior.pix === pix && same(prior.eye, eye) && same(prior.velocity, velocity)
      ? prior : request(scene, eye, velocity, pix);
    return scene.res.fill(cut.requests, frame);
  }
}

export class TreeMotion {
  eye: Vector3 = [0, 0, 0];
  origin: Vector3 = [0, 0, 0];
  velocity: Vector3 = [0, 0, 0];
  ahead: Vector3 = [0, 0, -1];
  private seen = false;

  speed(eye: Vector3, seconds: number): Vector3 {
    const dt = Math.max(seconds, 1 / 240);
    const before = this.eye;
    return this.seen ? [(eye[0]-before[0])/dt, (eye[1]-before[1])/dt, (eye[2]-before[2])/dt] : [0,0,0];
  }

  observe(camera: CameraState, seconds: number) {
    const { eye, origin } = cameraFrame(camera), r = cameraRotationMatrix(camera);
    this.velocity = this.speed(eye, seconds);
    this.eye = [...eye];
    this.origin = [...origin];
    this.ahead = [-r[6]!, -r[7]!, -r[8]!];
    this.seen = true;
    return this;
  }
}
