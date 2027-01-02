import { pathToFileURL } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';
import { plugs } from '../../../src/session/plug/for-tools.mjs';
import { verbs, wordsOf } from '../../../src/ui/verbs.mjs';
import { changedShare, decodePngBuffer, SEEN_SHARE } from '../png.mjs';
import { mcp, left } from '../mcp.mjs';
import { readyToRecord } from './screen-record.mjs';
import { verbVisit } from './verb-visit.mjs';
import { effects } from './verb-effects.mjs';

const ALIKE = new Map(plugs.flatMap(plug => (plug.views ?? []).filter(view => view.alike).map(view => [view.order !== undefined ? view.id : `${plug.id}/${view.id}`, view.alike])));
const first = 'mcp help open state status where seed time speed debug fps turn lens tp set orbit read check frame lod views view what pixel shader plugs doctor why-late spikes until dump hunt sheet stop passes step buffer texture run look profile watch stats diff compare';
const last = 'gate inspect capture replay go near happenings belts water weather climate minerals life change changes undo redo walk page see hand faults stamp film record export copy clear close';
const overrides = {
  time: 'time step 1', view: 'view patches', what: 'what 160 120', pixel: 'pixel 160 120 --why', until: 'until late>=0 --within 1',
  dump: 'dump web --grid 3 --fields density --as png', hunt: 'hunt edge --budget 1 --n 1',
  // source: seed 1, the first turning world with forests and more than five bodies beside it, outward from the galaxy's middle
  // source: the same world, by its address
  go: 'go UnS 4P6B EHH4-KV-A1-Y --arrive', sound: 'sound list', survey: 'survey systems --n 2', watch: 'watch --n 10',
  replay: 'replay capture-meadow 160 120',
  look: 'look', see: 'see', close: 'close', record: 'record --seconds 2',
};
const wholePage = ['mcp','open','stamp','see','hand','faults','close'];

export const EXAMPLE_SKIPS = {
  'open:bareExample': 'everyVerb opens one shared visit with the requested --on device, seed and settings',
  'open:photographExample': 'everyVerb opens one shared visit with the requested --on device, seed and settings',
  'close:bareExample': 'MCP close takes no --session flag because each server holds one visit',
  'film:bareExample': 'path.json is a placeholder local file; everyVerb passes an inline JSON path and --strip',
  'look:bareExample': 'MCP assigns output files on the server instead of --out; covered by look',
  'sheet:bareExample': 'MCP assigns output files on the server instead of --out; covered by sheet with the session dump PNG',
  'see:bareExample': 'MCP sets --page at open instead of on do; covered by see in whole-page mode',
  'see:photographExample': 'MCP sets --page at open and assigns output files on the server; covered by see in whole-page mode',
  'record:bareExample': '5 s capture requires --on screen with explicit --owner-agreed consent; everyVerb runs --seconds 2 when consented',
  'hunt:bareExample': 'multi-seed hunt (--seeds 1:2 --n 2) exceeds the quick sweep budget; covered by hunt edge --budget 1 --n 1',
  'until:bareExample': 'waits up to 30 s for all background makers to settle; covered by until late>=0 --within 1',
  'survey:photographExample': '500-world survey exceeds the quick sweep budget; covered by survey systems --n 2 and --n 5',
};

const EXTRA_PHASES = {
  'buffer:photographExample': 'held',
  'texture:photographExample': 'held',
  'compare:photographExample': 'after-dump',
  'sheet:photographExample': 'after-dump',
  'view:photographExample': 'after-go',
  'lod:photographExample': 'after-go',
  'happenings:photographExample': 'after-go',
  'physics:photographExample': 'after-go',
  'near:photographExample': 'after-go',
  'go:bareExample': 'before-close',
};

function mcpWordsForExample(name, rawWords) {
  const out = [];
  for (let i = 0; i < rawWords.length; i++) {
    if (rawWords[i] === '--out' && rawWords[i + 1]) {
      if (name === 'texture' && rawWords[i + 1].endsWith('.f32')) out.push('--format', 'f32');
      i++;
      continue;
    }
    out.push(rawWords[i]);
  }
  return out;
}

