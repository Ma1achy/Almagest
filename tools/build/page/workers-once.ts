import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';
import type { Alias, Plugin, Rollup } from 'vite';
import { filesOf } from '../../cli/twin/file-patterns.mjs';
import { jobFaceClosure, keptPlugKeysFor, stripPlugSource } from './worker-plugs.ts';

const WORKER_QUERY = /(?:\?|&)(?:worker|sharedworker)(?:&|$)/;
const INLINE_QUERY = /[?&]inline\b/;
const ASSET_QUERY = /[?&](?:raw|url)\b/;
const CODE_FILE = /\.(?:ts|mts|mjs|js)$/;

export interface WorkerPlan {
  readonly key: string;
  readonly file: string;
  readonly query: string;
  readonly loadId: string;
  readonly needs: readonly string[];
}

interface WorkerRef {
  readonly key: string;
  readonly file: string;
  readonly query: string;
  readonly loadId: string;
}

const toPosix = (filePath: string) => filePath.split(sep).join('/');

function isExistingFile(filePath: string): boolean {
  return existsSync(filePath) && statSync(filePath).isFile();
}

function applyAliases(specifier: string, root: string, aliases: readonly Alias[]): string {
  for (const alias of aliases) {
    if (typeof alias.find === 'string') {
      if (specifier === alias.find || specifier.startsWith(alias.find) && (alias.find.endsWith('/') || specifier[alias.find.length] === '/')) {
        return alias.replacement + specifier.slice(alias.find.length);
      }
    } else if (alias.find.test(specifier)) {
      return specifier.replace(alias.find, alias.replacement);
    }
  }
  if (specifier.startsWith('@engine/')) return join(root, 'src', specifier.slice('@engine/'.length));
  return specifier;
}

function resolveModule(fromFile: string, specifier: string, root: string, aliases: readonly Alias[]): string | null {
  const queryIndex = specifier.indexOf('?');
  const clean = queryIndex >= 0 ? specifier.slice(0, queryIndex) : specifier;
  if (!clean) return null;
  const mapped = applyAliases(clean, root, aliases);
  let candidate: string;
  if (isAbsolute(mapped)) {
    candidate = mapped.startsWith(root) ? mapped : resolve(root, mapped.slice(1));
  } else if (mapped.startsWith('.')) {
    candidate = resolve(dirname(fromFile), mapped);
  } else {
    return null;
  }
  const candidates = [
    candidate,
    `${candidate}.ts`,
    `${candidate}.mts`,
    `${candidate}.mjs`,
    `${candidate}.js`,
    join(candidate, 'index.ts'),
    join(candidate, 'index.mts'),
    join(candidate, 'index.mjs'),
    join(candidate, 'index.js'),
    ...(candidate.endsWith('.js') ? [`${candidate.slice(0, -3)}.ts`] : []),
  ];
  for (const possible of candidates) {
    if (isExistingFile(possible)) return toPosix(possible);
  }
  return null;
}

function isTypeOnlyImport(node: ts.ImportDeclaration | ts.ExportDeclaration): boolean {
  if (ts.isImportDeclaration(node)) {
    const clause = node.importClause;
    if (!clause) return false;
    if (clause.isTypeOnly) return true;
    if (clause.name) return false;
    const bindings = clause.namedBindings;
    return !!bindings && ts.isNamedImports(bindings) && bindings.elements.length > 0 && bindings.elements.every(item => item.isTypeOnly);
  }
  if (node.isTypeOnly) return true;
  const clause = node.exportClause;
  return !!clause && ts.isNamedExports(clause) && clause.elements.length > 0 && clause.elements.every(item => item.isTypeOnly);
}

