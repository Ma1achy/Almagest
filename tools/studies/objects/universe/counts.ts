import { writeFileSync } from 'node:fs';
import { openCatalogue } from '../../../../src/universe/catalogue';
import { countBins, fieldCounts } from '../../../../src/universe/catalogue/counts';

const mag = Array.from({ length: 19 }, (_, i) => 11.5 + i);
const edges = [-Infinity, 14, 16, 17.77, 20, 21, 22, 23, 23.5, 24, 24.5, 25.5, 26.5, 27.5, 28.5, 29.5, 30.3];
for (const seed of [1, 2, 3]) {
  const sky = openCatalogue({ seed });
  const bins = countBins(.6166, edges, sky);
  console.log(JSON.stringify({ seed, edges, bins, sdss: bins[0]! + bins[1]! + bins[2]!, hdf: countBins(.59, [23.5, 28.5], sky)[0] }));
  if (seed === 1 && process.argv[2]) writeFileSync(process.argv[2], JSON.stringify({ mag, per_deg2: fieldCounts(.6166, mag, sky) }));
}
