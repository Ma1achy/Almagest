// Runs a part of the suite to its end though a process of it dies: node tools/measure/suite/deaths/run.mjs ARGUMENTS OF VITEST
// The file that was running is told and counts as failed, the others are run on, and result.json holds them all.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// source: OURS, a part in which more files die than this has one cause, and its hour is better spent on the others
const MOST_DEAD = 4;
const DIED = 'The process that ran this file died before it had ended; its last words are in the log';

export function rowsIn(text) {
  const rows = text.split('\n').filter(Boolean).map(line => JSON.parse(line)), ended = rows.flatMap(row => row.ended ?? []), names = new Set(ended.map(({ name }) => name));
  return { ended, running: [...new Set(rows.flatMap(row => row.begun ?? []))].filter(name => !names.has(name)) };
}

export function reportOf(ended, dead) {
  const tests = ended.flatMap(file => file.assertionResults), count = status => tests.filter(test => test.status === status).length;
  const testResults = [...ended, ...dead.map(name => ({ name, status: 'failed', message: DIED, assertionResults: [] }))], failed = testResults.filter(({ status }) => status !== 'passed').length;
  return { numTotalTests: tests.length, numPassedTests: count('passed'), numFailedTests: count('failed'), numFailedTestSuites: failed, success: !failed && tests.length > 0, testResults };
}

export function onlyLostTouch({ success }, text) {
  const caught = Number(/Vitest caught (\d+) unhandled error/.exec(text)?.[1] ?? 0), lost = text.match(/Timeout calling .onTaskUpdate/g)?.length ?? 0;
  return success && caught > 0 && caught === lost;
}

const VITEST = join(dirname(createRequire(import.meta.url).resolve('vitest/package.json')), 'vitest.mjs');
const plain = text => text.replaceAll(new RegExp(String.fromCharCode(27) + '\\[[0-9;]*m', 'g'), '');
function vitest(args, env, cwd) {
  const child = spawn(process.execPath, [VITEST, 'run', ...args], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] }), said = [];
  for (const [from, to] of [[child.stdout, process.stdout], [child.stderr, process.stderr]]) from.on('data', part => { said.push(part); to.write(part); });
  return new Promise((done, fail) => { child.on('error', fail); child.on('close', code => { done({ code, text: plain(Buffer.concat(said).toString()) }); }); });
}

export async function runPart(args, cwd = process.cwd()) {
  const result = join(cwd, 'result.json'), rows = join(cwd, 'rows.jsonl'), leftOut = join(cwd, 'left-out.json'), ended = [], dead = [];
  const env = { ...process.env, SUITE_ROWS: rows, SUITE_LEFT_OUT: leftOut };
  for (;;) {
    writeFileSync(rows, '');
    writeFileSync(leftOut, JSON.stringify([...ended.map(({ name }) => name), ...dead]));
    rmSync(result, { force: true });
    const { code, text } = await vitest([...args, '--reporter=default', '--reporter=json', '--reporter=' + fileURLToPath(new URL('./rows.mjs', import.meta.url)), '--outputFile.json=' + result], env, cwd);
    const whole = existsSync(result), round = rowsIn(readFileSync(rows, 'utf8'));
    if (whole && !dead.length) {
      const good = code === 0 || onlyLostTouch(JSON.parse(readFileSync(result, 'utf8')), text);
      console.log(good ? 'Every test passed.' : 'Red stands.');
      return good ? 0 : 1;
    }
    ended.push(...round.ended);
    dead.push(...round.running);
    for (const name of round.running) console.log(` FAIL  ${relative(cwd, name)} > the process that ran this file died`);
    if (whole || !round.running.length || dead.length >= MOST_DEAD) break;
    console.log(`A process died. ${ended.length} files had ended; the rest is run now.`);
  }
  writeFileSync(result, JSON.stringify(reportOf(ended, dead)));
  console.log(`${dead.length} files died, and ${ended.length} others are in result.json.`);
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await runPart(process.argv.slice(2));
