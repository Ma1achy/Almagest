import { limiting, type LimitsAsked } from '../../engine/render/views/limits';

export type Ends = 'linear' | 'log';
export interface Viewing extends LimitsAsked { beside: string; split: number; strength: number; ends?: Ends }
export const freshViewing = (): Viewing => ({ beside: '', split: .5, strength: 1 });
export function setLimits(viewing: Viewing, { fromM, toM, slab, fade, ends }: LimitsAsked & { ends?: Ends }) { Object.assign(viewing, { fromM, toM, slab, fade, ends }); }
export const viewingKey = ({ beside, split, strength, fromM, toM, slab, fade, ends }: Viewing) => JSON.stringify([beside, split, strength, fromM, toM, slab && [slab.thickM, slab.aheadM, slab.tiltDeg, slab.turnDeg], fade, ends]);
export { limiting };
