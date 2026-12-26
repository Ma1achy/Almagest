import { startCatalogues, discardCatalogues } from '../engine/catalogues';
import { bakePipe } from '../engine/gpu/bake';
import { startDevice, takeDevice } from '../engine/gpu/first';
import { pictureMode } from './bare-picture';

export function start(address: Pick<Location, 'search' | 'hash'>) {
  const query = new URLSearchParams(address.search);
  if (pictureMode(query).bare) {
    startDevice(async device => {
      const { flatPipelines } = await import('../engine/flat');
      return flatPipelines(device, navigator.gpu.getPreferredCanvasFormat());
    });
  } else {
    startDevice(bakePipe);
    if (!address.hash && !query.has('place') && query.get('g2') !== '0' && query.get('g1b') !== '1') startCatalogues(query.get('scenario'));
  }
  return () => {
    discardCatalogues();
    takeDevice()?.discard();
  };
}
