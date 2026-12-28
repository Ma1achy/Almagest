import { checkDistances } from './rays.mjs';
import { checkTotals } from './totals.mjs';
import { results } from './results.mjs';

const reports = results(process.argv.slice(2));
if (!reports.ok) {
  console.error('Supply all sixteen Vitest JSON results.', reports.error);
  process.exitCode = 1;
} else {
  const records = reports.value.flatMap(file => file.assertionResults.map(test => test.meta));
  checkTotals(records, true);
  checkDistances(records, true);
}
