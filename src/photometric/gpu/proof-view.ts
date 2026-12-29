import { cameraPlace } from '../../core/camera';
import { buildProofMarks, formatDistanceM, paintProofOverlay, type MarkInputs, type ProofReadout } from '../../proof/debug-view';
import { Dots } from '../../ui/screen';
import type { BodyPass } from '../body/pass';
import { keyZoom } from '../observe/key';
import type { CpuStageTimingsMs, GpuPassTimingsMs } from '../renderer';
import { retire } from './retired';

export function gpuTimes(g: GpuPassTimingsMs | null) {
  return { gpuTotal: g?.totalPassesMs ?? null, body: g?.subpasses.extSplatMs ?? null, compose: g?.subpasses.composeSkyMs ?? null };
}

type Picture = MarkInputs & { body: Pick<BodyPass, 'scene' | 'land' | 'partsWaited' | 'tracing'>; loading: string[] };

export function proofPicture(input: Picture, cpu: CpuStageTimingsMs, gpu: GpuPassTimingsMs | null) {
  const { camera, flight, body, loading } = input;
  const marks = buildProofMarks({ ...input, bodyScene: body.scene });
  const land = body.scene ? body.land : undefined, under = land?.under;
  const solid = under && flight?.solid?.find(s => s.frame.id === `${body.scene!.frame.id}/${under.sphere.id}`);
  const distanceToGroundM = solid && !solid.waits ? under!.highM - (solid.height?.(under!.n) ?? 0) : null;
  const patchesByLevel: Record<number, number> = {};
  let patchTotal = 0, deepestLevel = 0;
  land?.patchesByLevel?.forEach((n, level) => {
    if (!n) return;
    patchesByLevel[level] = n;
    patchTotal += n;
    deepestLevel = level;
  });
  if (body.scene && (body.tracing || body.partsWaited)) loading.push('body shaders');
  if (land?.failedPages) loading.push(`${land.failedPages} failed pages`);
  if (land && !land.ready) loading.push(land.pendingPages ? `${land.pendingPages} ground pages` : 'ground');
  const row: ProofReadout = {
    moment: body.scene?.time.toString() ?? null,
    frameId: flight ? cameraPlace(camera, flight).frame.id : '',
    distanceToGroundM, distanceText: formatDistanceM(distanceToGroundM),
    patchTotal, patchesByLevel, deepestLevel, pagesHeld: land?.made.held ?? 0, failedPages: land?.failedPages ?? 0,
    starsDrawn: marks.filter(m => m.kind === 'star' || m.shines).length,
    galaxiesDrawn: marks.filter(m => m.kind === 'galaxy').length,
    rays: body.scene ? camera.width * camera.height : 0, loading,
    msByPart: { cpuTotal: cpu.totalMs, hierarchy: cpu.hierarchyMs, starfield: cpu.starfieldMs, upload: cpu.uniformUploadMs, ...gpuTimes(gpu) },
  };
  return { marks, row, radius: under?.sphere.radiusM };
}

export class ProofView {
  texture?: GPUTexture;
  private dots?: Dots;
  constructor(private readonly device: GPUDevice) {}

  prepare(width: number, height: number) {
    const zoom = keyZoom(height), w = Math.ceil(width / zoom), h = Math.ceil(height / zoom);
    if (this.dots?.w === w && this.dots.h === h) return false;
    this.dots = new Dots(w, h);
    retire(this.device, this.texture);
    this.texture = this.device.createTexture({ label: 'Patches and marks', size: [w, h], format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    return true;
  }

  write(input: Picture, cpu: CpuStageTimingsMs, gpu: GpuPassTimingsMs | null) {
    const { marks, row, radius } = proofPicture(input, cpu, gpu);
    const dots = this.dots!;
    paintProofOverlay(dots, row, marks, keyZoom(input.camera.height), radius);
    this.device.queue.writeTexture({ texture: this.texture! }, dots.data, { bytesPerRow: 4 * dots.w }, [dots.w, dots.h]);
    Object.assign(row.msByPart, gpuTimes(null));
    return row;
  }

  destroy() { this.texture?.destroy(); }
}
