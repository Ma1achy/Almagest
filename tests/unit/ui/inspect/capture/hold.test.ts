import { expect, it, vi } from 'vitest';
import { bytesOf, copied, COPY_BYTES, PIECE_BYTES } from '../../../../../src/ui/inspect/capture/hold.gpu';

const byte = (at: number) => (at * 7 + (at >> 12)) & 255;
// source: WebGPU 5.1, getMappedRange gives a range once until the buffer is unmapped
function device(refuses = 0) {
  let made = 0, live = 0;
  const createBuffer = ({ size }: { size: number }) => {
    const bytes = new Uint8Array(size), turn = ++made;
    let given = false;
    live++;
    return { size, bytes, destroy() { live--; }, mapAsync: async () => { if (turn === refuses) throw Error('lost'); }, getMappedRange() { if (given) throw Error('overlaps with previously returned range'); given = true; return bytes.buffer; } };
  };
  const createCommandEncoder = () => ({ copyBufferToBuffer(_from: unknown, at: number, to: { bytes: Uint8Array }, _: number, size: number) { for (let i = 0; i < size; i++) to.bytes[i] = byte(at + i); }, finish: () => 0 });
  return { gpu: { createBuffer, createCommandEncoder, queue: { submit() {} } } as unknown as GPUDevice, live: () => live };
}
const buffers = (size: number) => new Map([['volumes', { size } as GPUBuffer]]);
vi.stubGlobal('GPUBufferUsage', { COPY_DST: 8, MAP_READ: 1 });
vi.stubGlobal('GPUMapMode', { READ: 1 });


it('reads a captured buffer in many pieces, also over the border of two copies', async () => {
  const size = COPY_BYTES + PIECE_BYTES, { gpu } = device(), read = await copied(gpu, buffers(size), async () => {});
  if (!read.ok) throw Error(read.error.why);
  const parts = read.value.get('volumes')!;
  expect(parts).toHaveLength(2);
  for (const at of [0, 4, PIECE_BYTES, COPY_BYTES - 8, COPY_BYTES]) expect([...bytesOf(parts, at, 16)]).toEqual(Array.from({ length: 16 }, (_, i) => byte(at + i)));
});
it('gives every copy back when one cannot be read', async () => {
  const { gpu, live } = device(2), read = await copied(gpu, buffers(COPY_BYTES + 4), async () => {});
  expect(read).toMatchObject({ ok: false, error: { kind: 'read' } });
  expect(live()).toBe(0);
});
