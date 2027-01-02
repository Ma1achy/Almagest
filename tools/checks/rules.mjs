import { MATH_SAYS, mathPlaces } from './architecture/math.mjs';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { bareImports, drawing, worldFiles } from './architecture/bare-imports.mjs';
import { slopAgainst, slopCounts, SLOP_SAYS } from './slop/index.mjs';
import { FAILURE_SAYS, failurePlaces } from './code/failures.mjs';
import { FALLBACK_SAYS, fallbackPlaces } from './code/fallbacks.mjs';
import { PLUG_SAYS, isPlug, plugPlaces, TABLES } from './architecture/plug.mjs';
import { CARD_READS_SAYS, cardReads } from './architecture/card-reads.mjs';
import { STOPWATCH_SAYS, stopwatchPlaces } from './code/stopwatch.mjs';
import { MARCH_SAYS, marchPlaces } from './wgsl/marches.mjs';
import { OPERATOR_SAYS, operatorPlaces } from './wgsl/operators.mjs';
import { HOOK_SAYS, hookPlaces } from './wgsl/hooks.mjs';
import { PROGRAM_SAYS, programPlaces } from './wgsl/entries.mjs';
import { APART_SAYS, apartPlaces } from './wgsl/apart.mjs';
import { COMMAND_SAYS, commandPlaces } from './code/commands.mjs';
import { PRIVATE_SAYS, privatePlaces } from './code/private.mjs';
import { SWITCH_SAYS, openSwitches, programOf } from './code/switches.mjs';
import { kindOf, groupFaults, makerPlaces } from './architecture/groups.mjs';
import { trackedFiles, trackedPaths } from './tracked.mjs';
import { rustModulePlaces } from './moves/modules.mjs';
import { STRUCTURE_SAYS, structurePlaces, toolImports } from './moves/structure.mjs';
import { writeCounts, writeRules } from './lists.mjs';
import { searchedTexts } from './slop/comments.mjs';
import { treeOf } from './parsed.mjs';
import { ASKED_NAME_SAYS, askedNames } from './code/asked-names.mjs';
import { CAST_TAKE_SAYS, castTakes } from './code/cast-takes.mjs';
import { HOARD_SAYS, hoardPlaces } from './code/hoards.mjs';
import { BARE_CALL_SAYS, bareCallPlaces } from './code/bare-calls.mjs';
import { LIMIT_SAYS, limitPlaces } from './architecture/limits.mjs';
import { CATALOGUE_SAYS, cataloguePlaces } from './architecture/catalogues.mjs';
import { COSMOLOGY_SAYS, cosmologyPlaces } from './architecture/cosmology.mjs';
import { WORLD_RECIPE_SAYS, worldRecipePlaces } from './architecture/world-recipe.mjs';
import { REGISTRY_SAYS, registryPlaces } from './architecture/registries.mjs';
import { SYSTEM_SAYS, systemPlaces } from './architecture/systems.mjs';
import { entryPlaces, MACHINERY_SAYS, machineryPlaces } from './architecture/machinery.mjs';
import { LIGHT_LAW_SAYS, lightLawPlaces } from './architecture/light-laws.mjs';
import { PHYSICS_SAYS, physicsPlaces } from './architecture/physics-layers.mjs';
import { ENGINE_SAYS, enginePlaces } from './architecture/engine-layers.mjs';
import { resolveRuntime as resolved, triageRules } from './architecture/triage.mjs';
import { STUFF_SAYS, stuffPlaces } from './code/stuffs.mjs';
import { SUFFIX_SAYS, suffixPlaces } from './architecture/suffixes.mjs';
import { TOOL_SAYS, toolsPlaces } from './code/tools/index.mjs';
import { THREAD_SAYS, threadPlaces } from './architecture/threads.mjs';

/** The layers of src, lowest first: each imports only from its own and from those before it. */
export const LAYERS = [['core'], ['generated'], ['universe'], ['makers'], ['engine'], ['kinds'], ['session', 'journey', 'names', 'search', 'guide', 'observe'], ['ui', 'app']];
const PAGE = LAYERS.at(-1), layerOf = file => LAYERS.findIndex(l => l.includes(part(file)));
const STORAGE = new Set(['localStorage', 'sessionStorage', 'indexedDB']);
const GLOBALS = new Set(['globalThis', 'window', 'self']);

