import { viewByName } from '../engine/debug-views';
import { clearView, pixel, snapshot } from './commands-inspect';
/**
 * The one command table for the console and for external callers (`window.almagest.run("...")`).
 * Each command is a small record (name, words, help, run), calls the engine's existing functions,
 * and returns its answer as plain text.
 */
import { stream } from '../core/stream';
import { gotoTarget, setClock, setView, teleport } from './commands-engine';
import type { Console } from './console';
import { historyFile, historyText } from './console-history';
import type { Digicam } from './digicam';
import type { Engine } from './engine';
import type { Instruments } from '../app/instruments';

export interface CommandEnv {
  console: Console;
  digicam?: Digicam;
  engine?: Engine | null;
  instruments?: Instruments | null;
  copyText?: (text: string) => Promise<boolean> | boolean;
  downloadText?: (text: string, name: string) => void;
}

export function environmentOf(digicam: Digicam): CommandEnv {
  return {
    console: digicam.console,
    digicam,
    engine: digicam.engine,
    instruments: digicam.instruments,
    copyText: text => (digicam.out.copyText ? digicam.out.copyText(text) : Promise.resolve(false)),
    downloadText: (text, name) => digicam.out.download(new Blob([text], { type: 'text/plain;charset=utf-8' }), name),
  };
}

export interface Command {
  readonly name: string;
  readonly words: string;
  readonly help: string;
  readonly run: (args: string, env: CommandEnv) => string | Promise<string>;
}

const needEngine = (env: CommandEnv): Engine | null => env.engine ?? env.digicam?.engine ?? null;

