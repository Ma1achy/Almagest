import { sentAt } from '../../../engine/simulate/worlds/scene';
import { LAM, type Past } from '../../../engine/simulate/light/visible-bands';

// source: ESTIMATE, water-ice ring reflectance
const ICE = [[.2, .2], [.35, .5], [.4, .6], [.48, .78], [.55, .88], [.65, .94], [.9, .95], [1.2, .9], [1.5, .35], [2, .2], [3, .05], [5, .05]] as const;
export const pastIce: Past = um => um < LAM[0] ? sentAt(ICE, um) / sentAt(ICE, LAM[0]) : um > .69 ? sentAt(ICE, um) / sentAt(ICE, .69) : 1;
