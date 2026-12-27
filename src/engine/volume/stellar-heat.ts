export { mappedStars, type MappedStars } from '../../makers/galaxy/scene/hii-clusters';

export const SF_GROUPS = 4;
export const SF_POP_GROUP = [3, 3, 3, 1, 2, 0, 1, 0] as const;
export const SF_HEAT_K = [.03, .1, .3, .6, 1, 1.7, 2.6, 4.2] as const;
// source: Solar r-band AB luminosity density (erg/s/Hz, M = 4.65) over the solar luminosity
export const LNU = 4 * Math.PI * 3.0857e19 ** 2 * 3631e-23 * 10 ** (-.4 * 4.65) / 3.828e33;
