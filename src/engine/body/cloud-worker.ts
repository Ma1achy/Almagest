/** Makes the cloud over an old place, away from the page (makers/land/cloud.ts): seconds to minutes. */
import { makeCloud, type CloudAsk } from '../../makers/land/cloud';
import { makeEffect } from '../../makers/ground/effects/grid';
self.onmessage = ({ data }: MessageEvent<CloudAsk>) => {
  try { const made = data.site.startsWith('effect ') ? makeEffect(data.site.slice(7)) : makeCloud(data); self.postMessage({ made }, { transfer: [made.words.buffer] }); }
  catch (e) { self.postMessage({ error: e instanceof Error ? e.stack ?? e.message : String(e) }); }
};
