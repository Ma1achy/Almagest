// Runs a part of the suite to its end though a process of it dies: node tools/measure/suite/deaths/run.mjs ARGUMENTS OF VITEST
// Of the files that were running, the ones that die alone as well count as failed, the others are run on, and result.json holds them all.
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
  const round = async only => {
    writeFileSync(rows, '');
    writeFileSync(leftOut, JSON.stringify([...ended.map(({ name }) => name), ...dead]));
    rmSync(result, { force: true });
    const env = { ...process.env, SUITE_ROWS: rows, SUITE_LEFT_OUT: leftOut, SUITE_ONLY: only ?? '' };
    const { code, text } = await vitest([...args, '--reporter=default', '--reporter=json', '--reporter=' + fileURLToPath(new URL('./rows.mjs', import.meta.url)), '--outputFile.json=' + result], env, cwd);
    const whole = existsSync(result), told = rowsIn(readFileSync(rows, 'utf8'));
    ended.push(...told.ended);
    return { whole, running: told.running, good: whole && (code === 0 || onlyLostTouch(JSON.parse(readFileSync(result, 'utf8')), text)) };
  };
  let good = true, rounds = 0, whole = false;
  while (!whole) {
    const now = await round();
    rounds++; whole = now.whole;
    if (whole) { good &&= now.good; break; }
    if (!now.running.length) { good = false; break; }
    // One process that dies takes those beside it along. Each runs once more by itself, and only what dies alone has died.
    const before = dead.length;
    for (const name of now.running) {
      if (now.running.length > 1) {
        console.log(`A process died while ${relative(cwd, name)} ran beside others; it runs by itself now.`);
        const alone = await round(name);
        if (alone.whole) { good &&= alone.good; continue; }
      }
      dead.push(name);
      console.log(` FAIL  ${relative(cwd, name)} > the process that ran this file died`);
    }
    if (dead.length === before) {
      good = false;
      console.log(`A process died while ${now.running.map(name => relative(cwd, name)).join(', ')} ran together; none dies alone.`);
    }
    if (dead.length >= MOST_DEAD) break;
    console.log(`${ended.length} files had ended; the rest is run now.`);
  }
  if (!whole || rounds > 1 || dead.length) writeFileSync(result, JSON.stringify({ ...reportOf(ended, dead), ...!good && { success: false } }));
  good &&= whole && !dead.length && JSON.parse(readFileSync(result, 'utf8')).success;
  console.log(good ? 'Every test passed.' : `Red stands. ${dead.length} files died by themselves, and ${ended.length} others are in result.json.`);
  return good ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await runPart(process.argv.slice(2));
