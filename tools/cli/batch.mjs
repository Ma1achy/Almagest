import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, usage, wordsOf } from '../../src/ui/verbs.mjs';
import { softwareDriver } from './browser/soft-browser.mjs';
import { findShot } from './session/shots.mjs';

export const MAX_PARALLEL_VIEWS = 16;
export const VIEW_TIMEOUT_MINUTES = 50;
// source: OURS, leaves 5 min inside the 50-minute workflow job cap for setup, why-late and artifact upload
export const MAX_VIEW_WAIT_S = 2700;
export const DEFAULT_VIEW_SIZE = '480x300';
export const DEFAULT_VIEW_WAIT_S = 2400;

const SIZE_PATTERN = /^[1-9]\d{0,4}x[1-9]\d{0,4}$/;
const PICTURE_PATTERN = /^[A-Za-z0-9._-]+\.png$/i;

const slugOf = place => place.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'view';

export function filmPath(entries) {
  if (!Array.isArray(entries) || !entries.length) usage('Give a non-empty JSON array of commands');
  return entries.map(item => {
    if (Array.isArray(item) && !item.length) usage('Give a command in each frame');
    return [item].flat().map(line=>{
      if (typeof line !== 'string') usage('Use a command string or an array of commands per frame');
      const request = parse(wordsOf(line));
      if (!['goto','go','tp','time','speed','seed','view','debug','turn','lens','orbit','walk','set'].includes(request.name)
          || ['session','scene','on'].some(key=>request.flags[key])) usage('Use camera, time or settings commands inside a film');
      return request;
    });
  });
}

export function softwareCommands(entries) {
  if (!Array.isArray(entries) || !entries.length) usage('Supply a JSON list of command argument arrays');
  const outputs = new Map();
  return entries.map((args,i)=>{
    if (!Array.isArray(args) || args.some(x=>typeof x!=='string')) usage('Use one argument array per command');
    const {name,flags,args:words} = parse(args);
    if (['open','close'].includes(name) || flags.session || flags.on && flags.on !== 'soft') usage('Use one-shot software commands');
    const out = flags.out;
    delete flags.soft;
    flags.on = 'soft';
    if (name === 'compare' || name === 'gen' && words[0]==='diff')
      for (const [j,file] of words.entries()) if (outputs.has(file)) words[j] = outputs.get(file);
    let ext;
    if (['look','film'].includes(name) || name === 'gen' && words[0]==='map' && words[1] ||
        name === 'compare' && words.every(w=>/\.png$/i.test(w))) ext = 'png';
    if (name === 'profile') ext = words[0] === 'cpu' ? 'cpuprofile' : 'json';
    if (name === 'export') ext = 'txt';
    if (ext || out) flags.out = 'pictures/'+i+'-'+(out ? basename(out) : name+'.'+ext);
    if (out) outputs.set(out,flags.out);
    return [name,...words,...Object.entries(flags).flatMap(([key,value])=>value===true ? ['--'+key] : ['--'+key,value])];
  });
}

