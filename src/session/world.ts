import { cameraPlace, type CameraState } from '../engine/render/camera/flight/state';
import { ridesGalaxy } from '../engine/render/camera/flight/follow';
import { samePlacement } from '../core/physics/frames/reframe';
import { broken } from '../core/result';
import type { BareRequest } from '../engine/render/frame/choice';
import { WebEmission } from '../engine/render/web/emission';
import type { Bands } from '../core/physics/light/emission/bands';
import { succeeded } from '../core/result';
import type { Common } from '../universe/common';
import type { FlatScene, FlatSpace } from '../engine/render/debug-picture/scene';
import { galaxies as galaxyLevel, opensM } from '../engine/render/level/galaxies';
import { seaLevel } from '../engine/render/waters/level';
import { webLevel, type WebSelection } from '../engine/render/level/web';
import type { WebSea } from '../engine/render/web/sea';
import type { WebTree } from '../engine/render/web/tree';
import type { OpenGalaxies } from './galaxy/galaxies';
import type { GalaxyWish } from './galaxy/search';
import type { Address, LatticeCell } from '../universe/interface';
import { StandingDesigns } from './worlds/design/standing';
import type { NearbySystems } from './worlds/nearby';
import type { SystemCharts } from './map/charts';

export interface Web { readonly tree: WebTree; readonly sea?: WebSea; readonly space: FlatSpace; readonly sent?: Set<number>; readonly late?: number; readonly coming?: number; readonly growsUntilS?: number; readonly faults?: readonly string[]; hasTile?(tile: LatticeCell, eta: number): boolean }

export class OpenUniverse {
  private readonly emission: WebEmission;
  get lightWaiting() { return this.emission.waiting; }
  get roots() { return ['web', ...this.web.sea ? ['sea'] : [], ...this.web.hasTile ? ['galaxies'] : []]; }
  deliveries?: number;
  nearby?: NearbySystems;
  constructor(private readonly web: Web, private readonly galaxies: OpenGalaxies, public charts?: SystemCharts, webLight?: ConstructorParameters<typeof WebEmission>[0]) {
    this.emission = new WebEmission(webLight);
    this.designs = new StandingDesigns(wish => this.galaxies.placeOfWish(wish), webLight?.wake);
  }

  get epoch() { return this.galaxies.epoch; }
  get spaces() { return [this.web.space]; }
  axesAt(address: Address) { return this.galaxies.readAxes(address); }
  nearest(wish: GalaxyWish) { return this.galaxies.nearest(wish); }
  readonly designs: StandingDesigns;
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
    return { galaxies: galaxyLevel(this.galaxies, tree, space, camera, resident), web: webLevel({ tree, space, camera, selection, sent: selection.catalogue === false ? undefined : sent, maxDelivery: this.deliveries, opensM }), ...sea && { sea: seaLevel(sea, space, camera, selection) } };
  }
  get passing() { return this.emission.passing; }
  light(out: FlatScene, chosen: WebSelection, bands?: Bands, how?: Common, nowS?: number) {
    if (!bands) return succeeded(this.emission.clear());
    const answer = this.emission.choose(out, this.web, chosen, bands, how, nowS);
    if (!answer.ok) this.emission.clear();
    return answer;
  }
  resetLight() { this.emission.clear(); }
  get late() { return [...this.web.late ? [`web, tiles ${this.web.late}`] : [], ...this.galaxies.waiting ? ['galaxies'] : [], ...this.galaxies.sought, ...this.web.sea?.waitingForSamples ? ['web stands'] : [], ...this.nearby?.late ?? []]; }
  get standing() { return this.galaxies.standing; }
  get coming() { return this.web.coming; }
  get faults() { return [...this.web.faults ?? [], ...this.galaxies.faults, ...this.nearby?.faults ?? []]; }
  get held() { return [this.web, this.galaxies, this.charts, this.nearby, this.emission]; }
}
