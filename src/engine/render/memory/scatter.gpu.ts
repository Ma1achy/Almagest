import { attempt } from '../../../core/result';
import { heard } from '../../../core/workers/spawn';
import { FlatTime } from '../debug-picture/time.gpu';
import { retire } from '../gpu/memory/retired.gpu';
import { computePipeline, perDevice, type Compiled } from '../gpu/pipelines.gpu';
import { COPY_BYTES, MOST_A_PICTURE_BYTES } from './room';
import type { Move } from './transfer.gpu';
import code from './scatter.wgsl?raw';

export const scatterCode = code;

// source: scatter.wgsl PIECE_WORDS; WebGPU 3.6.2 maxComputeInvocationsPerWorkgroup and maxComputeWorkgroupsPerDimension
const PIECE_WORDS = 256, MOST_PIECES = 65_535, WORD = 4;
// source: OURS, so few go as copies of their own
const FEW = 4;

/** Moves that go on from one another are one. */
export function joinedMoves(moves: readonly Move[]): Move[] {
  const out: Move[] = [];
  for (const move of moves) {
    const last = out.at(-1);
    if (last && last.from + last.bytes === move.from && last.to + last.bytes === move.to) out[out.length - 1] = { ...last, bytes: last.bytes + move.bytes };
    else if (move.bytes) out.push(move);
  }
  return out;
}

export function pieceWords(moves: readonly Move[]): Uint32Array<ArrayBuffer> {
  const words: number[] = [];
  for (const { from, to, bytes } of moves) for (let at = 0; at < bytes; at += WORD * PIECE_WORDS)
    words.push((from + at) / WORD, (to + at) / WORD, Math.min(PIECE_WORDS, (bytes - at) / WORD), 0);
  return Uint32Array.from(words);
}

// source: OURS, what a picture of 60 a second leaves beside its light: half of it
const TAKES_MS = 8;
// source: ESTIMATE, a picture takes in this much until the chip has told how long it needs: 1 GB a second in those 8 ms
const UNTIMED_BYTES = 8 << 20;
// source: OURS, less than this is not told apart from the beginning of a pass; the first of its times counts whole and each newer one a third
const TIMED_BYTES = 1 << 18, NEWEST = 1 / 3;

/** Lays rows that lie scattered in a table with one pass: under 4,000 pages low over the Earth each was a copy of its own, up to 4,227 in a picture. */
export class Scatter {
  private program?: Compiled<GPUComputePipeline>;
  private asked = false;
  private time?: FlatTime;
  private msPerByte?: number;
  constructor(private readonly device: GPUDevice) {}

  // source: OURS, how long a picture stood says nothing of why: what it takes in is bounded by what the chip needs for it, or a picture that was slow by taking in would ask for more
  get mostBytes() { return this.msPerByte === undefined ? UNTIMED_BYTES : Math.min(MOST_A_PICTURE_BYTES, Math.max(COPY_BYTES, TAKES_MS / this.msPerByte)); }

  /** The chip took `ms` to lay `bytes`. */
  took(ms: number, bytes: number) { this.msPerByte = this.msPerByte === undefined ? ms / bytes : this.msPerByte + NEWEST * (ms / bytes - this.msPerByte); }

  // source: OURS, asked when a world is near: the first ground of it is the most that a picture ever takes in
  ask() {
    if (this.asked) return;
    this.asked = true;
    const { device } = this, label = 'Rows laid';
    const module = attempt(() => {
      if (device.features.has('timestamp-query')) this.time = new FlatTime(device, {});
      return device.createShaderModule({ label, code });
    }, cause => ({ kind: 'pipeline', label, cause, message: 'Could not open ' + label } as const));
    if (!module.ok) { this.program = module; return; }
    heard(computePipeline(device, label, { label, layout: 'auto', compute: { module: module.value, entryPoint: 'scatterWords' } }).then(made => { this.program = made; }), 'Compiling ' + label);
  }

  /** What is to be called once the encoder is sent, or nothing. */
  encode(encoder: GPUCommandEncoder, label: string, from: GPUBuffer, to: GPUBuffer, given: readonly Move[]): (() => void) | undefined {
    const { device } = this, moves = joinedMoves(given), bytes = moves.reduce((sum, move) => sum + move.bytes, 0);
    if (moves.length > FEW) this.ask();
    const { time } = this, pieces = moves.length > FEW && this.program?.ok && from !== to ? pieceWords(moves) : undefined;
    if (!pieces || pieces.length > 4 * MOST_PIECES || !this.program?.ok) {
      for (const move of moves) encoder.copyBufferToBuffer(from, move.from, to, move.to, move.bytes);
      return undefined;
    }
    const list = device.createBuffer({ label: label + ', pieces', size: pieces.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(list, 0, pieces);
    const timed = bytes >= TIMED_BYTES && time?.available ? time : undefined;
    timed?.begin(1);
    const pass = encoder.beginComputePass({ label, timestampWrites: timed?.forPass(0) }), pipeline = this.program.value;
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [from, to, list].map((buffer, binding) => ({ binding, resource: { buffer } })) }));
    pass.dispatchWorkgroups(pieces.length / 4);
    pass.end();
    retire(device, list);
    timed?.resolve(encoder);
    return timed && (() => {
      timed.measure(0, () => { if (timed.ms) this.took(timed.ms, bytes); });
    });
  }
}

export const scatterOn = perDevice(device => new Scatter(device));
