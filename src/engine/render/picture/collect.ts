import { each } from '../../../core/math/geometry/components';
import { add, len, scale, sub, unit, type Vector3 } from '../../../core/math/vec';
import { irradianceWm2 } from '../../../core/physics/light/stellar';
import { succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import { cameraFocalPx } from '../camera/flight/state';
import { FrameLight } from '../debug-picture/light';
import { Starlight } from '../debug-picture/starlight';
import type { FlatView } from '../debug-picture/view';
import type { FlatFrame, Hosts } from '../frame/hosts';
import type { CloudSpace } from '../volume/clouds/samples';
import type { BodySpace } from '../volume/scene/bodies';
import type { LuminousSpace } from '../volume/scene/radiance';
import { channelsOf, inWatts } from './bands';
import { LightScene } from './contract';
import { galaxyScene } from './galaxy';
import { sight } from './projection';
import { addSceneToPicture } from './reference';
import { Picture } from './target';

export class Collector {
  readonly light = new FrameLight();
  private readonly stars = new Starlight();

  collectScene(frame: FlatFrame, view: FlatView, hosts: Hosts<FlatFrame>): Answer<LightScene> {
    const { camera, scene } = frame;
    const { width, height } = camera;
    const channels = channelsOf(this.light.bands);
    if (!channels.ok) return channels;
    const out = new LightScene({ width, height, focalPx: cameraFocalPx(camera) }, this.light.bands, channels.value);
    const spaces: (LuminousSpace & BodySpace & Partial<CloudSpace>)[] = scene.spaces;
    const axes = spaces.map((_, i) => sight(view, i));
    const pointsW = new Map<string, Vector3>();
    const account = (address: string, watts: Vector3) => {
      pointsW.set(address, add(pointsW.get(address) ?? [0, 0, 0], watts));
    };
    if (scene.spectra.count) {
      const { data } = this.stars.collect(scene, view, this.light, 1);
      const words = new Uint32Array(data.buffer);
      for (let i = 0; i < data.length; i += 8) {
        const index = words[i + 7]!, space = spaces[index]!, distanceM = data[i + 3]!;
        const address = space.light?.address ?? space.frame.id;
        const centreM = axes[index]!.camera(scale(each(c => data[i + c]!), distanceM));
        const flux = inWatts(channels.value, data.subarray(i + 4, i + 7));
        account(address, scale(flux, 1 / irradianceWm2(1, distanceM)));
        out.add({ kind: 'point', address, centreM, radiusM: 0, irradianceWm2: flux });
      }
    }
    const shaded = new Map<string, number>();
    for (const [i, space] of spaces.entries()) for (const ring of space.rings ?? []) {
      const part = axes[i]!, centreM = part.camera(sub(ring.centreM, part.eye)), away = sub(ring.sunM, ring.centreM), distanceM = len(away);
      const moons = ring.sheet.moons.map(moon => ({ centre: part.camera(moon.centre as Vector3), radius: moon.radius }));
      shaded.set(ring.globe, out.rings.length);
      out.add({ kind: 'ring', address: ring.address, emitterId: out.emitterId(ring.address), centreM, pole: unit(part.camera(ring.pole as Vector3)),
        sunDir: unit(part.camera(away)), sunWidth: ring.sunRadiusM / distanceM, irradianceWm2: each(c => irradianceWm2(ring.sunW[c]!, distanceM)),
        sheet: { ...ring.sheet, moons } });
    }
    for (const [i, space] of spaces.entries()) {
      const part = axes[i]!;
      if (space.cloudBricks) for (const brick of space.cloudBricks) {
        out.add({ kind: 'cloud', address: space.frame.id, frame: i, brick });
      }
      if (space.emitters) for (const { address, galaxyAddress, positionM, radiusM, watts } of space.emitters) {
        const centreM = part.camera(sub(positionM, part.eye)), distanceM = len(centreM);
        account(galaxyAddress, watts);
        out.add({
          kind: 'point',
          address,
          emitterId: out.emitterId(address),
          centreM,
          radiusM,
          irradianceWm2: each(c => irradianceWm2(watts[c]!, distanceM)),
          ringShade: shaded.get(address),
        });
      }
    }
    for (const [i, space] of spaces.entries()) if (space.light) {
      const result = galaxyScene(out, space.light, axes[i]!, space.frame.unitPc, index => axes[index]!,
        pointsW.get(space.light.address) ?? [0, 0, 0]);
      if (!result.ok) return result;
    }
    const sent = hosts.giveLight(frame, out, channels.value);
    return sent.ok ? succeeded(out) : sent;
  }

  collect(frame: FlatFrame, view: FlatView, hosts: Hosts<FlatFrame>): Answer<Picture> {
    const collected = this.collectScene(frame, view, hosts);
    if (!collected.ok) return collected;
    const scene = collected.value;
    const picture = new Picture(scene.view, scene.bands);
    addSceneToPicture(picture, scene, index => sight(view, index));
    const sent = hosts.illuminate(frame, picture, scene.channels);
    return sent.ok ? succeeded(picture) : sent;
  }
}
