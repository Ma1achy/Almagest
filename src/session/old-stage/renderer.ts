import type { BareAnswer, BareParts } from '../../engine/bare-choice';
import { BareRenderer, type Visit } from '../../engine/bare';
import type { ProceduralGalaxyParams } from '../../makers/galaxy/types';
import type { StageRequest } from './around';
import { FlatTransfer } from './transfer';

const empty = new Float64Array(0);
const NEIGHBOURS_MS = 250;

export interface StageVisit extends Visit { params: ProceduralGalaxyParams; paramsEpoch: number }

export class StageRenderer extends BareRenderer {
  private epoch?: number;
  private at = '';
  private none?: boolean;
  private leftMs = 0;
  private catalogue?: FlatTransfer;

  protected override more(visit: StageVisit): Partial<StageRequest> | undefined {
    this.catalogue ??= new FlatTransfer(this.scene.marks, edit => { if (!this.closed) this.start().postMessage(edit, [edit.positions.buffer]); });
    const { params, paramsEpoch: epoch, address, debug } = visit, { universe } = this.gpu;
    let catalogue = this.catalogue.choose(debug.hideGalaxies ? undefined : universe?.flatRows?.());
    if ((this.epoch !== epoch || this.at !== address) && this.answer && !catalogue && this.catalogue.turning) {
      this.leftMs ||= performance.now();
      if (performance.now() - this.leftMs < NEIGHBOURS_MS) return;
      catalogue = 'clear';
    }
    return { epoch, empty: !!universe?.empty, ...this.epoch !== epoch && { params },
      ...catalogue === 'clear' && { catalogue: empty }, ...catalogue === 'publish' && { publishCatalogue: true } };
  }

  protected override news(more: Partial<StageRequest>) { return !!(more.params || more.catalogue || more.publishCatalogue || more.empty !== this.none); }

  protected override sending(request: StageRequest) {
    this.leftMs = 0;
    this.epoch = request.epoch;
    this.at = request.address;
    this.none = request.empty;
    if (request.params) request.viewChanged = true;
  }

  protected override takes(data: BareAnswer) {
    const { answer } = this, other = answer && (answer.epoch !== data.epoch || answer.reading.eye.address !== data.reading.eye.address);
    if (other && !data.reading.bytes) return false;
    if (answer?.epoch !== data.epoch) this.forgetStars();
    return true;
  }

  protected override shows(answer: BareAnswer, visit: StageVisit) { return answer.epoch === visit.paramsEpoch && super.shows(answer, visit); }
}

export type StageParts = BareParts & { Renderer: typeof StageRenderer };