export const COMMANDS: readonly Command[] = [
  {
    name: 'help',
    words: '[COMMAND]',
    help: 'List commands or describe one',
    run(args) {
      const q = args.trim().replace(/^\/+/, '').toLowerCase();
      if (q) {
        const hit = COMMANDS.find(c => c.name === q);
        if (!hit) return `Unknown command: /${q}`;
        return `/${hit.name}${hit.words ? ' ' + hit.words : ''} - ${hit.help}`;
      }
      return COMMANDS.map(c => `/${c.name}${c.words ? ' ' + c.words : ''} - ${c.help}`).join('\n');
    },
  },
  {
    name: 'goto',
    words: 'NAME or ADDRESS',
    help: 'Go to a scene, body, place or address',
    run(args, env) {
      const target = args.trim();
      if (!target) return 'Usage: /goto NAME or ADDRESS';
      const e = needEngine(env);
      if (!e) return 'Engine not ready';
      const res = gotoTarget(e, target);
      if (res.ok && env.digicam) {
        env.digicam.closePage();
        env.digicam.mode = e.mode;
        env.digicam.touch();
      }
      return res.text;
    },
  },
  {
    name: 'tp',
    words: 'X [Y Z]',
    help: 'Move camera to coordinates',
    run(args, env) {
      const e = needEngine(env);
      if (!e) return 'Engine not ready';
      const parts = args.trim().split(/[\s,]+/).filter(Boolean).map(Number);
      if (!parts.length || parts.length > 3 || parts.some(n => !Number.isFinite(n))) {
        return 'Usage: /tp X [Y Z]';
      }
      const x = parts[0]!, y = parts[1] ?? 0, z = parts[2] ?? 0;
      const text = teleport(e, x, y, z);
      if (env.digicam) { env.digicam.mode = e.mode; env.digicam.touch(); }
      return text;
    },
  },
  {
    name: 'time',
    words: 'SET',
    help: 'Show or set time (date, seconds, play, pause, reset)',
    run(args, env) {
      const e = needEngine(env);
      if (!e) return 'Engine not ready';
      const text = setClock(e, args.trim());
      env.digicam?.touch();
      return text;
    },
  },
  {
    name: 'speed',
    words: 'N',
    help: 'Show or set flight speed (0.001 to 50)',
    run(args, env) {
      const e = needEngine(env);
      if (!e) return 'Engine not ready';
      const raw = args.trim();
      if (!raw) return `Speed ${e.session.camera.flySpeed ?? 1.8}`;
      const n = Number(raw);
      if (!Number.isFinite(n) || n <= 0) return 'Usage: /speed N (0.001 to 50)';
      const clamped = Number(Math.min(50, Math.max(0.001, n)).toPrecision(4));
      e.session.setCamera({ flySpeed: clamped });
      e.changed();
      env.digicam?.touch();
      return `Speed ${clamped}`;
    },
  },
  {
    name: 'seed',
    words: '[N]',
    help: 'Show or set the seed',
    run(args, env) {
      const e = needEngine(env);
      if (!e) return 'Engine not ready';
      const raw = args.trim();
      if (!raw) {
        const parts = [`Galaxy seed ${e.session.params.seed}`, `universe ${e.universe}`];
        if (e.record) parts.push(`system ${e.record.spec.seed}`);
        return parts.join(', ');
      }
      if (raw.toLowerCase() === 'random') {
        e.setSeed(stream(e.session.params.seed, 'seed.next') % 999999 + 1);
        env.digicam?.touch();
        return `Seed ${e.session.params.seed}`;
      }
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 1) return 'Usage: /seed [positive integer|random]';
      e.setSeed(n);
      env.digicam?.touch();
      return `Seed ${e.session.params.seed}`;
    },
  },
  {
    name: 'view',
    words: '[NAME|list] [json]',
    help: 'Show a view or list the measurements and scales',
    run(args, env) {
      const e = needEngine(env);
      if (!e) return 'Engine not ready';
      const id = args.toLowerCase().replace(/\s+json$/i, ''), v = viewByName(id);
      if (id === 'list' || id === 'json' || v && v.mode === undefined)
        return snapshot(e, env, id === 'list' && /\s+json$/i.test(args) ? 'json' : id, /\s+json$/i.test(args));
      const res = setView(e, args.trim());
      if (res.ok && args) clearView(e, env);
      if (res.ok && env.digicam) { env.digicam.mode = e.mode; env.digicam.touch(); }
      return res.text;
    },
  },
  {
    name: 'pixel',
    words: 'X Y [json]',
    help: 'Read a ray from the top left, starting at 0 0',
    run(args, env) {
      const e = needEngine(env);
      return e ? pixel(e, args) : 'Engine not ready';
    },
  },
  {
    name: 'debug',
    words: 'ON|OFF',
    help: 'Toggle debug logging and engine numbers',
    run(args, env) {
      const raw = args.trim().toLowerCase();
      if (!raw) return `Debug is ${env.console.debugOn ? 'on' : 'off'}`;
      if (raw !== 'on' && raw !== 'off' && raw !== '1' && raw !== '0' && raw !== 'true' && raw !== 'false') {
        return 'Usage: /debug ON|OFF';
      }
      const on = raw === 'on' || raw === '1' || raw === 'true';
      env.console.debugOn = on;
      if (env.digicam) {
        env.digicam.tools.on = on;
        env.digicam.out.numbers?.(env.digicam.tools);
        if (!on && env.digicam.engine) {
          clearView(env.digicam.engine, env);
          const s = env.digicam.engine.session;
          s.debug.showOctree = false;
          s.debug.showAxesAndDustBox = false;
          s.debug.shaderDebugMode = s.obs.shaderDebugMode = 0;
          s.markDirty();
        }
        env.digicam.touch();
      }
      return `Debug ${on ? 'on' : 'off'}`;
    },
  },
  {
    name: 'fps',
    words: '',
    help: 'Show frame rate and frame time',
    run(_args, env) {
      const r = env.instruments?.numbers.read();
      if (r && r.rate !== null && r.gap !== null) {
        return `${r.rate.toFixed(0)} fps (${r.gap.toFixed(1)} ms, 1% low ${r.worst1?.toFixed(1) ?? '-'} ms)`;
      }
      const e = needEngine(env);
      const snap = e?.session.perfMonitor.getSnapshot();
      if (snap && snap.sampleCount > 0 && snap.rafMeanMs > 0) {
        return `${snap.fpsMean.toFixed(0)} fps (${snap.rafMeanMs.toFixed(1)} ms)`;
      }
      return 'No frames measured yet';
    },
  },
  {
    name: 'stats',
    words: '',
    help: 'Show engine statistics',
    run(_args, env) {
      const e = needEngine(env);
      if (!e) return `Almagest ${env.console.meta.version()} | Graphics: ${env.console.meta.graphics()} | Engine not ready`;
      if (env.instruments) {
        return env.instruments.read(true, false).lines.map(l => l.text).join('\n');
      }
      const s = e.session, c = s.camera, at = e.whereabouts(), snap = s.perfMonitor.getSnapshot();
      const rate = snap.sampleCount > 0 && snap.rafMeanMs > 0 ? `${snap.fpsMean.toFixed(0)} fps (${snap.rafMeanMs.toFixed(1)} ms)` : 'no frames yet';
      const mem = s.renderer.gpu?.memory?.snapshot?.();
      const memLine = mem ? `Memory ${Math.round(mem.liveBytes / 1048576)} MB, peak ${Math.round(mem.peakBytes / 1048576)} MB` : 'Memory -';
      return [
        `Rate ${rate}`,
        memLine,
        `Drawn ${c.width} × ${c.height}`,
        `${at.place} (${at.frame})`,
        `Seed ${s.params.seed}, clock ${at.seconds} s`,
        `Build ${env.console.meta.version()}, graphics ${env.console.meta.graphics()}`,
      ].join('\n');
    },
  },
  {
    name: 'copy',
    words: '',
    help: 'Copy console history to clipboard',
    run(_args, env) {
      const text = historyText(env.console);
      const lines = env.console.entries.length;
      const copy = env.copyText ?? env.digicam?.out.copyText;
      if (copy) {
        void Promise.resolve(copy(text)).catch(() => {
          env.console.warn('Could not copy to clipboard');
        });
      }
      return `Copied ${lines} ${lines === 1 ? 'entry' : 'entries'}`;
    },
  },
  {
    name: 'export',
    words: '',
    help: 'Export console history as a text file',
    run(_args, env) {
      const text = historyText(env.console);
      const name = historyFile(env.console.wall());
      if (env.downloadText) {
        env.downloadText(text, name);
      } else if (env.digicam) {
        env.digicam.out.download(new Blob([text], { type: 'text/plain;charset=utf-8' }), name);
      }
      return `Exported ${name}`;
    },
  },
  {
    name: 'clear',
    words: '',
    help: 'Clear console history',
    run(_args, env) {
      env.console.clear();
      return 'Cleared';
    },
  },
  {
    name: 'proof',
    words: '',
    help: 'Open the engine proof tour',
    run(_, { digicam }) {
      if (!digicam?.engine) return 'Engine not ready';
      digicam.heard(import('./proof-page').then(p => p.openProof(digicam)), 'The proof tour did not open');
      return 'Engine proof';
    },
  },
  {
    name: 'bench',
    words: '[SUITE|list]',
    help: 'Run a benchmark suite or list suites',
    run(args, env) {
      const bench = env.digicam?.out.benchmark;
      if (!bench || !bench.suites.length) return 'Benchmark unavailable';
      const q = args.trim().toLowerCase();
      if (q === 'list') {
        return 'Suites: ' + bench.suites.map(([id, label]) => `${id} (${label})`).join(', ');
      }
      const suite = q
        ? bench.suites.find(([id, label]) => id.toLowerCase() === q || label.toLowerCase() === q || id.toLowerCase().startsWith(q))
        : bench.suites[0];
      if (!suite) return `Unknown suite: ${args.trim()}. Suites: ${bench.suites.map(s => s[0]).join(', ')}`;
      env.digicam?.menu?.leave();
      bench.run(suite[0]);
      return `Started benchmark: ${suite[1]}`;
    },
  },
];

