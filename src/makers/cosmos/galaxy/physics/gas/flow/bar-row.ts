import { smoothstep01, type GalaxyStructureContext } from '../../../subsystems/disc-pattern';
import type { BarFlow } from './bar';

export const barSense = (ctx: GalaxyStructureContext) => ctx.winding < 0 ? 1 : -1;

export function barRow(ctx: GalaxyStructureContext, flow: BarFlow | null, sceneR: number, minimumScene: number, hand: 1 | -1 = 1) {
  const length = Math.max(ctx.params.barLen, minimumScene);
  const fade = flow && sceneR < length ? ctx.wBar * (1 - smoothstep01(.88, 1, sceneR / length)) : 0;
  const radialBin = flow ? Math.max(0, Math.min(flow.radii.length - 1.001,
    sceneR * flow.length / length / (flow.radii[1]! - flow.radii[0]!) - .5)) : 0;
  return [Math.fround(fade), Math.fround(radialBin), flow?.thetaBins ?? 0, hand * barSense(ctx)] as const;
}
