import { valueOf } from '../value';
import { expect, it } from 'vitest';
import { encodePng } from '../../../../src/names/picture/png';
import { checkPicture } from '../../../page-picture';

it('rejects a missing or blank canvas even when alpha is full or invisible pixels have colour', async () => {
  const width = 20, height = 20;
  const data = new Uint8ClampedArray(width * height * 4);
  const check = async () => checkPicture(valueOf(await encodePng({ width, height, data })));
  await expect(checkPicture(new Uint8Array(data.buffer))).rejects.toThrow('PNG');
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  await expect(check()).rejects.toThrow('Lit pixels: 0');
  data.fill(255);
  for (let i = 3; i < data.length; i += 4) data[i] = 0;
  await expect(check()).rejects.toThrow('Lit pixels: 0');
  for (let i = 3; i < data.length; i += 8) data[i] = 255;
  await check();
});
