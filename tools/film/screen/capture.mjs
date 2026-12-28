import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const here = import.meta.dirname;

export function recorder() {
  const source = join(here, 'recorder.swift'), folder = join(tmpdir(), 'almagest-recorder'), made = join(folder, 'recorder');
  if (existsSync(made) && statSync(made).mtimeMs > statSync(source).mtimeMs) return made;
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'main.swift'), readFileSync(source));
  execFileSync('xcrun', ['swiftc', '-O', '-swift-version', '5', '-suppress-warnings', join(folder, 'main.swift'), '-o', made], { stdio: 'inherit' });
  return made;
}

export function screenState() {
  return JSON.parse(execFileSync(recorder(), ['state'], { encoding: 'utf8' }));
}

export async function startCapture(pid, film, seconds) {
  const child = spawn(recorder(), ['record', String(pid), film, String(seconds)], { stdio: ['ignore', 'pipe', 'inherit'] });
  const told = [];
  let closed = false, failure;
  const ended = new Promise(resolve => {
    child.once('error', error => { failure = error; });
    child.once('close', code => { closed = true; resolve(code); });
  });
  const stop = async () => {
    if (!closed) writeFileSync(film + '.stop', '');
    const code = await ended;
    if (failure || code !== 0) throw failure ?? Error('The recorder exited with ' + code);
    return told;
  };
  await new Promise((yes, no) => {
    createInterface({ input: child.stdout }).on('line', line => {
      try {
        const word = JSON.parse(line);
        told.push(word);
        if (word.recording) yes();
        if (word.failed) failure = Error('The recorder: ' + word.failed);
      } catch (error) {
        failure = error;
        if (!closed) child.kill('SIGTERM');
      }
    });
    void ended.then(() => no(failure ?? Error('The recorder ended before it began')));
  });
  return { stop, ended, closed: () => closed };
}
