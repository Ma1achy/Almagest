/** What the march reads of the one studied nebula of a scene (shaders/photometric/study/): one uniform buffer in the place of the stored flows' records. */
import { Table } from '../../engine/table';

/** Channels of light a study can have: lines or stretches of spectrum, each with a colour of its own in every band table. */
export const STUDY_CHANNELS = 17;
/** Band tables of one picture: the display's and up to three supplementary filters' (renderer.ts). */
export const STUDY_BLOCKS = 4;
/** Rows a kind's own numbers may take. */
export const STUDY_OWN_ROWS = 256;
export const StudyRows = new Table('STUDY', {
  /** steps: looks along a whole ray in one frame; reach: radius of the ball that holds it, in its own unit. */
  frame: ['steps', 'reach', 'seed:u32', 'power'],
  /** Its axes in the galaxy's frame: a place there times these rows is a place in the object's own frame. */
  axisX: ['x', 'y', 'z'], axisY: ['x', 'y', 'z'], axisZ: ['x', 'y', 'z'],
  /** Colour of each channel in each band table: STUDY_BLOCKS runs of STUDY_CHANNELS rows. */
  colours: STUDY_BLOCKS * STUDY_CHANNELS,
  own: STUDY_OWN_ROWS,
} as const);
