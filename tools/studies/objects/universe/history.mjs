import { buildSync } from 'esbuild';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../../../../src/core/physics/cosmology/', import.meta.url);
const result = buildSync({
  stdin: { contents: "export { defaultCosmology, today } from './index'; export { lightSpeedKmS } from './numbers';", resolveDir: fileURLToPath(root) },
  bundle: true, write: false, platform: 'node', format: 'esm',
});
const { defaultCosmology, today, lightSpeedKmS } = await import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64'));
const data = { ...today, lightSpeedKmS };
if (process.argv.includes('--history')) {
  const law = defaultCosmology();
  const { redshifts, cluster } = JSON.parse(readFileSync(0, 'utf8'));
  const samples = redshifts.map(z => [
    law.conformalHubblePerMpc(z), law.conformalSlope(z), law.etaMpc(z), law.ageGyr(z), law.comovingMpc(z),
  ]);
  Object.assign(data, {
    samples, photons: law.photons, relativisticNeutrinos: law.relativisticNeutrinos, cold: law.cold,
    cluster: [law.angularDiameterMpc(cluster), law.criticalDensitySolarPerMpc3(cluster), law.expansion(cluster), today.hubbleOver100],
  });
}
if (process.argv.includes('--lens')) {
  const law = defaultCosmology();
  const { lens, massSolar, sources } = JSON.parse(readFileSync(0, 'utf8'));
  data.lensMpc = law.comovingMpc(lens);
  data.r200Kpc = law.r200Kpc(massSolar, lens);
  data.sourcesMpc = sources.map(law.comovingMpc);
}
process.stdout.write(JSON.stringify(data));
