import { cameraFocalPx, cameraFrame, cameraRotationMatrix, type CameraState } from './state';
import { pixelFootprint } from '../../../../core/math/geometry/projection';

export function discOctaves(camera: CameraState, out: Float32Array, cells?: Int32Array) {
  const r = cameraRotationMatrix(camera);
  const {origin,shift} = cameraFrame(camera);
  const z = r[8]!;
  if (Math.abs(z) <= .3) return;
  const offset = origin[2]/z;
  const x = origin[0] - offset*r[6]!;
  const y = origin[1] - offset*r[7]!;
  const pitch = pixelFootprint(shift+offset,cameraFocalPx(camera));
  if (pitch <= 0) return;
  for (let i=0, frequency=256; i<out.length; i+=4, frequency*=2.17) {
    if (pitch*frequency >= .5) break;
    const angle = i*.6+.47;
    const a = Math.cos(angle), b = Math.sin(angle);
    const u=(x*a-y*b)*frequency, v=(x*b+y*a)*frequency;
    if (cells) {
      cells[i/2]=Math.floor(u);
      cells[i/2+1]=Math.floor(v);
    }
    out[i] = u-Math.floor(u);
    out[i+1] = v-Math.floor(v);
    out[i+2] = a*frequency*pitch;
    out[i+3] = b*frequency*pitch;
  }
}
