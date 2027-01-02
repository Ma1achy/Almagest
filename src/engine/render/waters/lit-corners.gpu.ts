import { attempt, succeeded } from '../../../core/result';
import type { Answer, AnswerFault } from '../../../universe/address/faces';
import type { FlatSpace } from '../debug-picture/scene';
import { same } from '../picture/matter-views';
import type { FlatRows } from '../debug-picture/rows/upload.gpu';

const POINT_WORDS = 8, FRAME_WORD = 7;
const GONE = 0xffffffff;
type Given = { readonly words: Uint32Array<ArrayBuffer>; readonly spaces: readonly FlatSpace[] };
const fault = (cause: unknown): AnswerFault => ({ kind: 'outside-law', law: 'waters', says: String(cause) });

// source: OURS, the light picture takes some frames to send its corners to the device, and a mark on the water names a triangle of those; so the marks are drawn from the corners that stand there, and not from the newest
export class LitCorners {
  private given?: Given;
  private standing?: Given;
  private sent?: Given;
  private places = '';
  private held?: GPUBuffer;

  constructor(private readonly device: GPUDevice) {}

  get drawn() { return this.held; }
  get stands() { return !!this.standing?.words.length; }
  get bytes() { return this.held?.size ?? 0; }

  give({ words, count, stride }: Pick<FlatRows, 'words' | 'count' | 'stride'>, spaces: readonly FlatSpace[]) {
    const given = new Uint32Array(POINT_WORDS * count);
    for (let i = 0; i < count; i++) given.set(words.subarray(i * stride, i * stride + POINT_WORDS), i * POINT_WORDS);
    this.given = { words: given, spaces: [...spaces] };
  }

  stand() { this.standing = this.given ?? this.standing; }

  // source: OURS, picture/matter-views.ts, the spaces of the newest scene may stand in another order than when these corners were given, and the views that they are drawn through are those of the newest
  viewOf(frame: number, spaces: readonly FlatSpace[]): number | undefined {
    const own = this.standing?.spaces[frame], at = own ? same(own, spaces[frame]) ? frame : spaces.findIndex(space => same(own, space)) : -1;
    return at < 0 ? undefined : at;
  }

  buffer(now: readonly FlatSpace[]): Answer<{ buffer: GPUBuffer; count: number; views: string } | undefined> {
    const { standing } = this;
    if (!standing?.words.length) return succeeded(undefined);
    const { words, spaces } = standing, views = spaces.map((_, frame) => this.viewOf(frame, now) ?? GONE), places = views.join();
    const drawn = [] as number[];
    for (let at = FRAME_WORD; at < words.length; at += POINT_WORDS) drawn.push(views[words[at]!] ?? GONE);
    if (drawn.includes(GONE)) return succeeded(undefined);
    return attempt(() => {
      if (!this.held || this.held.size < words.byteLength) {
        this.held?.destroy();
        this.held = this.device.createBuffer({ label: 'Water corners in light', size: words.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
        this.sent = undefined;
      }
      if (this.sent !== standing || this.places !== places) {
        const sent = words.slice();
        drawn.forEach((view, i) => { sent[i * POINT_WORDS + FRAME_WORD] = view; });
        this.device.queue.writeBuffer(this.held, 0, sent);
      }
      this.sent = standing;
      this.places = places;
      return { buffer: this.held, count: words.length / POINT_WORDS, views: [...new Set(drawn)].join() };
    }, fault);
  }

  destroy() { this.held?.destroy(); this.held = undefined; }
}
