import { checkDistances } from './rays.mjs';
import { checkTotals } from './totals.mjs';

export default function setup(project) {
  return () => {
    const modules = project.vitest.state.getTestModules();
    const records = modules.flatMap(m => [...m.children.allTests()].map(test => test.meta()));
    checkTotals(records, false);
    checkDistances(records, false);
  };
}
