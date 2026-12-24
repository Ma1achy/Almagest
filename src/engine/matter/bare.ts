import { NONE, type Matter, type MaterialRow, type V3 } from './types';

/** The bare material, before its family says how its pieces lie: twin of matter_of in matter.wgsl. */
export const matterOf = (r: MaterialRow, n: V3): Matter => ({ sub: [...r.sub], share: [...r.share], n, rough: r.rough, kelvin: 0, shade: 1, open: 1, wet: 0,
  film: r.film, filmUm: r.filmUm, thickM: 0, below: NONE });
