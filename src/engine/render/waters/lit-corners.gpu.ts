import { attempt, succeeded } from '../../../core/result';
import type { Answer, AnswerFault } from '../../../universe/address/faces';
import type { FlatRows } from '../debug-picture/rows/upload.gpu';

const POINT_WORDS = 8;
const fault = (cause: unknown): AnswerFault => ({ kind: 'outside-law', law: 'waters', says: String(cause) });

// source: OURS, the light picture takes some frames to send its corners to the device, and a mark on the water names a triangle of those; so the marks are drawn from the corners that stand there, and not from the newest
export class LitCorners {
  private given?: Uint32Array<ArrayBuffer>;
  private standing?: Uint32Array<ArrayBuffer>;
  private sent?: Uint32Array;
  private held?: GPUBuffer;

  constructor(private readonly device: GPUDevice) {}

  get bytes() { return this.held?.size ?? 0; }

  give({ words, count, stride }: Pick<FlatRows, 'words' | 'count' | 'stride'>) {
    this.given = new Uint32Array(POINT_WORDS * count);
    for (let i = 0; i < count; i++) this.given.set(words.subarray(i * stride, i * stride + POINT_WORDS), i * POINT_WORDS);
  }

  stand() { this.standing = this.given ?? this.standing; }

  buffer(): Answer<{ buffer: GPUBuffer; count: number } | undefined> {
    const { standing } = this;
    if (!standing?.length) return succeeded(undefined);
    return attempt(() => {
      if (!this.held || this.held.size < standing.byteLength) {
        this.held?.destroy();
        this.held = this.device.createBuffer({ label: 'Water corners in light', size: standing.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
        this.sent = undefined;
      }
      if (this.sent !== standing) this.device.queue.writeBuffer(this.held, 0, standing);
      this.sent = standing;
      return { buffer: this.held, count: standing.length / POINT_WORDS };
    }, fault);
  }

  destroy() { this.held?.destroy(); this.held = undefined; }
}
