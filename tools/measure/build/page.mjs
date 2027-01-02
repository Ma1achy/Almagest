import { spawn } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { attempt, failed, succeeded } from '../../../src/core/result.ts';

export const DEFAULT_TOP_COUNT = 20;
const KIBIBYTE_BYTES = 1024;
const MEBIBYTE_BYTES = 1024 * 1024;
const MEGABYTE_BYTES = 1_000_000;

export function timeInvocation(command, platform = process.platform) {
  if (!Array.isArray(command) || command.length === 0) return failed({ kind: 'empty-command' });
  if (platform === 'linux') return succeeded({ executable: '/usr/bin/time', args: ['-v', ...command] });
  if (platform === 'darwin') return succeeded({ executable: '/usr/bin/time', args: ['-l', ...command] });
  return failed({ kind: 'unsupported-platform', platform });
}

export function parsePeakMemoryBytes(stderrText, platform = process.platform) {
  if (platform === 'linux') {
    const match = /Maximum resident set size \(kbytes\):\s*(\d+)/i.exec(stderrText);
    return match ? succeeded(Number(match[1]) * KIBIBYTE_BYTES) : failed({ kind: 'missing-peak-memory', platform });
  }
  if (platform === 'darwin') {
    const match = /^\s*(\d+)\s+maximum resident set size\b/im.exec(stderrText);
    return match ? succeeded(Number(match[1])) : failed({ kind: 'missing-peak-memory', platform });
  }
  return failed({ kind: 'unsupported-platform', platform });
}

export function largestBuiltFiles(outDirectory, limit = DEFAULT_TOP_COUNT) {
  const root = resolve(outDirectory);
  if (!existsSync(root)) return failed({ kind: 'missing-output', outDirectory });
  return attempt(() => {
    const entries = [];
    let totalBytes = 0;
    for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const fullPath = join(entry.parentPath, entry.name);
      const bytes = statSync(fullPath).size;
      totalBytes += bytes;
      entries.push({ path: relative(root, fullPath).split(sep).join('/'), bytes });
    }
    entries.sort((left, right) => right.bytes - left.bytes || (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));
    return { files: entries.slice(0, limit), totalBytes, fileCount: entries.length };
  }, cause => ({ kind: 'read-failed', outDirectory, message: String(cause) }));
}

function formatByteSize(bytes) {
  if (bytes >= MEBIBYTE_BYTES) return `${(bytes / MEBIBYTE_BYTES).toFixed(2)} MiB`;
  if (bytes >= KIBIBYTE_BYTES) return `${(bytes / KIBIBYTE_BYTES).toFixed(2)} KiB`;
  return `${bytes} B`;
}

export function formatBuildSummary({ peakMemoryBytes, files, totalBytes, fileCount }) {
  const lines = [
    peakMemoryBytes === null
      ? 'Peak memory: unavailable'
      : `Peak memory: ${(peakMemoryBytes / MEBIBYTE_BYTES).toFixed(1)} MiB (${(peakMemoryBytes / MEGABYTE_BYTES).toFixed(1)} MB, ${peakMemoryBytes} bytes)`,
    `Built output: ${fileCount} files, ${formatByteSize(totalBytes)} (${totalBytes} bytes)`,
    `Largest ${files.length} built files:`,
  ];
  files.forEach((file, index) => {
    const rank = String(index + 1).padStart(2, ' ');
    const size = formatByteSize(file.bytes).padStart(11, ' ');
    lines.push(`  ${rank}. ${size}  ${file.path}`);
  });
  return lines.join('\n');
}

export async function measurePageBuild({
  command = [process.execPath, 'node_modules/vite/bin/vite.js', 'build'],
  outDirectory = 'dist',
  platform = process.platform,
  env = process.env,
  cwd = process.cwd(),
  limit = DEFAULT_TOP_COUNT,
  echo = true,
} = {}) {
  const invocation = timeInvocation(command, platform);
  if (!invocation.ok) return invocation;
  const { executable, args } = invocation.value;
  const runResult = await new Promise(done => {
    let stderrText = '';
    const child = spawn(executable, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', chunk => {
      if (echo) process.stdout.write(chunk);
    });
    child.stderr.on('data', chunk => {
      const text = chunk.toString('utf8');
      stderrText += text;
      if (echo) process.stderr.write(chunk);
    });
    child.on('error', error => {
      done(failed({ kind: 'spawn-failed', executable, message: error.message }));
    });
    child.on('close', (exitCode, signal) => {
      done(succeeded({ exitCode, signal, stderrText }));
    });
  });
  if (!runResult.ok) return runResult;
  const { exitCode, signal, stderrText } = runResult.value;
  const peak = parsePeakMemoryBytes(stderrText, platform);
  if (exitCode !== 0) {
    return failed({
      kind: 'build-failed',
      exitCode,
      signal,
      peakMemoryBytes: peak.ok ? peak.value : null,
    });
  }
  if (!peak.ok) return peak;
  const listed = largestBuiltFiles(resolve(cwd, outDirectory), limit);
  if (!listed.ok) return listed;
  return succeeded({ peakMemoryBytes: peak.value, ...listed.value });
}

function parseCliArgs(argv) {
  let outDirectory = 'dist';
  let limit = DEFAULT_TOP_COUNT;
  let command;
  for (let index = 0; index < argv.length; index++) {
    const token = argv[index];
    if (token === '--') {
      command = argv.slice(index + 1);
      break;
    }
    if (token === '--out' && argv[index + 1]) {
      outDirectory = argv[++index];
    } else if (token === '--top' && argv[index + 1]) {
      limit = Number(argv[++index]);
    } else {
      return failed({ kind: 'usage', message: `Unknown argument: ${token}` });
    }
  }
  if (!Number.isInteger(limit) || limit < 1) {
    return failed({ kind: 'usage', message: '--top must be a positive integer' });
  }
  return succeeded({ outDirectory, limit, command });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const parsed = parseCliArgs(process.argv.slice(2));
  if (!parsed.ok) {
    console.error(parsed.error.message);
    process.exitCode = 2;
  } else {
    const measured = await measurePageBuild({
      outDirectory: parsed.value.outDirectory,
      limit: parsed.value.limit,
      ...parsed.value.command ? { command: parsed.value.command } : {},
    });
    if (measured.ok) {
      console.log(formatBuildSummary(measured.value));
    } else {
      if (measured.error.kind === 'build-failed' && measured.error.peakMemoryBytes !== null) {
        console.error(
          `Build failed (exit ${measured.error.exitCode ?? measured.error.signal}); peak memory: ${(measured.error.peakMemoryBytes / MEBIBYTE_BYTES).toFixed(1)} MiB (${measured.error.peakMemoryBytes} bytes)`,
        );
      } else {
        console.error('Could not measure page build:', measured.error);
      }
      process.exitCode = measured.error.kind === 'build-failed' && measured.error.exitCode ? measured.error.exitCode : 1;
    }
  }
}
