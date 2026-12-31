import { expect, it } from 'vitest';
import { readHead } from '../../../../src/core/memory/headed';

const file = (head: string, long = head.length) => {
  const bytes = new Uint8Array(4 + head.length + 2);
  new DataView(bytes.buffer).setUint32(0, long, true);
  bytes.set(new TextEncoder().encode(head), 4);
  return bytes;
};

it('reads the table at the head of a file and says where the data begins', () => {
  const bytes = file('{"rows":3}');
  expect(readHead(bytes)).toEqual({ ok: true, value: { head: { rows: 3 }, dataAt: 14 } });
  expect(readHead(bytes.buffer)).toEqual(readHead(bytes));
  const within = new Uint8Array(20);
  within.set(bytes, 3);
  expect(readHead(within.subarray(3))).toEqual(readHead(bytes));
});

it('refuses a file cut short, a head longer than the file and a head that is no table', () => {
  for (const bytes of [new Uint8Array(3), file('{}', 99), file('{oops}')])
    expect(readHead(bytes)).toEqual({ ok: false, error: { kind: 'damaged-head' } });
});
