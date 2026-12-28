// source: ISO 3309 / IEEE 802.3 CRC-32 polynomials 0xedb88320 (reflected) and 0x04c11db7 (MSB-first)
const REFLECTED_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

const MSB_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = (index << 24) >>> 0;
  for (let bit = 0; bit < 8; bit++) value = (value & 0x80000000 ? (value << 1) ^ 0x04c11db7 : value << 1) >>> 0;
  return value;
});

export function crc32(data: Uint8Array): number {
  let value = 0xffffffff;
  for (let i = 0; i < data.length; i++) value = REFLECTED_TABLE[(value ^ data[i]!) & 0xff]! ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}

export function crc32Msb(data: Uint8Array, seed = 0xffffffff): number {
  let value = seed >>> 0;
  for (let i = 0; i < data.length; i++) value = ((value << 8) ^ MSB_TABLE[((value >>> 24) ^ data[i]!) & 0xff]!) >>> 0;
  return (~value) >>> 0;
}
