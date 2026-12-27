import { unhandled } from '../../core/result';

export type SaveFault = { readonly kind:
  | 'storage full' | 'storage refused' | 'damaged list' | 'damaged file' | 'foreign file' | 'newer format' | 'file too large' | 'too many saves' | 'no such save' };

export const storageFault = (thrown: unknown): SaveFault =>
  ({ kind: thrown && typeof thrown === 'object' && 'name' in thrown && thrown.name === 'QuotaExceededError' ? 'storage full' : 'storage refused' });

export function saysOfSave(fault: SaveFault): string {
  switch (fault.kind) {
    case 'storage full': return 'The browser\'s storage is full. This was not saved';
    case 'storage refused': return 'The browser does not let this page save. This lasts only as long as the page';
    case 'damaged list': return 'The list of saves was damaged. A copy of it is kept aside';
    case 'damaged file': return 'The file is damaged and cannot be read';
    case 'foreign file': return 'This file is not an Almagest universe';
    case 'newer format': return 'This was saved by a newer version of Almagest. Update the page to open it';
    case 'file too large': return 'This file is too large to be a universe';
    case 'too many saves': return 'The list is full. Delete a universe first';
    case 'no such save': return 'There is no such universe in the list';
    default: return unhandled(fault.kind);
  }
}
