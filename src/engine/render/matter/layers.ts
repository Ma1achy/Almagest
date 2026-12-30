import { sectionStructure } from '../../simulate/matter/sections';
import { NONE } from '../../../core/physics/matter/types';
import { arrangements, layers, type SurfaceRecipe } from '../../simulate/matter/patterns';
import { packHalf2, toHalf } from '../../../core/memory/f16';
import { packMaterial, row16, two16 } from './row';

export const LAYER_WORDS = 4 * (layers.length + 2);
export function layerWords(row: SurfaceRecipe, local = (id: number) => id) {
  const words = new Uint32Array(LAYER_WORDS);
  if (row.layers) for (const [i, name] of layers.entries()) {
    const layer = row.layers[name];
    words.set([
      packHalf2(layer.spacingM, layer.changeM),
      packHalf2(layer.regularity, layer.sizeSpread),
      packHalf2(layer.shapeSpread, layer.angleSpreadRad),
      packHalf2(layer.colourSpread, arrangements.indexOf(layer.pattern)),
    ], 4 * i);
  }
  const structure = sectionStructure(row);
  words.set([
    packHalf2(structure.cleavage ?? 0, structure.grainM ?? 0),
    packHalf2(structure.poreM ?? 0, structure.voidShare ?? 0),
    packHalf2(structure.shellM ?? 0, structure.bandM ?? 0),
    two16(row16(local(structure.rind ?? NONE)), toHalf(structure.filmGrainM ?? 0)),
  ], 4 * layers.length);
  return words;
}

export function recipeKey(row: SurfaceRecipe): string {
  return packMaterial(row).join() + (row.layers ? '/' + layerWords(row).join() : '') + (row.parent ? '/' + recipeKey(row.parent) : '');
}
