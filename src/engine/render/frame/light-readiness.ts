import type { DebugOverlayConfig } from '../../../makers/cosmos/galaxy/types';
import type { FlatScene } from '../debug-picture/scene';
import { pictureMode } from '../picture/mode';
import type { LuminousSpace } from '../volume/scene/radiance';
import type { BareRenderer } from './render.gpu';

export function lightStillComing(scene: FlatScene, atWeb = false) {
  return [
    ...!scene.webLight?.count ? ['coarse web light'] : [],
    ...atWeb || (scene.spaces as LuminousSpace[]).some(space => space.light) ? [] : ['the galaxy preview'],
  ];
}

export function firstLightWaiting({ debug, flat }: { debug: Pick<DebugOverlayConfig, 'system'>; flat?: BareRenderer }) {
  if (pictureMode(debug.system) !== 'light') return flat?.host.drawsWaiting;
  if (flat?.startup.firstLightMs !== undefined) return;
  if (!flat) return 'Waiting for the graphics device';
  if (!flat.answer) return 'Waiting for coarse web light and the galaxy preview from the frame worker';
  const missing = lightStillComing(flat.scene, !flat.answer.reading.eye.address);
  if (missing.length) return 'Waiting for ' + missing.join(' and ');
  return 'Waiting for the first light picture to draw';
}