export const PHYSICS = {
  'src/core/physics/dynamics/units.ts': new Set(['G', 'H0']),
  'src/core/physics/light/spectrum/domain.ts': new Set(['C', 'H', 'KB', 'ME', 'MP', 'QE', 'EV', 'PC']),
  'src/universe/systems/record.ts': new Set(['AU']),
  'src/kinds/cosmos/primordial/background/sky.ts': new Set(['T0']),
  'src/kinds/life/microscopic/motion.ts': new Set(['KB']),
  'src/engine/sound/medium/air.ts': new Set(['R', 'KB', 'M']),
  'src/engine/simulate/light/lens/mass/fields.ts': new Set(['C']),
  'src/engine/sound/medium/dense-co2.ts': new Set(['R', 'KB', 'M']),
  'src/guide/atlas/laws.ts': new Set(['G', 'SB', 'ME', 'RE', 'MS', 'RS', 'AU', 'KB', 'MU', 'mu']),
  'src/makers/life/fauna/aloft/air.ts': new Set(['R', 'KB']),
  'src/makers/life/alien/rock-world/air.ts': new Set(['R', 'KB', 'M']),
  'src/makers/life/alien/habitats/laws.ts': new Set(['G', 'SB', 'AU']),
};

export const TIMERS = new Set(['src/ui/picture/download.ts', 'src/ui/drawing/glass.ts']);

/** The new engine, and what keeps one galaxy or one system on show at a time. */
const NEW = /^src\/(engine\/(bare|flat|level|world|web)[\w.-]*|session\/(bare\/.+|flight-[\w-]+|universe-flight|galaxy-frame)|app\/(bare|flight|live-flight)[\w.-]*)\.ts$|^(?:src\/app\/views\/(?:controls\.ts|handles\.ts|inspect\.ts|key\.ts|page\.ts|picture\.ts|cards\.ts)|src\/app\/flight\/(?:course\.ts|eye\.ts|hands\.ts|pick\.ts|steer\.ts)|src\/app\/(?:settings\.ts|title\.ts|world\.ts|main\.ts)|src\/app\/measure\/frame\/(?:late\.ts)|src\/engine\/(?:choice\.ts|questions\.ts|render\.ts)|src\/engine\/debug-picture\/(?:cells\.ts|passes\.ts|rows\.ts|scene\.ts|sphere\.ts|stars\.ts|targets\.ts|time\.ts|view\.ts|pass\.ts)|src\/engine\/level\/(?:galaxies\.ts|choice\.ts)|src\/engine\/waters\/(?:level\.ts)|src\/engine\/web\/(?:mark-address\.ts|marks\.ts|sea\.ts|tree\.ts)|src\/engine\/frame\/(?:world\.ts)|src\/session\/workers\/(?:address\.worker\.ts|crew\.worker\.ts|star\.worker\.ts|bytes\.ts)|src\/session\/(?:bodies\.ts|frames\.ts|levels\.ts|selection\.ts|index\.ts|skeletons\.ts|world\.ts|until-loaded\.ts)|src\/session\/inquiry\/(?:cause-panel\.ts|causes\.ts|galaxy\.ts|laws\.ts|pick\.ts|index\.ts|picture-point\.ts)|src\/session\/saving\/(?:changes\.ts|kept-changes\.ts)|src\/session\/field\/(?:ask\.ts|crew\.ts|draw\.ts|pointer\.ts|queue\.ts|scale\.ts|view\.ts)|src\/session\/flight\/(?:galaxy-eye\.ts|travel\.ts|load\.ts|marks\.ts|web\.ts)|src\/session\/things\/(?:held-ground\.ts|crew\.ts|index\.ts)|src\/session\/views\/(?:panels\.ts|index\.ts)|src\/session\/galaxy\/(?:numbered-star\.ts|frame\.ts)|src\/session\/map\/(?:ink\.ts|names\.ts|paths\.ts|rows\.ts)|src\/session\/web\/(?:reach\.ts))$|^(?:src\/engine\/frame\/(?:choice\.ts|questions\.ts|render\.gpu\.ts)|src\/engine\/debug-picture\/(?:pass\.gpu\.ts|passes\.gpu\.ts|rows\.gpu\.ts|targets\.gpu\.ts|time\.gpu\.ts)|src\/engine\/star-life\/(?:level\.ts)|src\/engine\/level\/(?:system\.ts|web\.ts|world\.ts)|src\/engine\/web\/(?:work\.ts|marks\.gpu\.ts)|src\/session\/workers\/(?:address\.ts|crew\.ts)|src\/session\/saving\/(?:change-level\.ts)|src\/session\/galaxy\/(?:galaxies\.ts)|src\/session\/things\/(?:ground\.ts)|src\/session\/views\/(?:words\.ts|view-words\.ts)|src\/session\/map\/(?:charts\.ts)|src\/session\/web\/(?:stream\.ts))$|^(?:src\/engine\/render\/debug-picture\/(?:cells\.ts|pass\.gpu\.ts|passes\.gpu\.ts|rows\.gpu\.ts|scene\.ts|sphere\.ts|stars\.ts|targets\.gpu\.ts|time\.gpu\.ts|view\.ts)|src\/engine\/render\/frame\/(?:choice\.ts|questions\.ts|render\.gpu\.ts|world\.ts)|src\/engine\/render\/level\/(?:choice\.ts|galaxies\.ts|system\.ts|web\.ts|world\.ts)|src\/engine\/render\/star-life\/(?:level\.ts)|src\/engine\/render\/waters\/(?:level\.ts)|src\/engine\/render\/web\/(?:mark-address\.ts|marks\.gpu\.ts|sea\.ts|tree\.ts))$|^(?:src\/engine\/simulate\/web\/(?:work\.ts))$|^(?:src\/app\/measure\/frame\/(?:late\.dev\.ts)|src\/app\/views\/(?:cards\.dev\.ts|controls\.dev\.ts|handles\.dev\.ts|inspect\.dev\.ts|key\.dev\.ts|page\.dev\.ts|picture\.dev\.ts)|src\/session\/flight\/(?:load\.dev\.ts|marks\.dev\.ts)|src\/session\/views\/(?:index\.dev\.ts|panels\.dev\.ts|view-words\.dev\.ts)|src\/session\/workers\/(?:bytes\.dev\.ts))$|^(?:src\/engine\/render\/debug-picture\/surface\/(?:sphere\.ts)|src\/engine\/render\/debug-picture\/points\/(?:stars\.ts)|src\/engine\/render\/debug-picture\/rows\/(?:upload\.gpu\.ts))$/;
const STAGE = { has: file => /^src\/session\/((universe|star-system|renderer-session)\.ts$|old-stage\/)|^(?:src\/session\/star-systems\/(?:system\.ts))$/.test(file) };

