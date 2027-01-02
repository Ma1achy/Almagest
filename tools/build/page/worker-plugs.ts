import { existsSync, readFileSync, statSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';
import type { Plugin } from 'vite';
import { filesOf } from '../../cli/twin/file-patterns.mjs';

const COMMON_PLUG_KEYS = ['id', 'name', 'ticket', 'onlyWith', 'laws', 'causes', 'reads'] as const;
const DEFAULT_WORKER_PLUG_KEYS: ReadonlySet<string> = new Set([...COMMON_PLUG_KEYS, 'gives', 'changes']);
const WORKER_PLUG_KEPT: Readonly<Record<string, ReadonlySet<string>>> = {
  'src/session/workers/crew.worker.ts': new Set([...COMMON_PLUG_KEYS, 'jobs', 'gives', 'changes']),
  'src/session/workers/address.worker.ts': new Set([...COMMON_PLUG_KEYS, 'world', 'gives', 'changes']),
  'src/search/find/match.worker.ts': new Set([...COMMON_PLUG_KEYS, 'fields', 'gives', 'changes']),
  'src/ui/agent/apart.worker.ts': new Set([...COMMON_PLUG_KEYS, 'verbs', 'gives', 'changes', 'fields', 'views']),
  'src/ui/field/grid/field.worker.ts': new Set([...COMMON_PLUG_KEYS, 'fields', 'gives', 'changes']),
};

export const FORBIDDEN_IN_WORKERS: Readonly<{
  readonly all: readonly RegExp[];
  readonly ofThePage: readonly RegExp[];
  readonly byWorker: Readonly<Record<string, readonly RegExp[]>>;
}> = {
  all: [
    /^src\/(?:engine\/render\/(?:motion\/pass|waters\/pass|things\/host|star-life\/host|matter\/surface\/picture)|kinds\/.+\/(?:host|picture|pass))\.gpu\.ts$/,
    /^src\/(?:engine|kinds|session)\/.*\/doctor\.ts$/,
  ],
  ofThePage: [
    /^src\/(?:app|ui)\/(?!.*\/plug\.ts$)/,
    /^src\/session\/agent-tools\/(?!plug\.ts$)/,
    /^src\/(?:session\/(?:profile|substances)\/.*\.dev\.ts|session\/surface\/readings\.dev\.ts|engine\/render\/views\/debug\/views\.dev\.ts)$/,
  ],
  byWorker: {
    'src/session/workers/crew.worker.ts': [
      /\.gpu\.ts$/,
      /^src\/search\/find\/match\.worker\.ts$/,
      /^src\/universe\/catalogue\/query\.worker\.ts$/,
      /^src\/makers\/cosmos\/galaxy\/subsystems\/near\/groups\.worker\.ts$/,
    ],
    'src/search/find/match.worker.ts': [
      /\.gpu\.ts$/,
      /\.dev\.(?:ts|mjs)$/,
      /^src\/universe\/catalogue\/query\.worker\.ts$/,
      /^src\/makers\/cosmos\/galaxy\/subsystems\/near\/groups\.worker\.ts$/,
    ],
  },
};

// source: OURS, the two workers of the developer: one answers the verbs that take long, one samples a field on a grid, each with these files of the page and no others
const PAGE_FILES_READ: Readonly<Record<string, ReadonlySet<string>>> = {
  'src/ui/agent/apart.worker.ts': new Set([
    'src/engine/render/views/debug/views.dev.ts',
    'src/session/agent-tools/answer.ts',
    'src/session/agent-tools/plugs.dev.ts',
    'src/session/agent-tools/until.dev.ts',
    'src/session/agent-tools/visit.dev.ts',
    'src/session/agent-tools/what.dev.ts',
    'src/session/agent-tools/why.dev.ts',
    'src/session/profile/frame-line.dev.ts',
    'src/session/profile/spikes.dev.ts',
    'src/session/substances/places.dev.ts',
    'src/session/substances/sheet.dev.ts',
    'src/session/surface/readings.dev.ts',
  ]),
  'src/ui/field/grid/field.worker.ts': new Set([
    'src/session/agent-tools/answer.ts',
    'src/ui/drawing/rows/spectrum.dev.ts',
    'src/ui/inspect/diagnostic-options.mjs',
    'src/ui/place/ground-edge.dev.ts',
    'src/ui/verb-parse.dev.mjs',
    'src/ui/verbs.mjs',
  ]),
};

const toPosix = (filePath: string) => filePath.split(sep).join('/');
const cleanUrl = (id: string) => {
  const index = id.indexOf('?');
  return index >= 0 ? id.slice(0, index) : id;
};

function propertyKeyName(property: ts.ObjectLiteralElementLike): string | null {
  if (ts.isSpreadAssignment(property)) return null;
  const { name } = property;
  if (!name) return null;
  if (ts.isIdentifier(name) || ts.isStringLiteralLike(name)) return name.text;
  return null;
}

function defaultExportObject(sourceFile: ts.SourceFile): ts.ObjectLiteralExpression | null {
  const statement = sourceFile.statements.find(item => ts.isExportAssignment(item) && !item.isExportEquals);
  if (!statement || !ts.isExportAssignment(statement)) return null;
  let expression: ts.Expression = statement.expression;
  while (ts.isSatisfiesExpression(expression) || ts.isAsExpression(expression) || ts.isParenthesizedExpression(expression)) {
    expression = expression.expression;
  }
  return ts.isObjectLiteralExpression(expression) ? expression : null;
}

export function stripPlugSource(code: string, keptKeys: ReadonlySet<string>): string {
  const sourceFile = ts.createSourceFile('plug.ts', code, ts.ScriptTarget.Latest, false);
  const object = defaultExportObject(sourceFile);
  if (!object) return code;
  const keptProperties = object.properties.filter(property => {
    const key = propertyKeyName(property);
    return key === null || keptKeys.has(key);
  });
  if (keptProperties.length === object.properties.length) return code;
  const body = keptProperties.map(property => '  ' + code.slice(property.getStart(sourceFile), property.getEnd())).join(',\n');
  const replacement = body ? `{\n${body}\n}` : '{}';
  return code.slice(0, object.getStart(sourceFile)) + replacement + code.slice(object.getEnd());
}

export function jobFaceClosure(root: string): ReadonlySet<string> {
  const normalizedRoot = toPosix(resolve(root));
  const srcRoot = join(normalizedRoot, 'src');
  if (!existsSync(srcRoot) || !statSync(srcRoot).isDirectory()) return new Set();
  const plugPaths = filesOf(srcRoot, '**/plug.ts').map(rel => toPosix(join('src', rel)));
  const infoByPlug = new Map<string, { reads: string[]; hasJobs: boolean }>();
  const ownerByFace = new Map<string, string>();
  for (const relPath of plugPaths) {
    const fullPath = join(normalizedRoot, relPath);
    const sourceFile = ts.createSourceFile(relPath, readFileSync(fullPath, 'utf8'), ts.ScriptTarget.Latest, false);
    const object = defaultExportObject(sourceFile);
    if (!object) continue;
    let hasJobs = false;
    const reads: string[] = [];
    for (const property of object.properties) {
      const key = propertyKeyName(property);
      if (key === 'jobs') hasJobs = true;
      if (key === 'reads' && ts.isPropertyAssignment(property) && ts.isArrayLiteralExpression(property.initializer)) {
        for (const element of property.initializer.elements) {
          if (ts.isStringLiteralLike(element)) reads.push(element.text);
        }
      }
      if (key === 'gives' && ts.isPropertyAssignment(property) && ts.isObjectLiteralExpression(property.initializer)) {
        for (const faceProperty of property.initializer.properties) {
          const face = propertyKeyName(faceProperty);
          if (face) ownerByFace.set(face, relPath);
        }
      }
    }
    infoByPlug.set(relPath, { reads, hasJobs });
  }
  const needed = new Set<string>();
  const queue: string[] = [];
  for (const [relPath, info] of infoByPlug) {
    if (info.hasJobs) {
      needed.add(relPath);
      queue.push(relPath);
    }
  }
  for (let index = 0; index < queue.length; index++) {
    const info = infoByPlug.get(queue[index]!);
    if (!info) continue;
    for (const face of info.reads) {
      const owner = ownerByFace.get(face);
      if (owner && !needed.has(owner)) {
        needed.add(owner);
        queue.push(owner);
      }
    }
  }
  return needed;
}

export function keptPlugKeysFor(
  workerFile: string,
  plugFile: string,
  root: string,
  crewGives?: ReadonlySet<string>,
): ReadonlySet<string> {
  const normalizedRoot = toPosix(resolve(root));
  const toRel = (file: string) => toPosix(isAbsolute(file) ? relative(normalizedRoot, file) : file);
  const workerRel = toRel(workerFile);
  const plugRel = toRel(plugFile);
  const base = WORKER_PLUG_KEPT[workerRel] ?? DEFAULT_WORKER_PLUG_KEYS;
  if (workerRel === 'src/session/workers/crew.worker.ts' && crewGives && crewGives.size > 0 && !crewGives.has(plugRel)) {
    const trimmed = new Set(base);
    trimmed.delete('gives');
    return trimmed;
  }
  return base;
}

export function forbiddenWorkerModules(workerRelPath: string, moduleRelPaths: readonly string[]): string[] {
  const normalizedWorker = toPosix(workerRelPath);
  const patterns = [
    ...FORBIDDEN_IN_WORKERS.all,
    ...(FORBIDDEN_IN_WORKERS.byWorker[normalizedWorker] ?? []),
  ];
  // source: OURS, a worker stands beside the files it is made of
  const ownFolder = normalizedWorker.slice(0, normalizedWorker.lastIndexOf('/') + 1), reads = PAGE_FILES_READ[normalizedWorker];
  const isOfThePage = (modulePath: string) => !modulePath.startsWith(ownFolder) && !reads?.has(modulePath) && FORBIDDEN_IN_WORKERS.ofThePage.some(pattern => pattern.test(modulePath));
  return moduleRelPaths
    .map(toPosix)
    .filter(modulePath => patterns.some(pattern => pattern.test(modulePath)) || isOfThePage(modulePath))
    .sort();
}

export function workerPlugs() {
  const closures = new Map<string, ReadonlySet<string>>();
  const closureFor = (root: string) => {
    let found = closures.get(root);
    if (!found) {
      found = jobFaceClosure(root);
      closures.set(root, found);
    }
    return found;
  };
  return (): Plugin => {
    let isWorker = false;
    let activeRoot = '';
    let workerFile = '';
    return {
      name: 'worker-plugs',
      apply: 'build',
      configResolved(config) {
        isWorker = config.isWorker;
        activeRoot = toPosix(resolve(config.root));
      },
      options({ input }) {
        if (isWorker && typeof input === 'string') workerFile = toPosix(input);
      },
      transform(code, id) {
        if (!isWorker || !workerFile) return;
        const clean = toPosix(cleanUrl(id));
        if (!clean.endsWith('/plug.ts')) return;
        const kept = keptPlugKeysFor(workerFile, clean, activeRoot, closureFor(activeRoot));
        const stripped = stripPlugSource(code, kept);
        return stripped === code ? null : { code: stripped, map: { mappings: '' } };
      },
    };
  };
}
