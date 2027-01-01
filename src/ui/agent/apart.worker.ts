import { answering } from '../../core/workers/spawn';
import { searchCatalogueHere } from '../../universe/catalogue/here';
import type { ApartAsk } from './apart.dev';

searchCatalogueHere();
self.onmessage = answering(async ({ data: { id, name, ask } }: MessageEvent<ApartAsk>) => {
  const [{ plugs }, { facesFor }, { verbNamed }] = await Promise.all([
    import('../../session/plug/cards'), import('../../session/plug/faces'), import('../../session/plug/register')]);
  const { plug, card } = verbNamed(name)!;
  self.postMessage({ id, told: await card.answer({ ...ask, take: facesFor(plugs, ask)(plug) }) });
});