function globPatternsFrom(node: ts.CallExpression): readonly string[] | null {
  const [first, second] = node.arguments;
  if (!first) return null;
  if (second && ts.isObjectLiteralExpression(second)) {
    for (const property of second.properties) {
      if (!ts.isPropertyAssignment(property) || !ts.isIdentifier(property.name)) continue;
      if ((property.name.text === 'query' || property.name.text === 'as') && ts.isStringLiteralLike(property.initializer)) {
        if (/\b(?:raw|url)\b/.test(property.initializer.text)) return null;
      }
    }
  }
  if (ts.isStringLiteralLike(first)) return [first.text];
  if (ts.isArrayLiteralExpression(first)) {
    const items: string[] = [];
    for (const element of first.elements) {
      if (!ts.isStringLiteralLike(element)) return null;
      items.push(element.text);
    }
    return items;
  }
  return null;
}

function expandGlob(fromFile: string, patterns: readonly string[], root: string): string[] {
  const rootPatterns = patterns.filter(pattern => pattern.startsWith('/') || pattern.startsWith('!/'));
  const localPatterns = patterns.filter(pattern => !pattern.startsWith('/') && !pattern.startsWith('!/'));
  const out: string[] = [];
  if (localPatterns.length > 0) {
    const folder = dirname(fromFile);
    for (const rel of filesOf(folder, localPatterns.length === 1 ? localPatterns[0]! : localPatterns)) {
      const full = toPosix(resolve(folder, rel));
      if (CODE_FILE.test(full) && isExistingFile(full)) out.push(full);
    }
  }
  if (rootPatterns.length > 0) {
    const stripped = rootPatterns.map(pattern => pattern.startsWith('!/') ? '!' + pattern.slice(2) : pattern.slice(1));
    for (const rel of filesOf(root, stripped.length === 1 ? stripped[0]! : stripped)) {
      const full = toPosix(resolve(root, rel));
      if (CODE_FILE.test(full) && isExistingFile(full)) out.push(full);
    }
  }
  return out;
}

function envFlag(node: ts.Expression, dev: boolean): boolean | undefined {
  if (ts.isParenthesizedExpression(node)) return envFlag(node.expression, dev);
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.ExclamationToken) {
    const inner = envFlag(node.operand, dev);
    return inner === undefined ? undefined : !inner;
  }
  if (ts.isBinaryExpression(node)) {
    const left = envFlag(node.left, dev);
    if (node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) {
      if (left === false) return false;
      const right = envFlag(node.right, dev);
      return left === true ? right : right === false ? false : undefined;
    }
    if (node.operatorToken.kind === ts.SyntaxKind.BarBarToken) {
      if (left === true) return true;
      const right = envFlag(node.right, dev);
      return left === false ? right : right === true ? true : undefined;
    }
  }
  if (
    ts.isPropertyAccessExpression(node)
    && ts.isPropertyAccessExpression(node.expression)
    && node.expression.name.text === 'env'
    && ts.isMetaProperty(node.expression.expression)
  ) {
    if (node.name.text === 'DEV') return dev;
    if (node.name.text === 'PROD') return !dev;
  }
  return undefined;
}