const part = (file, n = 1) => file.split('/')[n];


/** What each rule says to whoever breaks it. */
export const SAYS = {
  ...STRUCTURE_SAYS, ...BARE_CALL_SAYS,
  'rust-mod-name': 'A Rust module uses the name of its file. Use the filename in mod and in every reference to it.',
  layer: `Each folder of src imports only from those before it: ${LAYERS.map(l => l.filter(n => !n.includes('.')).join(' ')).join(', ')}. Hand the value in, or move the shared part down.`,
  place: 'This folder is not part of the layout. Put the file into one of the folders AGENTS.md names.',
  cosmos: 'Cosmos makers cannot import life or built. Put common inputs in shared or pass them in from the caller.',
  kinds: 'A kind imports no other kind. Move what both need into src/engine or a folder of its own beside the kinds.',
  chance: 'Math.random gives another world each time. Draw from a seeded stream (src/universe/stream/names.ts).',
  exact: 'Each machine rounds the last bit of this its own way, so a seed would make another universe there. Use src/core/math/det.ts: whole(x, n) for a whole power, two(k) for one of 2.',
  clock: 'Time is an input. Take the moment as an argument from the caller; the page reads the clock.',
  bare: 'The first load or a worker pulls in a shader, a film or a lens table. Open it on demand with import(), as a plug opens its picture.',
  world: 'What the world knows of a kind reaches no shader and no device. Leave the drawing in the kind\'s index.ts, and import other files\' plain parts.',
  stage: 'The new engine holds no current galaxy, system or scene, and asks nobody who does. Take what is near from the one tree of the world.',
  frame: 'The id of a frame is the address of what stands there. With a name of its own two of them would be one place.',
  storage: 'Only the page keeps things in the browser. Take a small store { get, set } as an argument.',
  short: 'The length of a name follows its reach. Give an exported name a plain or descriptive word; symbols of physics stay inside their formula.',
  'retired-splat': 'Splats belong only to lens defocus. Name the point source or physical field the code actually handles.',
  unchecked: 'The type check passes over this place, so a name that is not there stops the page and nobody says so before. Take the marker out and mend what the check then says.',
  timer: 'A timer hides a missing event or polls for work. Answer on the completion promise, message or animation frame instead.',
  ...ENGINE_SAYS,
  ...CATALOGUE_SAYS,
  ...COSMOLOGY_SAYS,
  ...LIMIT_SAYS,
  ...HOARD_SAYS, ...ASKED_NAME_SAYS, ...CAST_TAKE_SAYS, ...CARD_READS_SAYS,
  ...FALLBACK_SAYS, ...MACHINERY_SAYS, ...REGISTRY_SAYS, ...SYSTEM_SAYS, ...WORLD_RECIPE_SAYS,
  ...MATH_SAYS,
  ...LIGHT_LAW_SAYS,
  ...PHYSICS_SAYS,
  ...SUFFIX_SAYS, ...STUFF_SAYS, ...THREAD_SAYS,
  ...FAILURE_SAYS,
  ...PLUG_SAYS,
  ...SWITCH_SAYS,
  ...PRIVATE_SAYS,
  ...COMMAND_SAYS,
  ...STOPWATCH_SAYS, ...MARCH_SAYS, ...OPERATOR_SAYS, ...APART_SAYS, ...HOOK_SAYS, ...PROGRAM_SAYS,
  ...TOOL_SAYS,
};

