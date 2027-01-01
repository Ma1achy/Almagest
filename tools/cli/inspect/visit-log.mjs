import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

const SAID = /^> (.+?) (\d+)ms (.*)$/;
// source: OURS, the scripts of the visits cut a long answer off, and its beginning says how much is late
const CUT_LATE = /"late":\{"count":(\d+).*?"what":\["([^"]*)/;
const ended = line => /^GPU (STOP|LOST|FAILED)\b/.test(line);
function parsed(text) { try { return JSON.parse(text); } catch { return undefined; } }

/** What a visit said before it took a picture: the last answer of each kind since it came to the place. */
export function saidBefore(text, picture) {
  const lines = text.split('\n'), looks = lines.findIndex(line => line.startsWith('look ') && line.includes(basename(picture)));
  if (looks < 0) return undefined;
  let status, late, frame, lost, pixels = [];
  for (const line of lines.slice(0, looks)) {
    const said = SAID.exec(line);
    if (!said) continue;
    const [verb] = said[1].split(' '), answer = parsed(said[3]);
    if (verb === 'go') { status = late = frame = undefined; pixels = []; lost = said[3].startsWith('ERROR') ? said[3].slice(6) : undefined; }
    else if (verb === 'stop' && !answer) { const cut = CUT_LATE.exec(said[3]); late = cut ? { count: Number(cut[1]), what: [cut[2]] } : undefined; }
    else if (!answer) continue;
    else if (verb === 'light-picture') status = answer;
    else if (verb === 'stop') late = answer.late;
    else if (verb === 'frame') frame = answer.numbers;
    else if (verb === 'pixel') { const water = /"waterTriangle":(null|\d+)/.exec(said[3]); if (water) pixels.push({ waterTriangle: parsed(water[1]) }); }
  }
  const light = lines.slice(0, looks).flatMap(line => [...line.matchAll(/\blight-picture\/([a-z][\w-]*)/g)]).at(-1)?.[1];
  return { status, late, frame, pixels, lost, light, endedEarly: lines.slice(looks).find(ended) };
}

export function visitOf(picture) {
  const folder = dirname(picture), takenMs = statSync(picture).mtimeMs, near = 6 * 3600e3;
  for (const name of readdirSync(folder)) {
    if (!name.endsWith('.txt')) continue;
    const file = join(folder, name);
    if (Math.abs(statSync(file).mtimeMs - takenMs) > near) continue;
    const said = saidBefore(readFileSync(file, 'utf8'), picture);
    if (said) return said;
  }
  return undefined;
}