function scanModule(
  file: string,
  root: string,
  aliases: readonly Alias[],
  dev: boolean,
  keptPlugKeys?: ReadonlySet<string>,
): { imports: string[]; workers: WorkerRef[] } {
  const imports: string[] = [];
  const workers: WorkerRef[] = [];
  if (!isExistingFile(file)) return { imports, workers };
  const rawText = readFileSync(file, 'utf8');
  if (file.endsWith('.html')) {
    for (const match of rawText.matchAll(/<script\b[^>]*\bsrc\s*=\s*['"]([^'"]+)['"]/gi)) {
      const resolved = resolveModule(file, match[1]!, root, aliases);
      if (resolved && CODE_FILE.test(resolved)) imports.push(resolved);
    }
    return { imports, workers };
  }
  if (!CODE_FILE.test(file)) return { imports, workers };
  const text = keptPlugKeys && file.endsWith('/plug.ts') ? stripPlugSource(rawText, keptPlugKeys) : rawText;
  const recordSpec = (specifier: string) => {
    const queryIndex = specifier.indexOf('?');
    const query = queryIndex >= 0 ? specifier.slice(queryIndex) : '';
    if (WORKER_QUERY.test(specifier)) {
      if (INLINE_QUERY.test(specifier)) return;
      const resolved = resolveModule(file, specifier, root, aliases);
      if (resolved) workers.push({ key: resolved + query, file: resolved, query, loadId: resolved + query });
      return;
    }
    if (ASSET_QUERY.test(specifier)) return;
    const resolved = resolveModule(file, specifier, root, aliases);
    if (resolved && CODE_FILE.test(resolved)) imports.push(resolved);
  };
  const sourceFile = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false);
  const visit = (node: ts.Node) => {
    if (ts.isIfStatement(node)) {
      const branch = envFlag(node.expression, dev);
      if (branch === false) {
        if (node.elseStatement) visit(node.elseStatement);
        return;
      }
      if (branch === true) {
        visit(node.thenStatement);
        return;
      }
    } else if (ts.isConditionalExpression(node)) {
      const branch = envFlag(node.condition, dev);
      if (branch === false) { visit(node.whenFalse); return; }
      if (branch === true) { visit(node.whenTrue); return; }
    } else if (ts.isBinaryExpression(node)) {
      const left = envFlag(node.left, dev);
      if (node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken && left === false) return;
      if (node.operatorToken.kind === ts.SyntaxKind.BarBarToken && left === true) return;
    }
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteralLike(node.moduleSpecifier)) {
      if (!isTypeOnlyImport(node)) recordSpec(node.moduleSpecifier.text);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0] && ts.isStringLiteralLike(node.arguments[0])) {
      recordSpec(node.arguments[0].text);
    } else if (
      ts.isCallExpression(node)
      && ts.isPropertyAccessExpression(node.expression)
      && node.expression.name.text === 'glob'
      && ts.isMetaProperty(node.expression.expression)
    ) {
      const patterns = globPatternsFrom(node);
      if (patterns) imports.push(...expandGlob(file, patterns, root));
    } else if (
      ts.isNewExpression(node)
      && ts.isIdentifier(node.expression)
      && (node.expression.text === 'Worker' || node.expression.text === 'SharedWorker')
    ) {
      const urlArg = node.arguments?.[0];
      if (
        urlArg
        && ts.isNewExpression(urlArg)
        && ts.isIdentifier(urlArg.expression)
        && urlArg.expression.text === 'URL'
        && urlArg.arguments?.[0]
        && ts.isStringLiteralLike(urlArg.arguments[0])
      ) {
        const baseArg = urlArg.arguments[1];
        if (baseArg && ts.isPropertyAccessExpression(baseArg) && baseArg.name.text === 'url' && ts.isMetaProperty(baseArg.expression)) {
          const resolved = resolveModule(file, urlArg.arguments[0].text, root, aliases);
          if (resolved) workers.push({ key: resolved, file: resolved, query: '', loadId: `${resolved}?once` });
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return { imports, workers };
}

function collectGraph(
  startFiles: readonly string[],
  root: string,
  aliases: readonly Alias[],
  dev: boolean,
  edgeCache: Map<string, { imports: string[]; workers: WorkerRef[] }>,
  workerContext?: { readonly workerFile: string; readonly crewGives: ReadonlySet<string> },
): { files: string[]; workers: WorkerRef[] } {
  const seenFiles = new Set<string>();
  const foundWorkers = new Map<string, WorkerRef>();
  const queue = [...startFiles];
  for (let index = 0; index < queue.length; index++) {
    const current = queue[index]!;
    if (seenFiles.has(current)) continue;
    seenFiles.add(current);
    const kept = workerContext && current.endsWith('/plug.ts')
      ? keptPlugKeysFor(workerContext.workerFile, current, root, workerContext.crewGives)
      : undefined;
    const cacheKey = kept ? `${current}|${[...kept].sort().join(',')}` : current;
    let edges = edgeCache.get(cacheKey);
    if (!edges) {
      edges = scanModule(current, root, aliases, dev, kept);
      edgeCache.set(cacheKey, edges);
    }
    for (const worker of edges.workers) foundWorkers.set(worker.key, worker);
    for (const next of edges.imports) {
      if (!seenFiles.has(next)) queue.push(next);
    }
  }
  return { files: [...seenFiles], workers: [...foundWorkers.values()] };
}

export function workerReachableModules(
  workerFile: string,
  root: string,
  aliases: readonly Alias[] = [],
  dev = false,
): { files: string[]; spawnedWorkers: string[] } {
  const normalizedRoot = toPosix(resolve(root));
  const full = toPosix(isAbsolute(workerFile) ? workerFile : resolve(normalizedRoot, workerFile));
  const crewGives = jobFaceClosure(normalizedRoot);
  const { files, workers } = collectGraph([full], normalizedRoot, aliases, dev, new Map(), { workerFile: full, crewGives });
  return {
    files: files.map(file => toPosix(relative(normalizedRoot, file))).sort(),
    spawnedWorkers: workers.map(worker => toPosix(relative(normalizedRoot, worker.file))).sort(),
  };
}

export function workerOrder(entries: readonly string[], root: string, aliases: readonly Alias[] = [], dev = false): WorkerPlan[] {
  const normalizedRoot = toPosix(resolve(root));
  const normalizedEntries = entries.map(entry => toPosix(isAbsolute(entry) ? entry : resolve(normalizedRoot, entry)));
  const edgeCache = new Map<string, { imports: string[]; workers: WorkerRef[] }>();
  const crewGives = jobFaceClosure(normalizedRoot);
  const allWorkers = new Map<string, WorkerRef>();
  const dependencies = new Map<string, Set<string>>();
  const queue = collectGraph(normalizedEntries, normalizedRoot, aliases, dev, edgeCache).workers;
  for (const ref of queue) allWorkers.set(ref.key, ref);
  for (let index = 0; index < queue.length; index++) {
    const ref = queue[index]!;
    const children = collectGraph([ref.file], normalizedRoot, aliases, dev, edgeCache, { workerFile: ref.file, crewGives }).workers;
    const deps = new Set<string>();
    for (const child of children) {
      if (child.file === ref.file) continue;
      deps.add(child.key);
      if (!allWorkers.has(child.key)) {
        allWorkers.set(child.key, child);
        queue.push(child);
      }
    }
    dependencies.set(ref.key, deps);
  }

  const ordered: WorkerPlan[] = [];
  const visited = new Set<string>();
  const visitingFiles: string[] = [];
  const visit = (ref: WorkerRef) => {
    if (visited.has(ref.key)) return;
    visitingFiles.push(ref.file);
    const neededKeys = [...(dependencies.get(ref.key) ?? [])].sort();
    for (const depKey of neededKeys) {
      const dep = allWorkers.get(depKey)!;
      const cycleStart = visitingFiles.indexOf(dep.file);
      if (cycleStart >= 0) {
        const cycle = [...visitingFiles.slice(cycleStart), dep.file];
        throw Error('Workers that start each other cannot be bundled: ' + cycle.map(file => relative(normalizedRoot, file)).join(' -> '));
      }
      visit(dep);
    }
    visitingFiles.pop();
    visited.add(ref.key);
    ordered.push({ ...ref, needs: neededKeys });
  };

  for (const ref of [...allWorkers.values()].sort((left, right) => left.key < right.key ? -1 : 1)) {
    visit(ref);
  }
  return ordered;
}

type Tree = { type?: string; [key: string]: unknown };
function* workersIn(tree: unknown): Generator<string> {
  if (Array.isArray(tree)) { for (const item of tree) yield* workersIn(item); return; }
  if (!tree || typeof tree !== 'object') return;
  const node = tree as Tree, name = (value: unknown) => (value as Tree | undefined)?.name;
  if (node.type === 'NewExpression' && name(node.callee) === 'Worker') {
    const [url] = node.arguments as Tree[];
    const [path] = url?.type === 'NewExpression' && name(url.callee) === 'URL' ? url.arguments as Tree[] : [];
    if (typeof path?.value === 'string' && path.value.startsWith('.')) yield path.value;
  }
  for (const child of Object.values(node)) yield* workersIn(child);
}

function inputEntries(input: unknown, root: string): string[] {
  const raw = typeof input === 'string' ? [input] : Array.isArray(input) ? input : input && typeof input === 'object' ? Object.values(input) : [];
  return raw.filter((value): value is string => typeof value === 'string').map(entry => toPosix(isAbsolute(entry) ? entry : resolve(root, entry)));
}

// source: MEASURED, a heap snapshot of a build of four workers (2 January 2027): Vite keeps the files that a worker sends until the page is written, and the two deprecated names that Rollup gives each are read through the options of that bundle, whose plugins hold its whole graph. Each worker that was the last to send some file stayed in memory with all its modules
function letGo(file: Rollup.OutputAsset) {
  Object.defineProperties(file, { name: { value: file.names[0], enumerable: true, configurable: true }, originalFileName: { value: file.originalFileNames[0] ?? null, enumerable: true, configurable: true } });
}

export function workersOnce(root: string) {
  const normalizedRoot = toPosix(resolve(root));
  const made = new Map<string, Promise<void>>();
  const waits = new Map<string, Set<string>>();
  let line: Promise<void> = Promise.resolve();
  const chain = (from: string, to: string, seen = new Set<string>()): string[] | undefined => {
    if (from === to) return [from];
    if (seen.has(from)) return;
    seen.add(from);
    for (const next of waits.get(from) ?? []) {
      const rest = chain(next, to, seen);
      if (rest) return [from, ...rest];
    }
  };
  return (): Plugin => {
    let isWorker = false;
    let dev = false;
    let own = 'page';
    let aliases: readonly Alias[] = [];
    let entries: string[] = [];
    return {
      name: 'workers-once',
      apply: 'build',
      configResolved(config) {
        isWorker = config.isWorker;
        dev = !!config.env.DEV;
        aliases = config.resolve.alias;
      },
      options({ input }) {
        if (isWorker) {
          if (typeof input === 'string') own = toPosix(input);
        } else {
          entries = inputEntries(input, normalizedRoot);
        }
      },
      buildStart: {
        order: 'post',
        sequential: true,
        async handler() {
          if (isWorker) return;
          const plans = workerOrder(entries, normalizedRoot, aliases, dev);
          for (const plan of plans) {
            if (made.has(plan.key)) continue;
            const work = this.load({ id: plan.loadId }).then(() => {});
            made.set(plan.key, work);
            await work;
          }
        },
      },
      generateBundle: {
        order: 'post',
        handler(_, bundle) {
          if (isWorker) for (const file of Object.values(bundle)) if (file.type === 'asset') letGo(file);
        },
      },
      load(id) {
        if (!id.endsWith('?once')) return;
        const file = id.slice(0, -5);
        return `new Worker(new URL(${JSON.stringify('./' + basename(file))}, import.meta.url), { type: 'module' });`;
      },
      async transform(code, id) {
        if (id.endsWith('?once') || !code.includes('new Worker')) return;
        for (const path of workersIn(this.parse(code))) {
          const file = toPosix(resolve(dirname(id), path));
          if (file === own) continue;
          const round = chain(file, own);
          if (round) throw Error('Workers that start each other cannot be bundled: ' + [own, ...round].map(entry => relative(normalizedRoot, entry)).join(' -> '));
          waits.set(own, (waits.get(own) ?? new Set()).add(file));
          const bundle = () => {
            let had = made.get(file);
            if (!had) made.set(file, had = this.load({ id: `${file}?once` }).then(() => {}));
            return had;
          };
          if (isWorker) { await bundle(); continue; }
          const turn = line.then(bundle);
          line = turn.catch(() => {});
          await turn;
        }
      },
    };
  };
}
