import { failed, succeeded, unhandled, type Result } from '../../core/result';
import { decodePng } from '../../names/picture/png';
import type { PictureVisit } from '../../names/picture/gives';
import type { VerbAsk, VerbFault } from '../../session/plug/contract';
import { comparePanels, type Panel } from './beside.dev';

async function panel(album: PictureVisit['album'], id: string): Promise<Result<Panel, VerbFault>> {
  const entry = album.of(Number(id));
  if (!entry) return failed({ kind: 'usage', say: `No picture ${id} in this album. Ask picture album.` });
  const bytes = album.pngOf(entry.id);
  if (!bytes.ok) return failed({ kind: 'outside-law', law: 'Picture album', says: bytes.error.message });
  const picture = await decodePng(bytes.value);
  if (!picture) return failed({ kind: 'usage', say: `Picture ${id} has no readable pixels. Ask picture album.` });
  return succeeded({ picture, stamp: { seed: entry.seed, address: entry.place, moment: entry.moment } });
}

export async function besideAlbum({ args, flags, visit }: VerbAsk): Promise<Result<unknown, VerbFault>> {
  if (args.length !== 1 || !flags.old || !flags.new) return failed({ kind: 'usage', say: 'Use beside VIEW --old PICTURE --new PICTURE.' });
  const album = visit?.pictures?.album;
  if (!album || ![flags.old, flags.new].every(id => /^[1-9]\d*$/.test(id))) {
    return failed({ kind: 'usage', say: 'Use album numbers here. For files or revisions, run node tools/cli/inspect/beside.mjs.' });
  }
  const [old, fresh] = await Promise.all([panel(album, flags.old), panel(album, flags.new)]);
  if (!old.ok) return old;
  if (!fresh.ok) return fresh;
  const compared = comparePanels(old.value, fresh.value);
  if (!compared.ok) {
    const fault = compared.error;
    switch (fault.kind) {
      case 'different-conditions': return failed({ kind: 'usage', say: fault.next });
      case 'different-sizes': case 'invalid-picture': return failed({ kind: 'usage', say: `${fault.reason} ${fault.next}` });
      default: return unhandled(fault);
    }
  }
  return succeeded({ ...compared.value, requestedView: args[0], panels: [{ label: 'OLD', id: Number(flags.old) }, { label: 'NEW', id: Number(flags.new) }],
    next: 'picture album' });
}