export function extraExamples(on, page) {
  if (page) return [];
  const primary = new Map(examples(on, page).map(words => [words[0], words.join(' ')]));
  const extras = [];
  for (const card of verbs) {
    const pairs = [
      ['bareExample', card.bareExample],
      ...card.example !== card.bareExample ? [['photographExample', card.example]] : [],
    ];
    for (const [kind, text] of pairs) {
      if (!text) continue;
      const key = `${card.name}:${kind}`;
      if (Object.hasOwn(EXAMPLE_SKIPS, key)) continue;
      const rawWords = wordsOf(text);
      if (primary.get(card.name) === rawWords.join(' ')) continue;
      extras.push({
        verb: card.name,
        kind,
        advertised: text,
        words: mcpWordsForExample(card.name, rawWords),
        phase: EXTRA_PHASES[key] ?? 'early',
      });
    }
  }
  return extras;
}

export function examples(on, page) {
  const byName = new Map(verbs.map(v => [v.name, v]));
  const order = new Set([...first.split(' '), ...byName.keys()]);
  for (const name of last.split(' ')) { order.delete(name); order.add(name); }
  const asked = page ? wholePage : [...order];
  return asked.filter(name => byName.has(name)).map(name => {
    const card = byName.get(name);
    if (name === 'film') return [name, '["time step 1","turn 20 -10"]', '--strip'];
    if (name === 'open') return [name, '--on', on, '--seed', '1', '--change', 'imagined=1,peoples=1,laid-records.realSky=1', ...page || on === 'screen' || on === 'soft' ? ['--page',page ?? 'bare?stamp=1',...on === 'soft' ? ['--size','480x300'] : []] : ['--size','320x240']];
    return wordsOf(overrides[name] ?? card.bareExample ?? card.example);
  });
}

// source: OURS, twice the longest answer seen on the chip, the proof of the seam with 60 s
const ANSWER_MS = 120_000;
async function inTime(work, words) {
  const own = words.indexOf('--within'), mostMs = own < 0 ? ANSWER_MS : Number(words[own+1])*1000 + ANSWER_MS;
  const late = new AbortController();
  try {
    return await Promise.race([work, wait(mostMs, undefined, { signal: late.signal }).then(() => ({ holds: false, effect: `No answer in ${mostMs / 1000} s` }))]);
  } finally { late.abort(); }
}

async function checkFile(visit, data, context) {
  const file = data?.image?.file ?? data?.artifact?.file ?? data?.files?.movie ?? data?.file;
  if (!file) return;
  const result = await visit.bytes(file, true);
  if (!result.ok) return result.error;
  const bytes = result.value;
  context.png = bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')) && bytes.length > 24 &&
    bytes.readUInt32BE(16) > 0 && bytes.readUInt32BE(20) > 0;
  context.html = /<html|<!doctype html/i.test(bytes.toString()) && bytes.includes('data:image/png;base64,');
  if (data.files?.movie) {
    context.movie = ['ftyp','moov','wide','mdat'].includes(bytes.toString('ascii',4,8));
    for (const part of ['times','clock','check']) {
      const piece = await visit.bytes(data.files[part]);
      if (!piece.ok) return piece.error;
      const text = piece.value.toString().trim();
      if (part === 'times') {
        const times = text.split('\n').map(line => JSON.parse(line));
        context.movie &&= times.length === data.frames && times.every((t,i) => t.taken && Number.isFinite(t.shown) && (!i || t.shown > times[i-1].shown));
      } else if (part === 'clock') context.movie &&= JSON.parse(text).rows.length > 0;
      else context.movie &&= JSON.parse(text).film_pictures === data.frames;
    }
  }
}

