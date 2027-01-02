import type { DebugOverlayConfig } from '../../../makers/cosmos/galaxy/types';
import type { FlatScene } from '../debug-picture/scene';
import { pictureMode } from '../picture/mode';
import type { BodySpace } from '../volume/scene/bodies';
import type { GalaxyLight, LuminousSpace } from '../volume/scene/radiance';
import type { BareRenderer } from './render.gpu';

// source: matters.ts ownShare, all of the light of a galaxy whose matter is refused shines without it
const isLit = ({ own, parts }: GalaxyLight) => own === undefined || own === 1 || parts.length > 0;

// source: OURS, nothing far away holds back what is near: the light of a world or its star stands for the picture, then that of the galaxy, and the web is waited for only where nothing else shines. By day a galaxy is outshone and has no light of its own (day-sky.ts)
export function lightStillComing(scene: FlatScene, galaxy: string) {
  if (!galaxy) return scene.webLight?.count ? [] : ['coarse web light'];
  const near = (scene.spaces as (LuminousSpace & BodySpace)[]).some(({ light, emitters }) => !!emitters?.length || light?.address === galaxy && isLit(light));
  return near ? [] : ['the light of this galaxy'];
}

export function firstLightWaiting({ debug, flat }: { debug: Pick<DebugOverlayConfig, 'system'>; flat?: BareRenderer }) {
  if (pictureMode(debug.system) !== 'light') return flat?.host.drawsWaiting;
  if (flat?.startup.firstLightMs !== undefined) return;
  if (!flat) return 'Waiting for the graphics device';
  if (!flat.answer) return 'Waiting for the frame worker';
  const missing = lightStillComing(flat.scene, flat.answer.reading.eye.address);
  if (missing.length) return 'Waiting for ' + missing.join(' and ');
  return 'Waiting for the first light picture to draw';
}
