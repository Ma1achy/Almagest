/** The field is smoothed over this share of a step, the same moving, at rest, in pages and in tiles: a narrower one lets a step miss what lies between its reads, and the picture brightens. */
export const DV_FILTER = 0.12;
/**
 * How often a march reads the dust of one step (dust-reads.wgsl): share of the picture a read may carry, and most reads a step.
 * One read a step until the films are judged; [.03, 64] is the candidate: twice the reads, and the plane's light within 3 % instead
 * of 16 % too bright.
 */
export const DV_READS = [.03, 1] as const;
/**
 * The same inside a glowing region, where one read a step leaves heavy grain and 11 to 14 % too much light. Up to 8 hold the light
 * within .2 % [M, two regions, the march on the processor]; 4 hold it within .5 %, with twice the grain, for four fifths of the reads or less.
 */
export const DV_HII_READS = [.012, 8] as const;
