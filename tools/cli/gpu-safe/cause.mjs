import { availableParallelism, freemem, loadavg, totalmem } from 'node:os';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const machineNow = () => ({ load: loadavg()[0], cores: availableParallelism(), freeShare: freemem() / totalmem() });

const run = (command, ...args) => spawnSync(command, args, { encoding: 'utf8', timeout: 1000 }).stdout ?? '';
export function machineAtStart() {
  const { load, cores, freeShare } = machineNow(), swap = /used = ([\d.]+)M/.exec(run('sysctl', '-n', 'vm.swapusage'))?.[1], outs = /Pageouts:\s+(\d+)/.exec(run('vm_stat'))?.[1];
  return { load: Number(load.toFixed(1)), cores, freeShare: Number(freeShare.toFixed(2)), swapMB: swap === undefined ? null : Math.round(Number(swap)), pageouts: outs === undefined ? null : Number(outs) };
}

// source: paced.js, the words of its pieces that draw and reckon nothing
const EMPTY = /^(copy(Buffer|Texture)To(Buffer|Texture)|clearBuffer|resolveQuerySet|render nothing)\b/;
const number = (text, at) => { const found = at.exec(text); return found ? Number(found[1]) : undefined; };

export function causeOf({ pass = '', why = '', chip = '' }, machine) {
  const all = `${why}; ${chip}`, limit = number(all, /limit (\d+)/) ?? 100, wall = number(all, /took (\d+) ms/) ?? number(all, /ms of ([\d.]+) on the wall/) ?? number(all, /(\d+) ms on the wall/);
  const own = number(all, /: ([\d.]+) ms of [\d.]+ on the wall/) ?? number(all, /took (\d+) ms on the chip/), empty = number(all, /empty (?:one|submission) (?:took|takes) (\d+) ms/);
  const crowd = machine && `The load is ${machine.load.toFixed(0)} on ${machine.cores} cores, ${Math.round(100 * machine.freeShare)}% of the memory is free`;
  const told = (cause, says) => ({ cause, says: [says, ...crowd ? [crowd] : []].join('. ') }), piece = pass || 'the piece';
  if (/device (is |was )?lost|page crashed|GPU Hang/i.test(all)) return told('lost', 'The device or the page was lost, which this does not explain');
  if (own !== undefined) return own > limit ? told('work', `Dear work: ${piece} held the chip for ${own} ms by the clock of the chip, the limit is ${limit}`)
    : told('machine', `A stall of the machine: ${piece} took ${own} ms on the chip and ${wall} on the wall`);
  if (empty !== undefined && wall !== undefined && empty > wall / 2) return told('machine', `A stall of the machine: an empty piece beside it took ${empty} ms, this one ${wall}`);
  const task = number(all, /own thread was in one task for (\d+) of these/);
  if (task !== undefined && wall !== undefined && task > wall / 2) return told('page', `A task of the page: ${piece} was heard of only after ${wall} ms, and the page's own thread was in one task for ${task} of them. Whether it worked or waited for a core is not known`);
  if (EMPTY.test(pass)) return told('likely machine', `Most likely a stall of the machine: ${pass} draws and reckons nothing, yet took ${wall} ms on the wall. It has no clock of the chip`);
  return told('not known', `Not known: ${piece} took ${wall ?? '?'} ms on the wall and has no clock of the chip`);
}

const LINE = /GPU (STOP|STALL) (20\S+Z) (.*)/;
export function causesIn(log) {
  const seen = new Set(), rows = [];
  for (const line of log.split('\n')) {
    const [, kind, utc, text] = LINE.exec(line) ?? [];
    if (!kind || seen.has(kind + utc)) continue;
    seen.add(kind + utc);
    const job = text.lastIndexOf('}, '), rest = job < 0 ? text.slice(text.indexOf(', ') + 2) : text.slice(job + 3), at = rest.search(/: (?=a |chip |\d|device|the page|took|not |stamp)/);
    if (at < 0) continue;
    rows.push({ kind, utc, pass: rest.slice(0, at), clocked: /chip began/.test(rest.slice(at)), ...causeOf({ pass: rest.slice(0, at), why: rest.slice(at + 2) }) });
  }
  return rows;
}

// Whether the chip's own clock could speak for a piece: without it a stall and dear work look the same to the guard.
export function perDay(rows) {
  const days = new Map();
  for (const { kind, utc, cause, clocked } of rows) {
    const day = days.get(utc.slice(0, 10)) ?? { day: utc.slice(0, 10), stops: 0, work: 0, page: 0, stall: 0, other: 0, stopsWithoutClock: 0, stallsPassed: 0 };
    days.set(day.day, day);
    if (kind === 'STALL') { day.stallsPassed++; continue; }
    day.stops++;
    if (!clocked) day.stopsWithoutClock++;
    day[cause === 'work' ? 'work' : cause === 'page' ? 'page' : cause.endsWith('machine') ? 'stall' : 'other']++;
  }
  return [...days.values()].sort((a, b) => a.day < b.day ? -1 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const found = process.argv.slice(2).flatMap(file => causesIn(readFileSync(file, 'utf8'))), rows = [...new Map(found.map(row => [row.kind + row.utc, row])).values()];
  for (const { kind, utc, says } of rows) console.log(`${kind} ${utc} ${says}`);
  const count = cause => rows.filter(row => row.kind === 'STOP' && row.cause === cause).length;
  console.log(`${count('work')} stops by dear work, ${count('machine')} by a stall, ${count('likely machine')} most likely by a stall, ${count('lost')} losses, ${count('not known')} not known; ${rows.filter(row => row.kind === 'STALL').length} stalls that stopped nothing`);
  for (const { day, stops, work, page, stall, other, stopsWithoutClock, stallsPassed } of perDay(rows)) console.log(`${day}: ${stops} stops, ${work} by dear work, ${page} by a task of the page, ${stall} by a stall for certain or most likely, ${other} other. ${stopsWithoutClock} of the ${stops} fell on a piece without a clock of the chip. ${stallsPassed} stalls stopped nothing, for the clock of the chip spoke for them`);
}