async function trial(visit, words, context) {
  const [name, ...args] = words;
  const { call, run, unpack } = visit;
  const fail = error => ({ holds: false, effect: error });
  const read = async (verb, ...args) => {
    const reply = await unpack(await run(verb,args));
    if (!reply.ok) throw Error(reply.error);
    return reply.data;
  };
  if (name === 'record' && !(context.on === 'screen' && context.consent)) return fail('Skipped. Requires screen and --owner-agreed');
  if (name === 'film' && !['soft','chip'].includes(context.on)) return fail('Skipped. A film needs software or the chip');
  if (name === 'beside' && context.on === 'twin') return fail('Skipped. Album pixels need software or the chip');
  if (name === 'hunt' || name === 'find') context.from = await read('where');
  const cameraBefore = name === 'camera' ? await read('camera', 'read') : undefined;
  if (name === 'undo' || name === 'redo') context.wasChanged = (await read('changes')).changes.some(c => c.body === 'A' && c.value === 'Home');
  if (name === 'gate') await read('view', 'none');
  let reply;
  switch (name) {
    case 'mcp': reply = await visit.start(); break;
    case 'open': reply = await call('open', Object.fromEntries(args.flatMap((v,i) => i % 2 ? [] : [[v.slice(2),args[i+1]]]))); break;
    case 'close': reply = await call('close'); break;
    case 'help': reply = await call('help', {verb:args[0]}); break;
    case 'look': reply = await call('look',{args}); break;
    case 'late': {
      const started = await run('late', ['start']);
      if (!started.ok) return fail(started.error);
      try { await read('where'); }
      finally { reply = await run('late', ['stop', '--full']); }
      break;
    }
    case 'beside': {
      const before = await read('picture', 'take'), after = await read('picture', 'take');
      reply = await run(name, [args[0], '--old', String(before.id), '--new', String(after.id)]);
      break;
    }
    case 'replay': reply = await run(name, [context.captureFolder ?? args[0], ...args.slice(1)]); break;
    default: reply = await run(name,args);
  }
  if (!reply.ok) return fail(left[name] && name === 'copy' ? left[name] : reply.error ?? 'MCP rejected the request');
  if (name === 'film') {
    const job = reply.data.job;
    while (reply.ok && ['starting','running','queued'].includes(reply.data.state)) {
      await wait(250);
      reply = await call('job', {id:job});
    }
  }
  const saved = await unpack(reply);
  if (!saved.ok) return fail(saved.error);
  const { data, units } = saved;
  const observed = { ...context, units, args, cameraBefore };
  if (['look','see','record','film','profile','sheet','dump'].includes(name)) {
    const fault = await checkFile(visit, data, observed);
    if (fault) return fail(fault);
  }
  switch (name) {
    case 'open': context.width = observed.width = await read('read','camera.widthPx'); break;
    case 'capture': context.captureFolder = data.folder; break;
    case 'timeline': observed.timeline = await read('timeline'); break;
    case 'time': observed.seconds = (await read('time')).seconds; break;
    case 'camera': observed.camera = await read('camera', 'read'); break;
    case 'turn': case 'lens': case 'tp': case 'orbit': case 'set': case 'go': observed.pose = await read('where'); break;
    case 'hand': observed.debug = await read('debug'); break;
    case 'view': observed.view = (await read('view')).view; break;
    case 'overlay': observed.overlays = (await read('overlays')).overlays; break;
    case 'hunt': case 'find': observed.to = await read('where'); break;
    case 'step': observed.cursor = (await read('passes')).cursor; break;
    case 'stop': case 'run': observed.held = (await read('state')).held; break;
    case 'change': case 'undo': case 'redo': observed.history = await read('changes'); break;
    case 'close': observed.refused = (await run('state',[])).ok === false; break;
    case 'dump': {
      context.image = data.image?.file;
      context.numbers = data.numbers?.file;
      context.otherNumbers = (await run('dump', args.map(word => word === '3' ? '4' : word))).data?.numbers?.file;
      if (!observed.png || !context.numbers) return fail('Missing image or field numbers');
      const numbers = await visit.bytes(context.numbers);
      if (!numbers.ok) return fail(numbers.error);
      return judged(name, JSON.parse(numbers.value.toString()), observed);
    }
    case 'shader': context.catalogue = saved.saved; break;
    case 'watch': {
      context.before = saved.saved;
      context.after = (await run('watch',args)).data?.artifact?.file;
      break;
    }
  }
  return judged(name, data, observed);
}

export function judged(name, data, observed) {
  if (!effects[name]) return { holds: false, effect: 'Add an effect check for ' + name };
  const seen = effects[name](data, observed);
  return typeof seen === 'string' && seen ? { holds: true, effect: seen } :
    { holds: false, effect: 'Expected effect missing for ' + name };
}

function geometryDiffers(now, base) {
  return (now.host?.marks ?? 0) !== (base.host?.marks ?? 0)
    || (now.host?.lines ?? 0) !== (base.host?.lines ?? 0)
    || (now.host?.triangles ?? 0) !== (base.host?.triangles ?? 0)
    || (now.host?.letters ?? 0) !== (base.host?.letters ?? 0)
    || (now.numbers?.patches ?? 0) !== (base.numbers?.patches ?? 0);
}

