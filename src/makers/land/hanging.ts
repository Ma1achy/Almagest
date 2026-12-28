export interface HangingRock {
  gap(x: number, y: number, z: number, fp: number): number; scale: number;
  range(x: number, y: number): readonly [low: number, high: number];
  R: number; from: readonly [x: number, y: number];
  side?: number;
  lies?: 'gnomonic';
}
const SOLID = /^(kind-(slot-canyon|tafoni|toadstools|column-coast|chalk-coast)|rock-(?!balls|clip).+)$/;
// source: cloud/faults-and-fire
const FAULTS = /^fault-(ridge-(stand|down)|columns|rope|rope-close|scarp|slip-stand|ice|io|mud|wrinkle|skylight|lake|ladder-[34]|neck|shield-rim|maar)$/;
export const hasHanging = (id: string): boolean => id === 'arch' || id === 'hoodoos' || id === 'water-arch' || SOLID.test(id) || FAULTS.test(id) || id.startsWith('crag-');
export const HOLDS_TOPS = 1;
