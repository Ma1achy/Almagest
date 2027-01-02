import type { LightScene, SurfaceHitGrid } from '../../../../engine/render/picture/contract';

export function ensureSurfaceHitGrid(scene: LightScene): SurfaceHitGrid {
  const { width, height } = scene.view;
  if (scene.surfaceHits && scene.surfaceHits.width === width && scene.surfaceHits.height === height) {
    return scene.surfaceHits;
  }
  const grid: SurfaceHitGrid = {
    width,
    height,
    data: new Float32Array(16 * width * height),
  };
  scene.surfaceHits = grid;
  return grid;
}

export function writeRadianceGrid(
  scene: LightScene,
  emitterAddress: string,
  depthM: number,
  radiance: Float32Array,
  options: {
    readonly scaleWm2Sr?: number;
    readonly transmission?: Float32Array;
    readonly defaultTransmission?: number;
  } = {},
): void {
  const { width, height } = scene.view;
  const grid = ensureSurfaceHitGrid(scene);
  const words = new Uint32Array(grid.data.buffer, grid.data.byteOffset, grid.data.length);
  const emitterId = scene.emitterId(emitterAddress);
  const scaleWm2Sr = options.scaleWm2Sr ?? 1;
  const transmission = options.transmission;
  const fallbackTr = options.defaultTransmission ?? 0;

  for (let i = 0; i < width * height; i++) {
    const base = 16 * i;
    const existing = grid.data[base]!;
    if (existing > 0 && existing < depthM) continue;
    const r = radiance[3 * i]! * scaleWm2Sr;
    const g = radiance[3 * i + 1]! * scaleWm2Sr;
    const b = radiance[3 * i + 2]! * scaleWm2Sr;
    const tr = transmission ? transmission[i]! : fallbackTr;
    if (r <= 0 && g <= 0 && b <= 0 && tr >= 0.999) continue;
    grid.data[base] = depthM;
    grid.data[base + 1] = 0;
    grid.data[base + 2] = 0;
    words[base + 3] = emitterId;
    grid.data[base + 4] = r;
    grid.data[base + 5] = g;
    grid.data[base + 6] = b;
    words[base + 7] = 0;
    grid.data[base + 8] = 0;
    grid.data[base + 9] = 0;
    grid.data[base + 10] = 0;
    grid.data[base + 11] = 0;
    grid.data[base + 12] = tr;
    grid.data[base + 13] = tr;
    grid.data[base + 14] = tr;
    grid.data[base + 15] = 0;
  }
}
