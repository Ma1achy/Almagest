import assert from 'node:assert/strict';
import { decodePng } from '../src/names/picture/png';

export async function checkPicture(bytes: Uint8Array) {
  const picture = await decodePng(bytes);
  assert.ok(picture, 'Capture the displayed canvas as a PNG');
  const { data } = picture;
  // source: tests/viewer-inspector.spec.ts, more than 100 illuminated pixels above 16 on an 8-bit channel
  let lit = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] && Math.max(data[i]!, data[i + 1]!, data[i + 2]!) > 16) lit++;
  }
  assert.ok(lit > 100, 'Show the universe on the canvas, even with the controls masked. Lit pixels: ' + lit);
}
