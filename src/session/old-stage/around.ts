import type { CameraState } from '../../core/camera';
import type { BareRequest } from '../../engine/bare-choice';
import { FlatStars } from '../../engine/flat-stars';
import { madeGalaxy } from '../../engine/galaxy-work';
import type { WebSelection } from '../../engine/level-web';
import type { ProceduralGalaxyParams } from '../../makers/galaxy/types';
import type { Around } from '../bare/levels';
import { CatalogueMarks } from './catalogue';
import { stageGalaxy } from './galaxy';

export interface StageRequest extends BareRequest {
  params?: ProceduralGalaxyParams;
  empty?: boolean;
  catalogue?: Float64Array;
  publishCatalogue?: boolean;
}

export class StageAround implements Around {
  readonly marks = new CatalogueMarks();
  readonly spaces = [];
  readonly roots = ['galaxies', 'web'];
  readonly late = [];
  readonly faults = [];
  private stars?: FlatStars;
  private made?: { params: ProceduralGalaxyParams; scene: BareRequest['frames']['scene'] };

  begin({ params, frames, catalogue, publishCatalogue }: StageRequest) {
    if (params) { this.stars = undefined; this.made = { params, scene: frames.scene }; }
    if (catalogue) this.marks.clear(catalogue);
    if (publishCatalogue) this.marks.publish();
  }
  news(data: StageRequest) { return !!(data.params || data.catalogue || data.publishCatalogue); }

  levels({ empty, frames }: StageRequest, camera: CameraState, web: WebSelection) {
    const model = () => this.stars ??= new FlatStars(this.made!.scene, madeGalaxy(this.made!.params));
    return { galaxies: stageGalaxy(!!empty, camera, model), web: this.marks.level(camera, frames.scene, web) };
  }
}
