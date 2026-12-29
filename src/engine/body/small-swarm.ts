/** Draws those that swim in a drop into the small world's layer for what is worked out for the view (kinds/small/swarm.ts and .wgsl). Holds the pool, up to 2048 x 1000 texels of 8 bytes, and the light of one picture, 8 bytes a point. */
import type { Moment } from '../../universe/clock';
import { ONE, Swarm, opticsOf, poolFor, type Pool, type RoomName } from '../../kinds/small/swarm';
import wgsl from '../../kinds/small/swarm.wgsl?raw';
import { renderPipeline, computePipeline } from '../gpu/pipelines';
import { retire } from '../gpu/retired';
import type { V3 } from '../../core/sunlight';

export const SWARM_CODE = wgsl;
interface Held { px: number; pool: Pool; texture: GPUTexture; came: number }
/** `field`, `reach`: um; `a`, `b`: half the picture at distance one; `eye`: from the view's middle in widths of the view. */
export interface SwarmView { field: number; reach: number; a: number; b: number; eye: V3; axes: readonly [V3, V3, V3] }
export interface SwarmRoom { room: RoomName; share: number; /** The view's middle in that room, um. */ x: number; y: number }
export class SwarmLayer {
  private readonly rooms = new Map<RoomName, { swarm: Swarm; held?: Held }>(); private readonly view: GPUBuffer; private readonly smooth: GPUSampler; private pipes: { lay: GPURenderPipeline; show: GPUComputePipeline } | null = null;
  private one: GPUBuffer | null = null; private rows = new Float32Array(0); private sum: GPUTexture | null = null; private draws: { held: Held; first: number; count: number }[] = [];
  constructor(private readonly device: GPUDevice, private readonly sheets: GPUTexture, private readonly layer: number, private readonly ready: () => void, private readonly held: Partial<Record<RoomName, { x: number; y: number }>>) {
    this.view = device.createBuffer({ label: 'swarm, view', size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); this.smooth = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    const module = device.createShaderModule({ label: 'swarm', code: wgsl }), add: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one', operation: 'add' };
    Promise.all([renderPipeline(device, 'swarm', { label: 'swarm', layout: 'auto', primitive: { topology: 'triangle-strip' }, vertex: { module, entryPoint: 'swarm_corner' }, fragment: { module, entryPoint: 'swarm_light', targets: [{ format: 'rgba16float', blend: { color: add, alpha: add } }] } }),
      computePipeline(device, 'swarm_show', { label: 'swarm, shown', layout: 'auto', compute: { module, entryPoint: 'swarm_show' } })]).then(([lay, show]) => { this.pipes = { lay, show }; ready(); }, (e: unknown) => console.error('The swimmers cannot be drawn.', e));
  }
  rest(): void { this.draws = []; }
  /** A pool made in a worker. */
  take(room: RoomName, px: number, pool: Pool, now: number): void {
    const r = this.room(room), texture = this.device.createTexture({ label: 'swarm, pool', format: 'rgba16float', size: [pool.w, pool.h], usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    this.device.queue.writeTexture({ texture }, pool.texels, { bytesPerRow: 8 * pool.w }, [pool.w, pool.h]); retire(this.device, r.held?.texture); r.held = { px, pool, texture, came: r.held?.came ?? now };
  }
  private room(name: RoomName) { let r = this.rooms.get(name); if (!r) this.rooms.set(name, r = { swarm: new Swarm(name, this.held[name]) }); return r; }
  /** What is seen now: rooms with their shares. Asks for what is lacking. `waits`: a better pool is on its way. */
  see(t: Moment, rooms: readonly SwarmRoom[], v: SwarmView, f: { width: number; height: number }, most: readonly [number, number], now: number, comeS: number, ask: (room: RoomName, px: number) => void): { size: [number, number]; lift: number; waits: boolean } {
    const k = Math.min(1, most[0] / f.width, most[1] / f.height), size: [number, number] = [Math.max(1, Math.round(f.width * k)), Math.max(1, Math.round(f.height * k))], px = v.field / size[0], need = poolFor(px); let waits = !this.pipes, n = 0;
    const all = rooms.map(q => ({ ...q, r: this.room(q.room) })), room = all.reduce((a, q) => a + q.r.swarm.most, 0), lifts = rooms.map(q => opticsOf(q.room).lift); if (this.rows.length < ONE * room) this.rows = new Float32Array(ONE * room);
    this.draws = [];
    for (const { room: name, share, x, y, r } of all) {
      if (r.held?.px !== need) { waits = true; ask(name, need); }
      if (!r.held) continue;
      const come = comeS > 0 ? Math.min(1, Math.max(0, (now - r.held.came) / comeS)) : 1; if (come < 1) this.ready();
      const count = r.swarm.see(t, r.held.pool, { x, y, field: v.field, reach: v.reach, px }, opticsOf(name).gain * share * come, this.rows, ONE * n); if (count) this.draws.push({ held: r.held, first: n, count }); n += count;
    }
    const seen = { size, waits, lift: lifts.every(l => l === lifts[0]) ? lifts[0]! : 1 };
    if (!n || !this.pipes) return seen;
    if (!this.one || this.one.size < 4 * ONE * n) { retire(this.device, this.one); this.one = this.device.createBuffer({ label: 'swarm, all', size: 4 * ONE * room, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); }
    if (this.sum?.width !== size[0] || this.sum.height !== size[1]) { retire(this.device, this.sum); this.sum = this.device.createTexture({ label: 'swarm, light', format: 'rgba16float', size, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }); }
    this.device.queue.writeBuffer(this.one, 0, this.rows.subarray(0, ONE * n)); const [R, D, B] = v.axes; this.device.queue.writeBuffer(this.view, 0, Float32Array.of(...R, v.a, ...D, v.b, ...B, 0, ...v.eye, 0));
    return seen;
  }
  /** Whether there is a picture for this frame. */
  get any(): boolean { return this.draws.length > 0 && !!this.pipes; }
  encode(enc: GPUCommandEncoder): void {
    if (!this.any) return;
    const { lay, show } = this.pipes!, d = this.device, p = enc.beginRenderPass({ label: 'swarm', colorAttachments: [{ view: this.sum!.createView(), loadOp: 'clear', clearValue: [0, 0, 0, 0], storeOp: 'store' }] }); p.setPipeline(lay);
    for (const q of this.draws) { p.setBindGroup(0, d.createBindGroup({ layout: lay.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.view } }, { binding: 1, resource: { buffer: this.one! } }, { binding: 2, resource: q.held.texture.createView() }, { binding: 3, resource: this.smooth }] })); p.draw(4, q.count, 0, q.first); }
    p.end(); const c = enc.beginComputePass({ label: 'swarm, shown' }); c.setPipeline(show); c.setBindGroup(1, d.createBindGroup({ layout: show.getBindGroupLayout(1), entries: [{ binding: 0, resource: this.sum!.createView() }, { binding: 1, resource: this.sheets.createView({ dimension: '2d', baseArrayLayer: this.layer, arrayLayerCount: 1 }) }] }));
    c.dispatchWorkgroups(Math.ceil(this.sum!.width / 8), Math.ceil(this.sum!.height / 8)); c.end();
  }
  destroy(): void { for (const b of [this.view, this.one, this.sum, ...[...this.rooms.values()].map(r => r.held?.texture)]) b?.destroy(); }
}
