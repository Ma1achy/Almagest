import { broken } from '../../core/result';

let making = true;

export function keepFrameOffCatalogue(): void { making = false; }

export function requireCatalogueWork(): void {
  if (!making) broken('Ask the shared crew queue for catalogue work in the frame worker');
}
