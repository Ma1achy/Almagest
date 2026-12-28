import { SHALLOW, DEEPEST } from '../../../src/session/sky/mean';
import { openCatalogue } from '../../../src/universe/catalogue';
import { USUAL_UNIVERSE } from '../../../src/core/random/universe';

export async function skyMeans() {
  const sky = openCatalogue({ seed: USUAL_UNIVERSE }), rows: string[] = [];
  for (let magnitude = SHALLOW; magnitude <= DEEPEST; magnitude++) {
    const mean = await sky.mean({ magnitude });
    rows.push(Buffer.from(mean.buffer).toString('base64'));
  }
  return rows.join('.');
}
