// The source files whose functions run in every frame, and what each allocates, from a running page that is zoomed by its wheel.
// Calls are counted, not sampled: CDP Profiler.startPreciseCoverage with callCount, then takePreciseCoverage, which answers what ran
// since the last take (https://chromedevtools.github.io/devtools-protocol/tot/Profiler/). Bytes are a sample: HeapProfiler.startSampling.
import { SourceMap } from 'node:module';
import { setTimeout as pause } from 'node:timers/promises';
import { byPlace } from './by-function.mjs';
import { maps, URL_KEPT } from '../twin/bundle.mjs';

export const HOT_FRAMES = 20;
// The crew makes what is asked of it in its own time: a job under way while frames are drawn is no part of them.
const ofCrew = thread => thread.includes('crew.worker');
const HEAP_BYTES = 4096, MOST_LOOKS = 400, AFTER_ANSWER = 3;

/** Frames as the sets of what ran in each: by file, in how many, how often, and in which functions. `ran`: [{file, name, line, thread, calls}] a frame.
 *  `framesRun` and `everyFrame` are of the page and the address worker; what ran in the crew is counted apart, as `framesMaking`. */
export function hotOf(frames, allocations) {
  const files = new Map();
  frames.forEach((ran, frame) => {
    for (const { file, name, line, thread, calls } of ran) {
      let held = files.get(file);
      if (!held) files.set(file, held = { frames: new Set(), making: new Set(), threads: new Set(), functions: new Map(), calls: 0 });
      held.threads.add(thread);
      if (ofCrew(thread)) { held.making.add(frame); continue; }
      held.frames.add(frame);
      held.calls += calls;
      const key = line + ':' + name;
      let f = held.functions.get(key);
      if (!f) held.functions.set(key, f = { name, line, frames: new Set(), calls: 0 });
      f.frames.add(frame);
      f.calls += calls;
    }
  });
  const share = bytes => Math.round(bytes / Math.max(1, frames.length));
  return [...files].map(([file, held]) => {
    const own = allocations.filter(a => a.file === file);
    return {
      file, everyFrame: held.frames.size === frames.length, framesRun: held.frames.size, framesMaking: held.making.size, threads: [...held.threads].sort(),
      callsPerFrame: Math.round(held.calls / frames.length), bytesPerFrame: share(own.reduce((n, a) => n + a.bytes, 0)),
      functions: [...held.functions.values()].map(f => ({ name: f.name, line: f.line, framesRun: f.frames.size, callsPerFrame: Math.round(f.calls / frames.length) }))
        .sort((a, b) => b.framesRun - a.framesRun || b.callsPerFrame - a.callsPerFrame),
      allocates: own.map(a => ({ name: a.name, line: a.line, bytesPerFrame: share(a.bytes) })),
    };
  }).sort((a, b) => b.framesRun - a.framesRun || b.bytesPerFrame - a.bytesPerFrame || (a.file < b.file ? -1 : 1));
}

/** A call frame's place in the sources, in the twin: its script is a named bundle with a map. */
function twinPlaces() {
  const read = new Map();
  const of = url => {
    const key = url.slice(0, URL_KEPT), known = maps.get(key);
    if (!known) return;
    let held = read.get(key);
    if (!held) {
      // source: twin/bundle.mjs, the code of a bundle is decoded anew each time it is asked for
      const { code } = known, starts = [0];
      for (let at = code.indexOf('\n'); at >= 0; at = code.indexOf('\n', at + 1)) starts.push(at + 1);
      read.set(key, held = { map: new SourceMap(known.map), starts, name: known.name });
    }
    return held;
  };
  // The first line of a named bundle holds its name and is not in its map.
  const place = (held, line, column) => {
    const at = held.map.findEntry(line - 1, column);
    return { file: at.originalSource?.replace(/^(\.\.\/)+/, '') ?? '', line: (at.originalLine ?? line) + 1, thread: held.name };
  };
  return {
    atOffset(url, offset) {
      const held = of(url);
      if (!held) return;
      let low = 0, high = held.starts.length - 1;
      while (low < high) { const mid = (low + high + 1) >> 1; if (held.starts[mid] <= offset) low = mid; else high = mid - 1; }
      return place(held, low, offset - held.starts[low]);
    },
    ofCall({ url, lineNumber, columnNumber }) {
      const held = of(url);
      return held ? place(held, lineNumber, columnNumber) : { file: '', line: lineNumber + 1 };
    },
  };
}

