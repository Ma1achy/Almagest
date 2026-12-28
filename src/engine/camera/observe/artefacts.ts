import { computeCameraPixelScaleArcsec, type PhysicalCameraConfig } from '../optics';
import { evaluatePupilSample } from '../telescope/pupil';

export function trailSigmaPx(camera: PhysicalCameraConfig, rangeM = 20e6) {
  const pixelRad = (computeCameraPixelScaleArcsec(camera) * Math.PI) / 648000;
  return camera.apertureDiameterM / (4 * rangeM * pixelRad);
}

export function ghostPupil(camera: PhysicalCameraConfig, radius: number) {
  const half = Math.ceil(1.3 * radius);
  const side = 2 * half + 1;
  const flux = new Float32Array(side * side);
  const pitch = camera.apertureDiameterM / (2 * radius);
  let total = 0;
  for (let y = -half; y <= half; y++) {
    for (let x = -half; x <= half; x++) {
      let intensity = 0;
      for (let j = -3; j <= 3; j++) {
        const step = pitch / (1 + j * 0.04);
        const { amp } = evaluatePupilSample(camera, x * step, y * step, step * 1.8);
        intensity += amp * amp * Math.exp(-0.25 * j * j);
      }
      intensity *= Math.exp((-0.55 * (x * x + y * y)) / (radius * radius));
      flux[(y + half) * side + x + half] = intensity;
      total += intensity;
    }
  }
  return flux.map((value) => value / total);
}