function insideType(node) {
  for (let p = node.parent; p; p = p.parent) {
    if (ts.isTypeNode(p) || ts.isInterfaceDeclaration(p) || ts.isTypeAliasDeclaration(p)) return true;
  }
  return false;
}

function isGlobalNamed(expr, name) {
  return (ts.isIdentifier(expr) && expr.text === name)
    || (ts.isPropertyAccessExpression(expr) && ts.isIdentifier(expr.expression) && GLOBALS.has(expr.expression.text) && expr.name.text === name);
}

const cleanText = text => text.replace(/\s+/g, ' ').trim();

function* imports(tree, urls = false) {
  const stack = [tree];
  while (stack.length) {
    const n = stack.pop();
    if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier) yield [n.moduleSpecifier.text, n];
    else if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword && n.arguments[0] && ts.isStringLiteralLike(n.arguments[0])) yield [n.arguments[0].text, n];
    else if (urls && ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) yield [null, n];
    else if (urls && ts.isNewExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'URL' && n.arguments?.[0] && ts.isStringLiteralLike(n.arguments[0])) yield [n.arguments[0].text, n];
    else if (ts.isImportTypeNode(n) && ts.isLiteralTypeNode(n.argument) && ts.isStringLiteral(n.argument.literal)) yield [n.argument.literal.text, n];
    ts.forEachChild(n, c => { stack.push(c); });
  }
}

function* shortExports(tree, file) {
  if (file.startsWith('src/generated/') || /\.(?:gen|twin)\.ts$/.test(file)) return;
  const allowed = PHYSICS[file];
  const check = id => id && ts.isIdentifier(id) && id.text.length <= 2 && id.text !== 'PI' && !allowed?.has(id.text) ? [id] : [];
  const bindings = pat => {
    if (ts.isIdentifier(pat)) return check(pat);
    if (ts.isObjectBindingPattern(pat) || ts.isArrayBindingPattern(pat)) {
      return pat.elements.flatMap(e => ts.isBindingElement(e) ? bindings(e.name) : []);
    }
    return [];
  };
  for (const s of tree.statements) {
    const isExported = s.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword);
    if (isExported) {
      if ((ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s) || ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s) || ts.isEnumDeclaration(s) || ts.isModuleDeclaration(s)) && s.name) {
        for (const id of check(s.name)) yield id;
      } else if (ts.isVariableStatement(s)) {
        for (const d of s.declarationList.declarations) for (const id of bindings(d.name)) yield id;
      }
    } else if (ts.isExportDeclaration(s) && s.exportClause && ts.isNamedExports(s.exportClause)) {
      for (const e of s.exportClause.elements) for (const id of check(e.name)) yield id;
    }
  }
}

