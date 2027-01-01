import { webCatalogue } from '../../engine/simulate/web/work';
import type { HostsNote } from '../workers/catalogue-plan';

export const takeHosts = ({ seed, causes, tile }: HostsNote) => { webCatalogue(seed, causes).holdHosts(tile); };
