import { Table } from '../../../core/memory/table';

export const STUDY_CHANNELS = 17;
export const STUDY_BLOCKS = 4;
export const STUDY_OWN_ROWS = 256;
export const StudyRows = new Table('STUDY', {
  frame: ['steps', 'reach', 'seed:u32', 'power'],
  axisX: ['x', 'y', 'z'], axisY: ['x', 'y', 'z'], axisZ: ['x', 'y', 'z'],
  colours: STUDY_BLOCKS * STUDY_CHANNELS,
  own: STUDY_OWN_ROWS,
} as const);
