import { appendFileSync } from 'node:fs';

const tell = row => { appendFileSync(process.env.SUITE_ROWS, JSON.stringify(row) + '\n'); };

function rowOf(file) {
  const tests = [...file.children.allTests()], times = tests.flatMap(test => { const told = test.diagnostic(); return told ? [[told.startTime, told.startTime + told.duration]] : []; });
  return { name: file.moduleId, status: file.ok() ? 'passed' : 'failed', message: file.errors()[0]?.message ?? '',
    startTime: Math.min(...times.map(([from]) => from)), endTime: Math.max(...times.map(([, to]) => to)),
    assertionResults: tests.map(test => ({ fullName: test.fullName, title: test.name, status: test.result().state, duration: test.diagnostic()?.duration, meta: test.meta(),
      failureMessages: (test.result().errors ?? []).map(({ stack, message }) => stack || message) })) };
}

// source: OURS, each row is written as soon as a file begins or ends, so that a run that dies leaves what it had
export default class Rows {
  onTestModuleStart(file) { tell({ begun: file.moduleId }); }
  onTestModuleEnd(file) { tell({ ended: rowOf(file) }); }
}