export async function proveViews(visit, { on }, onlyIds) {
  const { run, unpack } = visit, draws = on !== 'twin';
  const read = async (verb, ...args) => {
    const reply = await unpack(await run(verb, args));
    if (!reply.ok) throw Error(reply.error);
    return reply.data;
  };
  const picture = async () => {
    const reply = await unpack(await visit.call('look', { args: [] }));
    if (!reply.ok) throw Error(reply.error);
    const bytes = await visit.bytes(reply.data.artifact.file);
    if (!bytes.ok) throw Error(bytes.error);
    return decodePngBuffer(bytes.value, 'view');
  };
  const listed = onlyIds ?? (await read('views')).map(view => view.id);
  await read('view', 'none');
  const plain = draws ? [await picture(), await picture()] : [];
  const baseFrame = await read('frame');
  const baseStatus = await read('status');
  const baseErrors = new Set([...(baseFrame.errors ?? []), ...(baseStatus.faults ?? [])]);
  const baseChosen = JSON.stringify(baseFrame.chosen ?? {});
  const results = [], drawn = [];
  const proved = async id => {
    const reply = await run('view', [id]);
    if (!reply.ok) {
      const error = reply.error ?? 'View rejected';
      return { holds: false, deferred: /needs .+ in view first/.test(error), effect: error };
    }
    const saved = await unpack(reply);
    if (!saved.ok) return { holds: false, effect: saved.error };
    if (saved.data?.after !== id) return { holds: false, effect: `Expected view ${id}, got ${saved.data?.after}` };
    const frame = await read('frame'), status = await read('status');
    const freshErrors = [...new Set([...(frame.errors ?? []), ...(status.faults ?? [])])].filter(error => !baseErrors.has(error));
    if (freshErrors.length) return { holds: false, effect: `View fault: ${freshErrors.join('; ')}` };
    if (id === 'none') return { holds: true, effect: 'plain picture' };
    if (Array.isArray(saved.data?.reading) && saved.data.reading.some(entry => entry.id === id)) return { holds: true, effect: 'reading returned' };
    if (draws) { drawn.push({ id, shown: await picture() }); return { holds: null, effect: '' }; }
    if (geometryDiffers(frame, baseFrame)) return { holds: true, effect: 'geometry drawn' };
    if (JSON.stringify(frame.chosen ?? {}) !== baseChosen) return { holds: true, effect: 'levels opened' };
    if (status.light?.active && status.light.mode !== baseStatus.light?.mode) return { holds: true, effect: `light mode ${status.light.mode}` };
    return ALIKE.has(id) ? { holds: true, effect: 'unchanged, since ' + ALIKE.get(id) } :
      { holds: null, effect: 'Nothing in the numbers changed, and the twin draws no picture. Prove it with --on soft' };
  };
  try { for (const id of listed) results.push({ view: id, ...await proved(id) }); }
  finally { await run('view', ['none']); }
  if (drawn.length) {
    plain.push(await picture());
    const noise = Math.max(changedShare(plain[0], plain[1]), changedShare(plain[0], plain[2]), changedShare(plain[1], plain[2]));
    for (const { id, shown } of drawn) {
      const changed = Math.min(...plain.map(one => changedShare(one, shown))), holds = changed > Math.max(SEEN_SHARE, noise);
      const said = `${(100 * changed).toFixed(2)} % of the picture changed, ${(100 * noise).toFixed(2)} % by itself`;
      Object.assign(results.find(row => row.view === id), { holds: holds || ALIKE.has(id), effect: !holds && ALIKE.has(id) ? 'unchanged, since ' + ALIKE.get(id) : said });
    }
  }
  return results;
}

