import { failed, succeeded } from '../../../../core/result';
import type { Answer, Spot } from '../../../../universe/address/faces';
import type { LaidScene } from '../../../shared/laid/scene';
import { laidScene } from '../maker';
import { Scene, UNIT } from '../living-ground/kit';
import { set, type Ask, type Thing } from './thing';

export function machinePicture(record: Thing, ask: Ask, reachM: number, { cellM }: Spot): Answer<LaidScene> {
  if (!(cellM > 0 && Number.isFinite(cellM))) return failed({ kind: 'outside-law', law: 'machine detail', says: 'Give a positive cell size in metres.' });
  const scene = new Scene();
  const fine = Math.min(1, reachM / cellM);
  set(scene, record, UNIT, { ...ask, fine });
  return succeeded(laidScene(scene));
}
