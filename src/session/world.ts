import type { CameraState } from '../engine/render/camera/flight/state';
import { broken } from '../core/result';
import type { BareRequest } from '../engine/render/frame/choice';
import type { FlatSpace } from '../engine/render/debug-picture/scene';
import { galaxies as galaxyLevel, opensM } from '../engine/render/level/galaxies';
import { seaLevel } from '../engine/render/waters/level';
import { webLevel, type WebSelection } from '../engine/render/level/web';
import type { WebSea } from '../engine/render/web/sea';
import type { WebTree } from '../engine/render/web/tree';
import type { OpenGalaxies } from './galaxy/galaxies';
import type { SystemCharts } from './map/charts';

export interface Web { readonly tree: WebTree; readonly sea?: WebSea; readonly space: FlatSpace; readonly sent?: Set<number>; readonly late?: number; readonly coming?: number; readonly growsUntilS?: number; readonly faults?: readonly string[] }

export class OpenUniverse {
  get roots() { return this.web.sea ? ['web', 'sea'] : ['web']; }
  deliveries?: number;
  constructor(private readonly web: Web, private readonly galaxies: OpenGalaxies, public charts?: SystemCharts) {}

  get spaces() { return [this.web.space]; }
  axes(address: string) { return this.galaxies.axes(address); }
  begin(data: BareRequest) {
    this.galaxies.begin(data.address);
    if (data.systemRecords?.size && !this.charts) broken('Load SystemCharts before selecting orbits');
    this.charts?.begin(data);
  }
  levels(_: BareRequest, camera: CameraState, selection: WebSelection) {
    const { tree, sea, space, sent } = this.web;
    selection.growsUntilS = this.web.growsUntilS;
    return { galaxies: galaxyLevel(this.galaxies, tree, space, camera), web: webLevel({ tree, space, camera, selection, sent, maxDelivery: this.deliveries, opensM }), ...sea && { sea: seaLevel(sea, space, camera, selection) } };
  }
  get late() { return [...this.web.late ? [`web, tiles ${this.web.late}`] : [], ...this.galaxies.waiting ? ['galaxies'] : []]; }
  get coming() { return this.web.coming; }
  get faults() { return [...this.web.faults ?? [], ...this.galaxies.faults]; }
  get held() { return [this.web, this.galaxies, this.charts]; }
}