/** Turns a parsed look.json list (array of views or `{ driver?, views }`) into matrix jobs, returning a named fault on invalid input. */
export function lookJobs(input, { driver: overrideDriver, shots = findShot } = {}) {
  const isObject = input && typeof input === 'object' && !Array.isArray(input);
  const rawViews = Array.isArray(input) ? input : isObject ? input.views : null;
  if (!Array.isArray(rawViews) || !rawViews.length) {
    return { ok: false, error: { kind: 'invalid-look-list', message: 'Give a non-empty JSON array of views, or { views: [...] } in look.json' } };
  }
  const resolvedListDriver = softwareDriver(overrideDriver || (isObject ? input.driver : undefined) || 'lavapipe', {});
  if (!resolvedListDriver.ok) return resolvedListDriver;
  const listDriver = resolvedListDriver.value;
  const jobs = [], seenNames = new Set(), seenPictures = new Set();
  for (let i = 0; i < rawViews.length; i++) {
    const entry = rawViews[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return { ok: false, error: { kind: 'invalid-view', index: i, message: `View #${i} must be an object with place, size, seconds and picture` } };
    }
    const place = typeof entry.place === 'string' ? entry.place.trim() : '';
    if (!place) {
      return { ok: false, error: { kind: 'invalid-view', index: i, message: `View #${i} must have a non-empty string place` } };
    }
    const shot = shots?.(place);
    if (shot && !shot.address) {
      return { ok: false, error: { kind: 'unresolved-shot', index: i, place, reason: shot.reason ?? 'no address', message: `Shot '${place}' has no address: ${shot.reason ?? 'unresolved'}` } };
    }
    const size = entry.size === undefined ? DEFAULT_VIEW_SIZE : String(entry.size).trim();
    if (!SIZE_PATTERN.test(size)) {
      return { ok: false, error: { kind: 'invalid-view', index: i, place, message: `View '${place}' has invalid size '${size}'. Use WIDTHxHEIGHT in pixels` } };
    }
    const seconds = entry.seconds === undefined ? DEFAULT_VIEW_WAIT_S : Number(entry.seconds);
    if (!Number.isFinite(seconds) || seconds <= 0 || seconds > MAX_VIEW_WAIT_S) {
      return { ok: false, error: { kind: 'invalid-view', index: i, place, message: `View '${place}' must wait between 1 and ${MAX_VIEW_WAIT_S} seconds (inside the ${VIEW_TIMEOUT_MINUTES}-minute job limit)` } };
    }
    const picture = entry.picture === undefined ? `${slugOf(place)}.png` : String(entry.picture).trim();
    if (basename(picture) !== picture || !PICTURE_PATTERN.test(picture)) {
      return { ok: false, error: { kind: 'invalid-view', index: i, place, message: `View '${place}' has invalid picture filename '${picture}'. Use a plain .png name` } };
    }
    const name = picture.replace(/\.png$/i, '');
    if (seenPictures.has(picture.toLowerCase()) || seenNames.has(name.toLowerCase())) {
      return { ok: false, error: { kind: 'duplicate-picture', index: i, place, picture, name, message: `Duplicate picture name '${picture}' in look.json` } };
    }
    seenPictures.add(picture.toLowerCase());
    seenNames.add(name.toLowerCase());
    const chosenDriver = overrideDriver ? { ok: true, value: listDriver } : softwareDriver(entry.driver ?? listDriver, {});
    if (!chosenDriver.ok) return chosenDriver;
    jobs.push({ name, place, size, seconds: Math.round(seconds), picture, driver: chosenDriver.value });
  }
  return { ok: true, value: { driver: listDriver, maxParallel: MAX_PARALLEL_VIEWS, timeoutMinutes: VIEW_TIMEOUT_MINUTES, jobs } };
}

/** Reads `look.json` (or `VIEWS` JSON override) and plans matrix jobs. */
export function planLookJobs({ file = 'look.json', viewsJson = process.env.VIEWS, driver = process.env.DRIVER, shots = findShot } = {}) {
  let raw = typeof viewsJson === 'string' && viewsJson.trim() ? viewsJson : '';
  if (!raw) {
    if (!existsSync(file)) return { ok: false, error: { kind: 'missing-look-file', file, message: `Missing view list file ${file}` } };
    raw = readFileSync(file, 'utf8');
  }
  let parsed;
  try { parsed = JSON.parse(raw); }
  catch (cause) { return { ok: false, error: { kind: 'invalid-json', message: `Could not parse view list JSON: ${cause instanceof Error ? cause.message : String(cause)}` } }; }
  return lookJobs(parsed, { driver: typeof driver === 'string' && driver.trim() ? driver.trim() : undefined, shots });
}

export function runSoftware() {
  const source = process.env.COMMANDS || (existsSync('look.json') && readFileSync('look.json','utf8')) || '[["look","spiral","--size","256x256"]]';
  mkdirSync('pictures',{recursive:true});
  for (const args of softwareCommands(JSON.parse(source))) {
    const call = spawnSync('nice',['-n','10',process.execPath,'tools/cli/almagest.mjs',...args],
      {encoding:'utf8',timeout:300000,maxBuffer:64*1024*1024});
    appendFileSync('pictures/answers.jsonl',call.stdout || JSON.stringify({ok:false,asked:args,error:String(call.error ?? call.signal)})+'\n');
    if (call.status!==0) { console.error(call.stderr); process.exitCode=1; }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv[2] === 'plan') {
  const planned = planLookJobs();
  if (!planned.ok) {
    console.error(`${planned.error.kind}: ${planned.error.message}`);
    process.exit(1);
  }
  const { driver, maxParallel, timeoutMinutes, jobs } = planned.value;
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `matrix=${JSON.stringify(jobs)}\ndriver=${driver}\n`);
  }
  process.stdout.write(JSON.stringify({ ok: true, driver, maxParallel, timeoutMinutes, count: jobs.length, jobs }) + '\n');
}
