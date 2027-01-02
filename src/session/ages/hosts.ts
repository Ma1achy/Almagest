import { catalogueOf } from '../../universe/catalogue/shared';
import type { HostsNote } from '../workers/catalogue-plan';

export const takeHosts = ({ seed, causes, tile }: HostsNote) => { catalogueOf(seed, causes).holdHosts(tile); };