export async function runExtraExample(visit, entry, context) {
  let words = [...entry.words];
  const [name, ...args] = words;
  if ((name === 'compare' || name === 'sheet') && args.every(word => word.endsWith('.png'))) {
    if (!context.image) return { holds: false, effect: 'Missing PNG from dump for ' + entry.advertised };
    words = [name, context.image, context.image];
  }
  const runArgs = words.slice(1);
  let reply;
  if (name === 'help') reply = await visit.call('help', runArgs[0] && !runArgs[0].startsWith('--') ? { verb: runArgs[0] } : {});
  else if (name === 'look') reply = await visit.call('look', { args: runArgs });
  else reply = await visit.run(name, runArgs);
  if (!reply.ok) return { holds: false, effect: reply.error ?? 'MCP rejected the example' };
  const saved = await visit.unpack(reply);
  if (!saved.ok) return { holds: false, effect: saved.error };
  const observed = { ...context };
  if (['look', 'sheet', 'dump', 'compare'].includes(name)) {
    const fault = await checkFile(visit, saved.data, observed);
    if (fault) return { holds: false, effect: fault };
  } else if (saved.data?.artifact?.file) {
    const bytes = await visit.bytes(saved.data.artifact.file, true);
    if (!bytes.ok) return { holds: false, effect: bytes.error };
  }
  return { holds: true, effect: `${entry.kind} accepted` };
}

export async function everyVerb({ on = 'twin', page, consent = false, server = mcp(), print = console.log } = {}) {
  if (!['twin','soft','chip','screen'].includes(on)) throw Error('Choose twin, soft, chip or screen');
  if (on === 'screen' && consent) readyToRecord({ on, 'owner-agreed': true });
  const context = { on, consent }, rows = [], visit = verbVisit(server);
  let deferredViews = [];
  const extras = extraExamples(on, page);
  const runPhase = async phase => {
    for (const entry of extras.filter(item => item.phase === phase)) {
      let result;
      try { result = await inTime(runExtraExample(visit, entry, context), entry.words); }
      catch (error) { result = { holds: false, effect: error.message }; }
      const label = `${entry.verb}:${entry.kind}`, asked = entry.words.join(' ');
      const effect = String(result.effect).replace(/\s+/g, ' ').slice(0, 180);
      rows.push({ verb: label, asked, effect, holds: result.holds });
      print([label, asked, effect, result.holds ? 'yes' : 'no'].join(' | '));
    }
  };
  const recordViews = list => {
    for (const row of list) {
      const asked = `view ${row.view}`, effect = String(row.effect).replace(/\s+/g, ' ').slice(0, 180);
      rows.push({ verb: `view:${row.view}`, asked, effect, holds: row.holds });
      print([`view:${row.view}`, asked, effect, row.holds === null ? 'not proven' : row.holds ? 'yes' : 'no'].join(' | '));
    }
  };
  print('verb | asked | effect seen | holds');
  try {
    for (let words of examples(on, page)) {
      const name = words[0];
      if (!page && name === 'close') {
        await runPhase('before-close');
        if (deferredViews.length) {
          recordViews(deferredViews);
          deferredViews = [];
        }
      }
      if (name === 'record' && consent && on === 'screen') words.push('--owner-agreed');
      if (name === 'sheet' && context.image) words = [name, context.image];
      if (name === 'stats' && context.before) words = [name, context.before];
      if (name === 'diff' && context.before && context.after) words = [name, context.before, context.after];
      if (name === 'compare' && context.numbers && context.otherNumbers) words = [name, context.numbers, context.otherNumbers];
      let result;
      try { result = await inTime(trial(visit, words, context), words); }
      catch (error) { result = { holds: false, effect: error.message }; }
      const asked = words.join(' '), effect = String(result.effect).replace(/\s+/g,' ').slice(0,180);
      rows.push({ verb: name, asked, effect, holds: result.holds });
      print([name, asked, effect, result.holds ? 'yes' : 'no'].join(' | '));
      if (!page && name === 'views' && result.holds) {
        const tested = await proveViews(visit, context);
        deferredViews = tested.filter(row => row.deferred);
        recordViews(tested.filter(row => !row.deferred));
      }
      if (!page && name === 'dump' && result.holds) await runPhase('after-dump');
      if (!page && name === 'texture' && result.holds) await runPhase('held');
      if (!page && name === 'run' && result.holds) await runPhase('early');
      if (!page && name === 'go' && result.holds) {
        await runPhase('after-go');
        if (deferredViews.length) {
          recordViews(await proveViews(visit, context, deferredViews.map(row => row.view)));
          deferredViews = [];
        }
      }
    }
  } finally { await server.close(); }
  return rows;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), at = args.indexOf('--on'), page = args.indexOf('--page');
  const rows = await everyVerb({ on: at < 0 ? 'twin' : args[at+1], page: page < 0 ? undefined : args[page+1], consent: args.includes('--owner-agreed') });
  if (rows.some(r => r.holds === false)) process.exitCode = 1;
}