/** The same through a development server: each script is one source file, with its map at its end. */
async function browserPlaces(page) {
  const read = new Map();
  async function fetched(url) {
    if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url ?? '')) return;
    let held = read.get(url);
    if (!held) {
      const text = await page.evaluate(async url => (await fetch(url)).text(), url);
      const inline = /\/\/# sourceMappingURL=data:application\/json[^,]*base64,([A-Za-z0-9+/=]+)\s*$/.exec(text)?.[1], starts = [0];
      for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) starts.push(at + 1);
      read.set(url, held = { file: new URL(url).pathname.slice(1), starts, map: inline && new SourceMap(JSON.parse(Buffer.from(inline, 'base64').toString())) });
    }
    return held;
  }
  const place = (held, line, column) => ({ file: held.file, line: (held.map?.findEntry(line, column).originalLine ?? line) + 1, thread: 'page' });
  return {
    fetched,
    atOffset(url, offset) {
      const held = read.get(url);
      if (!held) return;
      const line = held.starts.findLastIndex(at => at <= offset);
      return place(held, line, offset - held.starts[line]);
    },
    ofCall({ url, lineNumber, columnNumber }) { const held = read.get(url); return held ? place(held, lineNumber, columnNumber) : { file: '', line: lineNumber + 1 }; },
  };
}

export async function hotFiles(host, frames = HOT_FRAMES) {
  const browser = host.profiled;
  let client, send;
  if (browser) {
    client = await browser.context().newCDPSession(browser);
    send = (method, given) => client.send(method, given);
    const box = await browser.evaluate(() => { const c = document.querySelector('canvas'); return { x: c.clientWidth / 2, y: c.clientHeight / 2 }; });
    await browser.mouse.move(box.x, box.y);
  } else {
    const { Session } = await import('node:inspector/promises');
    client = new Session();
    client.connect();
    send = (method, given) => client.post(method, given);
  }
  const places = browser ? await browserPlaces(browser) : twinPlaces();
  const wheel = by => browser ? browser.mouse.wheel(0, by) : host.wheel(by);
  const look = () => browser ? pause(10) : host.turn();
  const takes = [], looked = [], step = i => wheel(i % 2 ? 40 : -40);
  let heap;
  async function counted() {
    const ran = new Map();
    for (const script of (await send('Profiler.takePreciseCoverage')).result) {
      if (browser) await places.fetched(script.url);
      for (const { functionName, ranges: [whole] } of script.functions) {
        // A range from the script's first character is the module itself, which runs when it is loaded.
        if (!whole?.count || !whole.startOffset) continue;
        const at = places.atOffset(script.url, whole.startOffset);
        if (at?.file.startsWith('src/')) ran.set(at.thread + ' ' + at.file + ' ' + whole.startOffset, { ...at, name: functionName || '(anonymous)', calls: whole.count });
      }
    }
    return ran;
  }
  try {
    await send('Profiler.enable');
    await send('Profiler.startPreciseCoverage', { callCount: true, detailed: false });
    // The first take says what ran before and begins the counts anew; two unmeasured steps have the steering loaded.
    for (let i = -2; i < frames; i++) {
      const ran = new Map();
      await step(i);
      let drew = false, answered = false, looks = 0;
      for (let after = AFTER_ANSWER; looks < MOST_LOOKS && after > 0; looks++) {
        if (drew && answered) after--;
        await look();
        for (const [key, at] of await counted()) {
          const held = ran.get(key);
          if (held) held.calls += at.calls; else ran.set(key, at);
          if (at.file === 'src/engine/render/frame/render.gpu.ts') {
            drew ||= at.name === 'render';
            answered ||= at.name === 'receive';
          }
        }
      }
      looked.push(looks);
      if (i >= 0 && drew) takes.push([...ran.values()]);
    }
    await send('Profiler.stopPreciseCoverage');
    // Counting calls keeps the code unoptimised, which allocates more than it does otherwise: bytes are of the same steps run again without.
    await send('HeapProfiler.enable');
    for (let i = -2; i < frames; i++) {
      if (i === 0) await send('HeapProfiler.startSampling', { samplingInterval: HEAP_BYTES, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
      await step(i);
      for (let k = 0; k < looked[i + 2]; k++) await look();
    }
    heap = (await send('HeapProfiler.stopSampling')).profile.head;
  } finally { if (browser) await client.detach(); else client.disconnect(); }
  if (browser) {
    const stack = [heap];
    while (stack.length) { const node = stack.pop(); await places.fetched(node.callFrame.url); stack.push(...node.children ?? []); }
  }
  const allocations = byPlace(heap, call => places.ofCall(call)).map(a => ({ ...a, bytes: a.bytes * takes.length / frames }));
  return {
    kind: 'hot-files', frames: takes.length, askedFrames: frames,
    frameIs: 'one step of the wheel on the page and all that follows until the worker has answered and the picture is drawn',
    threads: browser ? 'the page thread alone: what runs in workers is not in this list' : 'page and address worker make a frame; the crew, told apart as framesMaking, does jobs meanwhile',
    files: hotOf(takes, allocations),
  };
}
