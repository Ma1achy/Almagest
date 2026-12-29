import type { CameraState } from '../../core/camera';
import type { BareRequest } from '../../engine/bare-choice';
import type { FlatSpace } from '../../engine/flat-scene';
import { galaxies as galaxyLevel, opensM } from '../../engine/level-galaxies';
import { seaLevel } from '../../engine/level-sea';
import { webLevel, type WebSelection } from '../../engine/level-web';
import type { WebSea } from '../../engine/web-sea';
import type { WebTree } from '../../engine/web-tree';
import type { OpenGalaxies } from './galaxies';
import type { Around } from './levels';

export interface Web { readonly tree: WebTree; readonly sea?: WebSea; readonly space: FlatSpace; readonly sent?: Set<number>; readonly late?: number; readonly coming?: number; readonly growsUntilS?: number; readonly faults?: readonly string[] }

export class OpenUniverse implements Around {
  get roots() { return this.web.sea ? ['web', 'sea'] : ['web']; }
  deliveries?: number;
  constructor(private readonly web: Web, private readonly galaxies: OpenGalaxies) {}

  get spaces() { return [this.web.space]; }
  begin() { this.galaxies.begin(); }
  news() { return false; }
  levels(_: BareRequest, camera: CameraState, selection: WebSelection) {
    const { tree, sea, space, sent } = this.web;
    selection.growsUntilS = this.web.growsUntilS;
    return { galaxies: galaxyLevel(this.galaxies, tree, space, camera), web: webLevel({ tree, space, camera, selection, sent, maxDelivery: this.deliveries, opensM }), ...sea && { sea: seaLevel(sea, space, camera, selection) } };
  }
  get late() { return [...this.web.late ? [`web, tiles ${this.web.late}`] : [], ...this.galaxies.waiting ? ['galaxies'] : []]; }
  get coming() { return this.web.coming; }
  get faults() { return [...this.web.faults ?? [], ...this.galaxies.faults]; }
  get held() { return [this.web, this.galaxies]; }
}