const USED = new Set([ts.SyntaxKind.PropertyAccessExpression, ts.SyntaxKind.NewExpression, ts.SyntaxKind.CallExpression, ts.SyntaxKind.VariableDeclaration, ts.SyntaxKind.Identifier]);
const NAMED = new Set([...STORAGE, 'setTimeout', 'setInterval']);

function* uses(tree, file) {
  const stack = [tree];
  while (stack.length) {
    const n = stack.pop();
    if (USED.has(n.kind) && (n.kind !== ts.SyntaxKind.Identifier || NAMED.has(n.text)) && !insideType(n)) {
      if (ts.isPropertyAccessExpression(n) && isGlobalNamed(n.expression, 'Math') && n.name.text === 'random') yield ['chance', n, n.getText(tree).slice(0, 60)];
      else if (ts.isPropertyAccessExpression(n) && isGlobalNamed(n.expression, 'Date') && n.name.text === 'now') yield ['clock', n, n.getText(tree).slice(0, 60)];
      else if (ts.isPropertyAccessExpression(n) && isGlobalNamed(n.expression, 'performance') && n.name.text === 'now') yield ['clock', n, n.getText(tree).slice(0, 60)];
      else if (ts.isNewExpression(n) && isGlobalNamed(n.expression, 'Date') && !n.arguments?.length) yield ['clock', n, n.getText(tree).slice(0, 60)];
      else if (ts.isCallExpression(n) && isGlobalNamed(n.expression, 'Date')) yield ['clock', n, n.getText(tree).slice(0, 60)];
      else if (ts.isVariableDeclaration(n) && ts.isObjectBindingPattern(n.name) && n.initializer && (isGlobalNamed(n.initializer, 'performance') || isGlobalNamed(n.initializer, 'Date'))
        && n.name.elements.some(e => (e.propertyName ?? e.name).getText(tree) === 'now')) yield ['clock', n, cleanText(n.getText(tree)).slice(0, 60)];
      else if (ts.isIdentifier(n) && STORAGE.has(n.text) && !ts.isPropertyAssignment(n.parent) && !ts.isPropertySignature(n.parent)) yield ['storage', n, n.getText(tree).slice(0, 60)];
      else if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'childFrame' && n.arguments[1] && ts.isObjectLiteralExpression(n.arguments[1])) {
        for (const p of n.arguments[1].properties) if (ts.isPropertyAssignment(p) && p.name.getText(tree) === 'id' && ts.isStringLiteral(p.initializer)) yield ['frame', p, p.getText(tree).slice(0, 60)];
      } else if (!TIMERS.has(file) && ts.isIdentifier(n) && (n.text === 'setTimeout' || n.text === 'setInterval')) {
        const p = n.parent;
        const propOnNonGlobal = ts.isPropertyAccessExpression(p) && p.name === n && !(ts.isIdentifier(p.expression) && GLOBALS.has(p.expression.text));
        const declaredName = (ts.isVariableDeclaration(p) || ts.isParameter(p) || ts.isPropertyDeclaration(p) || ts.isMethodDeclaration(p) || ts.isPropertyAssignment(p) || ts.isImportSpecifier(p) || ts.isBindingElement(p)) && p.name === n;
        if (!propOnNonGlobal && !declaredName) yield ['timer', n, n.text];
      }
    }
    ts.forEachChild(n, c => { stack.push(c); });
  }
}

const INEXACT = /^(a?(sin|cos|tan)h?|atan2|exp|expm1|pow|log|log10|log1p|log2|cbrt|hypot)$/;
const mathObject = node => node && ts.isIdentifier(node) && node.text === 'Math';

