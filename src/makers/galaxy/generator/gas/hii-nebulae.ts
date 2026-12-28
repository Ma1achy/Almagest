// source: commit f69cebb74
import { DIG_HEIGHT_KPC } from '../params';
import { showcaseClusters } from '../star-clusters';
import { projectedBirth } from './ionisation';

export const showcaseGas = {
  clusters: showcaseClusters,
  heightKpc: DIG_HEIGHT_KPC,
  locate: projectedBirth,
};
