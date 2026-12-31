import { attempt, failed, succeeded, type Result } from '../result';

const LENGTH_BYTES = 4;

export interface Headed { readonly head: unknown; readonly dataAt: number }
export type HeadFault = { readonly kind: 'damaged-head' };

export function readHead(file: ArrayBuffer | Uint8Array): Result<Headed, HeadFault> {
  const damaged = { kind: 'damaged-head' } as const;
  const bytes = file instanceof Uint8Array ? file : new Uint8Array(file);
  if (bytes.length < LENGTH_BYTES) return failed(damaged);
  const dataAt = LENGTH_BYTES + new DataView(bytes.buffer, bytes.byteOffset, LENGTH_BYTES).getUint32(0, true);
  if (dataAt > bytes.length) return failed(damaged);
  const head = attempt(() => JSON.parse(new TextDecoder().decode(bytes.subarray(LENGTH_BYTES, dataAt))) as unknown, () => damaged);
  return head.ok ? succeeded({ head: head.value, dataAt }) : head;
}
