// source: commit f69cebb74
import { birthplace } from './birthplace';
import { CLOUD_LIFE } from '../physics/nebular/regions/front';
import { smoothstep01 } from '../subsystems/galaxy-field';

export const showcaseClusters = {
  birthplace,
  freeMyr: (ageMyr: number) => ageMyr * smoothstep01(3, CLOUD_LIFE, ageMyr),
};
