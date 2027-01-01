import { supplyCatalogue, type CatalogueReader } from '../../../src/universe/catalogue/read';

const searches = { ready: undefined as Promise<CatalogueReader> | undefined };
const reader = () => searches.ready ??= import('../../../src/universe/catalogue/here').then(({ searchesHere }) => searchesHere());
supplyCatalogue({ record: async ask => (await reader()).record(ask), age: async ask => (await reader()).age(ask) });