/** Arithmetic whose last bit the language leaves to the machine. */
function* inexact(tree) {
  const stack = [tree];
  while (stack.length) {
    const n = stack.pop();
    if (ts.isPropertyAccessExpression(n) && mathObject(n.expression) && INEXACT.test(n.name.text)) yield n.parent;
    else if (ts.isElementAccessExpression(n) && mathObject(n.expression) && ts.isStringLiteralLike(n.argumentExpression) && INEXACT.test(n.argumentExpression.text)) yield n.parent;
    else if (ts.isVariableDeclaration(n) && mathObject(n.initializer) && ts.isObjectBindingPattern(n.name) &&
      n.name.elements.some(element => INEXACT.test((element.propertyName ?? element.name).getText(tree).replace(/^['"]|['"]$/g, '')))) yield n;
    else if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.AsteriskAsteriskToken) yield n;
    ts.forEachChild(n, c => { stack.push(c); });
  }
}

/** Every place that breaks a rule. `files`: path from the root -> text. `key` names a place by its last folder and its text, not by its line or its place in the tree, so that moving folders changes nothing. */
export function barePage(files, roots) { return bareImports(files, imports, resolved, roots); }
export function worldOfKinds(files) { return bareImports(files, imports, resolved, worldFiles(files), drawing, 'world'); }

const SYSTEMS = LAYERS.findIndex(l => l.includes('session'));


const EXACT_PREFIXES = [
  'src/core/physics/orbits/',
  'src/core/physics/cosmology/',
  'src/core/math/',
  'src/makers/land/planet-sites/land/',
  'src/makers/land/planet-sites/living/',
  'src/makers/land/climate/',
  'src/makers/cosmos/small-bodies/',
  'src/makers/cosmos/galaxy/',
  'src/makers/life/flora/',
  'src/engine/simulate/life/',
  'src/kinds/land/planet/land/page/',
];
const EXACT_FILES = new Set([
  'src/core/random/chain.ts',
  'src/core/physics/dynamics/blast.ts',
  'src/core/physics/dynamics/friction.ts',
  'src/core/physics/dynamics/remnant.ts',
  'src/core/physics/light/dust/composition.ts',
  'src/core/physics/light/cie.ts',
  'src/core/physics/light/colour/pigment.ts',
  'src/core/physics/light/dust/grain.ts',
  'src/core/physics/light/emission/bands.ts',
  'src/core/physics/light/emission/lines.ts',
  'src/core/physics/light/gas/freefree.ts',
  'src/core/physics/light/gas/lines.ts',
  'src/core/physics/light/gas/recombination.ts',
  'src/core/physics/light/planck.ts',
  'src/core/physics/light/spectrum/abundances.ts',
  'src/core/physics/light/spectrum/cosmic-rays.ts',
  'src/core/physics/light/spectrum/domain.ts',
  'src/core/physics/light/spectrum/opacity.ts',
  'src/core/physics/light/srgb.twin.ts',
  'src/core/physics/matter/substances/leaves.ts',
  'src/core/physics/matter/substances/wild.ts',
  'src/session/galaxy/star.ts',
  'src/session/star-systems/elements.ts',
  'src/core/physics/matter/vapour.ts',
  'src/makers/land/terrain/gradient.ts',
  'src/makers/land/terrain/craters-law.ts',
  'src/makers/land/terrain/craters-stamp.ts',
  'src/makers/land/terrain/noise.ts',
  'src/makers/land/terrain/rand.ts',
  'src/makers/land/waters/rivers/inland.ts',
  'src/makers/land/terrain/history/conditions.ts',
  'src/makers/land/terrain/history/laws.ts',
  'src/makers/land/terrain/history/minerals.ts',
  'src/makers/land/terrain/history/operators.ts',
  'src/makers/land/terrain/history/state.ts',
  'src/makers/land/terrain/history/world.ts',
]);
const isExactFile = (file, home) => home === 'universe' || EXACT_FILES.has(file) || EXACT_PREFIXES.some(p => file.startsWith(p));

const retiredSplat = text => /\b(?:splat[a-z]*|[a-z]+splat(?:s|ted|ting)?)\b/i.test(text
  .replace(/([a-z\d])([A-Z])/g, '$1 $2')
  .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
  .replaceAll('_', ' '));

export function places(files, bare = barePage(files), tables = files) {
  const out = [], near = f => f.split('/').slice(-2).join('/');
  for (const [file, text] of files) {
    if (file.startsWith('src/') && !file.startsWith('src/engine/render/camera/lens/')) {
      const note = (line, what) => out.push({ rule: 'retired-splat', file, line, key: `${near(file)}: ${what}`, what });
      if (retiredSplat(file)) note(1, 'uses the retired term in its path');
      text.split('\n').forEach((row, i) => {
        if (retiredSplat(row)) note(i + 1, 'uses the retired term in source');
      });
    }
    if (!/\.(ts|wgsl)$/.test(file) || file.endsWith('.d.ts')) continue;
    const tree = file.endsWith('.ts') ? treeOf(file, text) : null;
    const home = part(file), page = PAGE.includes(home), layer = isPlug(file) ? SYSTEMS : layerOf(file);
    const at = (rule, line, what) => out.push({ rule, file, line, key: `${near(file)}: ${what}`, what }), put = (rule, node, what) => at(rule, tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1, what);
    if (layer < 0 && !file.endsWith('.d.ts')) at('place', 1, 'stands outside the layout');
    const goes = (spec, line) => {
      const to = resolved(files, file, spec); if (!to) return;
      const what = `imports ${near(to)}`;
      if (layer >= 0 && layerOf(to) > layer) at('layer', line, what);
      else if (NEW.test(file) && STAGE.has(to)) at('stage', line, what);
      else if (kindOf(file) && kindOf(to) && kindOf(file) !== kindOf(to)) at('kinds', line, what);
    };
    if (!tree) { text.split('\n').forEach((l, i) => { const spec = /^\/\/\s*#import\s+(\S+)/.exec(l)?.[1]; if (spec) goes(spec, i + 1); }); continue; }
    text.split('\n').forEach((line, i) => { const marker = /^\s*(?:\/\/|\/\*)\s*(@ts-(?:nocheck|ignore|expect-error))/.exec(line)?.[1]; if (marker) at('unchecked', i + 1, marker); });
    for (const [spec, node] of imports(tree)) goes(spec, tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1);
    for (const id of shortExports(tree, file)) put('short', id, `exports ${id.text}`);
    if (isExactFile(file, home))
      for (const node of inexact(tree)) put('exact', node, node.getText(tree).slice(0, 60));
    for (const [rule, node, what] of uses(tree, file)) {
      if (rule === 'chance' || rule === 'frame' || rule === 'timer' || !page) put(rule, node, what);
    }
  }
  return out.concat(hoardPlaces(files), registryPlaces(files), fallbackPlaces(files), bareCallPlaces(files), hookPlaces(files), programPlaces(files), limitPlaces(files), lightLawPlaces(files), mathPlaces(files), cosmologyPlaces(files), cataloguePlaces(files), machineryPlaces(files), systemPlaces(files), worldRecipePlaces(files), physicsPlaces(files), makerPlaces(files), enginePlaces(files), suffixPlaces(files, resolved), threadPlaces(files), failurePlaces(files), marchPlaces(files), operatorPlaces(files), apartPlaces(files), stuffPlaces(files), plugPlaces(tables, imports, resolved), cardReads(files, resolved), bare.violations, worldOfKinds(files).violations);
}

/** New places, and entries of the list that no place answers to any more. */
export function against(list, found) {
  const left = [...list], fresh = [];
  for (const f of found) { const i = left.findIndex(l => l.rule === f.rule && l.key === f.key); if (i < 0) fresh.push(f); else left.splice(i, 1); }
  return { fresh, mended: left };
}

export function folderPlaces(files, paths = new Set(files.keys()), tree = files) {
  return [...structurePlaces(paths), ...rustModulePlaces(tree), ...toolImports(files, paths)];
}

export function hiddenSources(root) {
  const listed = execFileSync('git', ['ls-files', '-oi', '--exclude-standard', 'src', 'tests', 'tools'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
  return listed.split('\n').filter(f => /\.(ts|mjs|wgsl|rs|py|json)$/.test(f) && !/(^|\/)(node_modules|target|dist)\//.test(f));
}

export function read(root) {
  const files = new Map();
  const entry = join(root, 'index.html');
  if (existsSync(entry)) files.set('index.html', readFileSync(entry, 'utf8'));
  for (const d of readdirSync(join(root, 'src'), { recursive: true, withFileTypes: true })) {
    if (!d.isFile()) continue;
    if (/\.(bin|flow|r16f)$/.test(d.name)) {
      files.set(relative(root, join(d.parentPath, d.name)).split(sep).join('/'), '');
      continue;
    }
    if (!/\.(ts|mjs|mts|wgsl|json|txt|rs)$/.test(d.name)) continue;
    const path = join(d.parentPath, d.name); files.set(relative(root, path).split(sep).join('/'), readFileSync(path, 'utf8'));
  }
  return files;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), path = join(root, 'tools/checks/rules.json'), less = process.argv.includes('--less');
  const files = read(root), bare = barePage(files), program = programOf(root);
  const paths = trackedPaths(root), tree = trackedFiles(root, undefined, paths), nonSrc = new Map([...tree].filter(([path]) => !files.has(path)));
  const found = [...folderPlaces(files, paths, tree), ...places(files, bare, new Map([...files, ...TABLES.map(t => [t, readFileSync(join(root, t), 'utf8')])])), ...openSwitches(program, root), ...askedNames(program, root), ...cosmologyPlaces(nonSrc), ...machineryPlaces(nonSrc), ...entryPlaces(tree), ...privatePlaces(tree), ...commandPlaces(tree), ...stopwatchPlaces(tree), ...castTakes(tree), ...toolsPlaces(tree)], entry = ({ rule, key }) => ({ rule, key });
  const write = l => writeFileSync(path, writeRules(l));
  if (process.argv.includes('--list')) {
    const list = JSON.parse(readFileSync(path, 'utf8'));
    const report = triageRules(files, list, found);
    if (process.argv.includes('--json')) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(`rules.json: ${report.totals.total} entries (new engine: ${report.totals.new}, unreached: ${report.totals.unreached})`);
      console.log('\nCounts by kind (rule | total | new | unreached | rename | take apart):');
      for (const [rule, k] of Object.entries(report.byKind).sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0]))) {
        console.log(`  ${rule.padEnd(14)} ${String(k.total).padStart(4)} | new ${String(k.new).padStart(4)} | old unreached ${String(k.unreached).padStart(3)} | rename ${String(k.rename).padStart(4)} | take apart ${String(k['take apart']).padStart(4)}`);
      }
      if (!process.argv.includes('--counts')) {
        console.log('\nEvery entry of tools/checks/rules.json:');
        for (const r of report.rows) console.log(`  [${r.reach}] [${r.mend}] ${r.rule}: ${r.key} (${r.file}:${r.line})`);
      }
    }
    process.exit(0);
  }
  console.log(`Bare page and workers: ${bare.bytes} source bytes across ${bare.files.length} files`);
  if (!existsSync(path)) { write(found.map(entry)); console.log(`${found.length} places of today listed`); process.exit(0); }
  const list = JSON.parse(readFileSync(path, 'utf8')), { fresh, mended } = against(list, found);
  if (process.argv.includes('--add')) { write(list.concat(fresh.filter(f => process.argv.includes(f.rule)).map(entry))); process.exit(0); }
  const slim = list.filter(l => !mended.includes(l));
  if (less) write(slim);
  for (const f of fresh) console.error(`${f.file}:${f.line}: ${f.what}. ${SAYS[f.rule]}`);
  if (!less) for (const m of mended) console.error(`Mended, take it off the list with npm run rules -- --less: ${m.rule}, ${m.key}`);
  console.log(`${found.length} places, ${less ? slim.length : list.length} on the list, ${fresh.length} new`);
  const slopPath = join(root, 'tools/checks/slop/slop.json'), { counts, found: sloppy } = slopCounts(files, searchedTexts(root));
  const keep = () => writeFileSync(slopPath, writeCounts(counts));
  if (!existsSync(slopPath)) keep();
  const { worse, better } = slopAgainst(JSON.parse(readFileSync(slopPath, 'utf8')), counts);
  for (const { key, rule, may, has } of worse) {
    const where = sloppy.filter(p => p.rule === rule && p.key === key).map(p => p.at ?? `${p.file}:${p.line}`);
    console.error(`${key}: ${rule} ${has}, allowed ${may}. ${SLOP_SAYS[rule]} ${where.slice(0, 5).join(' ')}`);
  }
  if (less && !worse.length) keep();
  if (!less && better.length) console.error(`${better.length} counts are lower than allowed. Keep them so with npm run rules -- --less`);
  console.log(`${sloppy.length} places of slop, ${worse.length} counts too high`);
  const groups = [
    ...groupFaults('makers', readdirSync(join(root, 'src/makers'), { withFileTypes: true })),
    ...groupFaults('kinds', readdirSync(join(root, 'src/kinds'), { withFileTypes: true })),
  ];
  for (const fault of groups) console.error(fault);
  const hidden = hiddenSources(root);
  for (const file of hidden) console.error(`${file}: git ignores this source, so it is in no commit. Narrow the ignore line (git check-ignore -v ${file}) and add the file.`);
  process.exitCode = groups.length || hidden.length || fresh.length || worse.length || (!less && (mended.length || better.length)) ? 1 : 0;
}
