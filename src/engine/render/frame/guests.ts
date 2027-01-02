import { attemptAsync, failed, type Result } from '../../../core/result';
import type { Lease } from '../gpu/context.gpu';
import type { FlatFrame, Guest, Host, HostFault, HostName, Hosts } from './hosts';

export interface PicturePart { readonly name: string; readonly host: HostName; open(lease: Lease): Promise<Host<FlatFrame>> }
const balls: PicturePart = { name: 'balls without ground', host: 'ball', open: async lease => (await import('../balls/host.gpu')).ballsLater(lease) };
export type PictureParts = () => Promise<readonly PicturePart[]>;

const registrationOrder: readonly HostName[] = ['body', 'surface', 'water', 'solid', 'ball', 'point', 'volume', 'lens', 'telescope', 'film'];

const guestOf = ({ name, host, open }: PicturePart, lease: Lease): Guest<FlatFrame> => ({ name: host, async load(): Promise<Result<Host<FlatFrame>, HostFault>> {
  if (!lease.active) return failed({ kind: 'setup', message: 'The picture device changed' });
  const opened = await attemptAsync(() => open(lease), cause => ({ kind: 'setup', message: 'Could not open ' + name, cause } as const));
  if (!opened.ok) return opened;
  if (opened.value.name === host && lease.active) return opened;
  opened.value.destroy();
  return failed({ kind: 'setup', message: lease.active ? 'Open the declared pass for ' + name : 'The picture device changed' });
} });

export async function openPictures(hosts: Hosts<FlatFrame>, lease: Lease, parts?: PictureParts): Promise<Result<void, HostFault>> {
  if (!parts) return hosts.open([], new Set(registrationOrder));
  const listed = await attemptAsync(parts, cause => ({ kind: 'setup', message: 'Could not read the parts of the picture', cause } as const));
  if (!listed.ok) return listed;
  const odd = listed.value.find(part => !registrationOrder.includes(part.host));
  if (odd) return failed({ kind: 'setup', message: 'Choose a picture pass for ' + odd.name });
  const sorted = [...listed.value, balls].sort((a, b) => registrationOrder.indexOf(a.host) - registrationOrder.indexOf(b.host));
  return hosts.open(sorted.map(part => guestOf(part, lease)), new Set(registrationOrder));
}