const byName = new Map<string, Command>(COMMANDS.map(c => [c.name, c]));

/** Parses and runs one command line (with or without leading '/'), logging the answer in the console. */
export function runCommand(line: string, env: CommandEnv): string | Promise<string> {
  const trimmed = line.trim();
  if (!trimmed) return '';
  const body = trimmed.startsWith('/') ? trimmed.slice(1).trim() : trimmed;
  if (!body) return '';
  const space = body.search(/\s/);
  const name = (space < 0 ? body : body.slice(0, space)).toLowerCase();
  const args = space < 0 ? '' : body.slice(space + 1).trim();
  const cmd = byName.get(name);
  if (!cmd) {
    const answer = `Unknown command: /${name}. Type /help for commands.`;
    env.console.warn(answer);
    return answer;
  }
  function log(answer: string) {
    if (name !== 'clear' && answer) {
      const isUsageError = /^(Usage:|Unknown |Not found:|Engine not ready|Benchmark unavailable)/.test(answer);
      env.console.log(answer, isUsageError ? 'warning' : 'info');
    }
    return answer;
  }
  const answer = cmd.run(args, env);
  return typeof answer === 'string' ? log(answer) : answer.then(log, e => {
    const text = e instanceof Error ? e.message : String(e);
    env.console.warn(text);
    return text;
  });
}

declare global {
  interface Window {
    almagest?: {
      run: (line: string) => Promise<string>;
      console: Console;
    };
  }
}
