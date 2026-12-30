import { cameraPlace, type CameraState } from '../engine/render/camera/flight/state';
import { ridesGalaxy } from '../engine/render/camera/flight/follow';
import { samePlacement } from '../core/physics/frames/reframe';
import { broken } from '../core/result';
import type { BareRequest } from '../engine/render/frame/choice';
import type { FlatSpace } from '../engine/render/debug-picture/scene';
import { galaxies as galaxyLevel, opensM } from '../engine/render/level/galaxies';
import { seaLevel } from '../engine/render/waters/level';
import { webLevel, type WebSelection } from '../engine/render/level/web';
import type { WebSea } from '../engine/render/web/sea';
import type { WebTree } from '../engine/render/web/tree';
import type { OpenGalaxies } from './galaxy/galaxies';
import type { Address, LatticeCell } from '../universe/interface';
import type { NearbySystems } from './worlds/nearby';
import type { SystemCharts } from './map/charts';

export interface Web { readonly tree: WebTree; readonly sea?: WebSea; readonly space: FlatSpace; readonly sent?: Set<number>; readonly late?: number; readonly coming?: number; readonly growsUntilS?: number; readonly faults?: readonly string[]; hasTile?(tile: LatticeCell, eta: number): boolean }

export class OpenUniverse {
  get roots() { return ['web', ...this.web.sea ? ['sea'] : [], ...this.web.hasTile ? ['galaxies'] : []]; }
  deliveries?: number;
  nearby?: NearbySystems;
  constructor(private readonly web: Web, private readonly galaxies: OpenGalaxies, public charts?: SystemCharts) {}

  get epoch() { return this.galaxies.epoch; }
  get spaces() { return [this.web.space]; }
  axesAt(address: Address) { return this.galaxies.axesAt(address); }
  axes(address: string) { return this.galaxies.axes(address); }
  begin(data: BareRequest) {
    this.galaxies.begin(data.address);
    this.nearby?.begin(data);
    if (data.systemRecords?.size && !this.charts) broken('Load SystemCharts before selecting orbits');
    this.charts?.begin(data);
  }
  levels({ frames, address }: BareRequest, camera: CameraState, selection: WebSelection) {
    const { tree, sea, space, sent } = this.web;
    selection.growsUntilS = this.web.growsUntilS;
    const shown = this.galaxies.shown(address);
    const resident = shown?.tile && this.web.hasTile && !this.web.hasTile(shown.tile, shown.arrivalEtaMpc) &&
      samePlacement(shown.frame, frames.scene) && ridesGalaxy(camera, cameraPlace(camera, frames), frames.scene) ? shown : undefined;
    return { galaxies: galaxyLevel(this.galaxies, tree, space, camera, resident), web: webLevel({ tree, space, camera, selection, sent, maxDelivery: this.deliveries, opensM }), ...sea && { sea: seaLevel(sea, space, camera, selection) } };
  }
  get late() { return [...this.web.late ? [`web, tiles ${this.web.late}`] : [], ...this.galaxies.waiting ? ['galaxies'] : [], ...this.nearby?.late ?? []]; }
  get standing() { return this.galaxies.standing; }
  get coming() { return this.web.coming; }
  get faults() { return [...this.web.faults ?? [], ...this.galaxies.faults, ...this.nearby?.faults ?? []]; }
  get held() { return [this.web, this.galaxies, this.charts, this.nearby]; }
}
