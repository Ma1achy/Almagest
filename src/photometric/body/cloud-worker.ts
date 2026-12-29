/** Makes the cloud over an old place, away from the page (land-makers/cloud.ts): seconds to minutes. */
import { makeCloud, type CloudAsk } from '../../land-makers/cloud';
self.onmessage = ({ data }: MessageEvent<CloudAsk>) => {
  try { const made = makeCloud(data); self.postMessage({ made }, { transfer: [made.words.buffer] }); }
  catch (e) { self.postMessage({ error: e instanceof Error ? e.stack ?? e.message : String(e) }); }
};
