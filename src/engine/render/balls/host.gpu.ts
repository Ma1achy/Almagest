import { attempt, failed, succeeded, type Result } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import { cameraFocalPx } from '../camera/flight/state';
import type { FlatFrame, Host } from '../frame/hosts';
import { laterHost } from '../frame/later';
import { SURFACE_HITS } from '../frame/order';
import { computePipeline, type Compiled } from '../gpu/pipelines.gpu';
import rayStart from '../picture/grain/ray-start.wgsl?raw';
import { rayStartWords } from '../picture/grain/ray-start';
import type { LightScene } from '../picture/contract';
import type { SurfaceHitEncodeStep } from '../picture/screen.gpu';
import { hitCode, type HitKind } from '../picture/within-pixel/hit-code';
import { WORKGROUP_2D } from '../picture/work-bounds';
import type { BodySpace } from '../volume/scene/bodies';
import code from './pass.wgsl?raw';
import { BALLS_BYTES, ballsIn, ballWords, standAsBalls } from './rows';

const codeOf = (kind: HitKind) => rayStart + hitCode(code, kind);
export const ballsCode = codeOf('whole'), ballsLookCode = codeOf('look');
const LABEL = 'Balls without ground';

const ballsOf = (frame: FlatFrame) => frame.points ? ballsIn(frame, frame.points.view) : [];

class BallHost implements Host<FlatFrame> {
  readonly name = 'ball';
  readonly needs: Host<FlatFrame>['needs'] = [SURFACE_HITS];
  readonly chipMs = null;
  private readonly uniform: GPUBuffer;
  private readonly ranks: GPUBuffer;
  private stands = '';
  private rounds = 0;
  private numbers = new Map<string, number>();

  constructor(private readonly device: GPUDevice, private readonly pipelines: Readonly<Record<HitKind, Compiled<GPUComputePipeline>>>) {
    const ranks = rayStartWords(), usage = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;
    this.ranks = device.createBuffer({ label: LABEL + ' ranks', size: ranks.byteLength, usage });
    device.queue.writeBuffer(this.ranks, 0, ranks);
    this.uniform = device.createBuffer({ label: LABEL, size: BALLS_BYTES, usage });
  }

  get bytes() { return this.ranks.size + this.uniform.size; }
  get surfaceRevision() { return this.stands; }

  // source: OURS, the same number on a hit as on the light of the body: the picture then shows the hit alone
  giveLight(frame: FlatFrame, scene: LightScene): Answer<void> {
    const { spaces } = frame.scene;
    this.numbers = new Map((spaces as readonly BodySpace[]).flatMap(({ emitters }) => emitters ?? []).filter(({ light }) => light).map(({ address }) => [address, scene.emitterId(address)]));
    if (frame.points) for (const address of standAsBalls(frame, frame.points.view)) scene.solidEmitters.add(scene.emitterId(address));
    return succeeded(undefined);
  }

  prepare(frame: FlatFrame): boolean {
    const balls = ballsOf(frame);
    this.stands = balls.map(({ address, ground, light }) => [address, ground?.toFixed(3) ?? '', ...light.ownWm2Sr, ...light.suns.flatMap(({ sentWm2Sr, toward }) => [...sentWm2Sr, ...toward])].map(x => typeof x === 'number' ? x.toPrecision(3) : x).join(':')).join();
    return balls.length > 0;
  }

  encodeSurfaceHits(frame: FlatFrame, { target, encoder }: SurfaceHitEncodeStep, preserve = false): Answer<void> {
    if (!frame.points) return succeeded(undefined);
    const pipeline = this.pipelines[target.kind ?? 'whole'];
    if (!pipeline.ok) return failed({ kind: 'outside-law', law: LABEL, says: pipeline.error.message });
    const { device } = this, balls = ballsIn(frame, frame.points.view);
    if (!balls.length) return succeeded(undefined);
    device.queue.writeBuffer(this.uniform, 0, ballWords(balls, [target.width, target.height, cameraFocalPx(frame.camera)], this.rounds++, address => this.numbers.get(address) ?? 0));
    if (!preserve) encoder.clearBuffer(target.buffer);
    const pass = encoder.beginComputePass({ label: LABEL });
    pass.setPipeline(pipeline.value);
    pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.value.getBindGroupLayout(0), entries: [
      { binding: 0, resource: { buffer: this.uniform } }, { binding: 2, resource: { buffer: target.buffer } }, { binding: 8, resource: { buffer: this.ranks } },
    ] }));
    pass.dispatchWorkgroups(Math.ceil(target.width / WORKGROUP_2D), Math.ceil(target.height / WORKGROUP_2D));
    pass.end();
    target.markWritten();
    return succeeded(undefined);
  }

  draw() { return false; }
  destroy() { this.ranks.destroy(); this.uniform.destroy(); }
}

interface OnDevice { readonly device: GPUDevice }
export const ballsLater = (on: OnDevice): Host<FlatFrame> => laterHost({ name: 'ball', needs: [SURFACE_HITS], laysHits: true, asks: frame => ballsOf(frame).length > 0, open: () => makeBalls(on) });

async function makeBalls({ device }: OnDevice): Promise<Host<FlatFrame>> {
  const open = async (label: string, text: string) => {
    const module: Result<GPUShaderModule, { kind: 'pipeline'; label: string; message: string; cause: unknown }> = attempt(() => device.createShaderModule({ label, code: text }), cause => ({ kind: 'pipeline', label, cause, message: 'Could not read the shader of ' + label }));
    return module.ok ? await computePipeline(device, label, { label, layout: 'auto', compute: { module: module.value, entryPoint: 'ballsStand' } }) : module;
  };
  const [whole, look] = await Promise.all([open(LABEL, ballsCode), open(LABEL + ', a look', ballsLookCode)]);
  return new BallHost(device, { whole, look });
}
