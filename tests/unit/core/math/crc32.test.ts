import { crc32 as zlibCrc32 } from 'node:zlib';
import { expect, it } from 'vitest';
import { crc32, crc32Msb } from '../../../../src/core/math/crc32';
import { crc } from '../../../../src/names/picture/bits';
import { crcPng } from '../../../../src/names/picture/png';
import { crc32 as saveCrc32 } from '../../../../src/names/saving/bytes';
import { sum } from '../../../../src/ui/picture/zip';

const CHECK_BYTES = new TextEncoder().encode('123456789');

it('matches ISO 3309 / IEEE 802.3 check value and node:zlib crc32', () => {
  // source: ISO 3309 / ITU-T V.42 check value for ASCII "123456789"
  expect(crc32(CHECK_BYTES)).toBe(0xcbf43926);
  expect(crc32(CHECK_BYTES)).toBe(zlibCrc32(CHECK_BYTES));
  expect(crc32(new Uint8Array())).toBe(0);
  expect(sum(CHECK_BYTES)).toBe(0xcbf43926);
  expect(crcPng(CHECK_BYTES)).toBe(0xcbf43926);
});

it('matches BZIP2 / MPEG-2 MSB-first IEEE 802.3 CRC-32 across saving and picture bits', () => {
  // source: CRC-32/BZIP2 check value for ASCII "123456789" (poly 0x04c11db7, init 0xffffffff, xorout 0xffffffff)
  expect(crc32Msb(CHECK_BYTES, 0xffffffff)).toBe(0xfc891918);
  expect(saveCrc32(CHECK_BYTES, 0xffffffff)).toBe(0xfc891918);
  expect(crc(CHECK_BYTES, 32, 0xffffffffn)).toBe(0xfc891918n);
  expect(Number(crc(CHECK_BYTES, 32, 0x53617665n))).toBe(saveCrc32(CHECK_BYTES));
});
