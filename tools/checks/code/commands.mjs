import ts from 'typescript';
import { treeOf } from '../parsed.mjs';

export const COMMAND_SAYS = {
  launch: 'Only tools/cli/browser/soft-browser.mjs starts a browser or a graphics device, behind the guard of tools/cli/gpu-safe. Use softBrowser, chipBrowser or openBrowser.',
  'by-name': 'This finds programs by name, and others run the same tools beside you. Keep the id of what you started, wait on it, and end that one.',
};

const OPENER = 'tools/cli/browser/soft-browser.mjs';
const STARTS = new Set(['launch', 'launchServer', 'launchPersistentContext', 'connectOverCDP']);
const BROWSER_MODULE = /^(?:playwright(?:-core)?|@playwright\/test|puppeteer(?:-core)?)$/;
const DEVICE_MODULE = /^(?:webgpu|dawn|@webgpu\/dawn|@kmamal\/gpu|puppeteer(?:-core)?|selenium-webdriver)$/;
const INSTALLED = /Google Chrome|\bchrome(?:\.exe)?\s+--|--headless\b|\bpw-browsers\b/;
const CHANNEL = /^(?:chrome|msedge|chromium)/;
const PLAIN_START = /\bsync_playwright\b|\basync_playwright\b|\bselenium\b|\bpyppeteer\b|\.launch\(\s*(?:headless|channel|args|\{|\))|\brequest_adapter(?:_sync)?\(/;
const BY_NAME = /\b(?:pkill|killall|pidof)\b|\bpgrep\b(?![^\n]*\s-P\b)|\btaskkill\b[^\n]*\/im\b|\bgrep\b[^\n]*\|[^\n]*\bkill\b|\bkill\b[^\n]*\$\([^)\n]*\bgrep\b/i;

const WORTH_READING = /playwright|request_adapter|launch|connectOverCDP|chrome|headless|channel|pw-browsers|webgpu['"]|dawn|kmamal|selenium|puppeteer|kill|pgrep|pidof/i;

const isText = n => ts.isStringLiteralLike(n) || n.kind === ts.SyntaxKind.TemplateHead || n.kind === ts.SyntaxKind.TemplateMiddle || n.kind === ts.SyntaxKind.TemplateTail;

function inScript(file, text, put) {
  const tree = treeOf(file, text), tool = !file.startsWith('src/');
  let browsers = tool;
  for (const s of tree.statements) if (ts.isImportDeclaration(s) && BROWSER_MODULE.test(s.moduleSpecifier.text)) browsers = true;
  const at = n => tree.getLineAndCharacterOfPosition(n.getStart(tree)).line + 1;
  const visit = n => {
    if (ts.isCallExpression(n)) {
      const to = n.expression, loads = to.kind === ts.SyntaxKind.ImportKeyword || ts.isIdentifier(to) && to.text === 'require';
      if (browsers && ts.isPropertyAccessExpression(to) && STARTS.has(to.name.text)) put('launch', at(n), `calls ${to.name.text}`);
      else if (loads && n.arguments[0] && ts.isStringLiteralLike(n.arguments[0]) && DEVICE_MODULE.test(n.arguments[0].text)) put('launch', at(n), `loads ${n.arguments[0].text}`);
    } else if (ts.isImportDeclaration(n) && DEVICE_MODULE.test(n.moduleSpecifier.text)) put('launch', at(n), `loads ${n.moduleSpecifier.text}`);
    else if (tool && ts.isPropertyAssignment(n) && n.name.getText(tree) === 'channel' && some(n.initializer, t => ts.isStringLiteralLike(t) && CHANNEL.test(t.text))) put('launch', at(n), 'names an installed browser');
    else if (isText(n)) {
      if (tool && INSTALLED.test(n.text)) put('launch', at(n), 'names an installed browser');
      if (BY_NAME.test(n.text) && !asksForChildren(n, tree)) put('by-name', at(n), 'finds a program by name');
    }
    ts.forEachChild(n, visit);
  };
  visit(tree);
}

const asksForChildren = (n, tree) => /^pgrep$/.test(n.text) && ts.isCallExpression(n.parent) && /['"]-P['"]/.test(n.parent.getText(tree));

function some(node, test) {
  return test(node) || !!ts.forEachChild(node, child => some(child, test));
}

function inLines(file, text, put) {
  text.split('\n').forEach((line, i) => {
    const said = /\.json$/.test(file) ? line : line.replace(/(^|\s)#.*$/, '');
    if (PLAIN_START.test(said) || INSTALLED.test(said)) put('launch', i + 1, 'starts a browser or a device');
    if (BY_NAME.test(said)) put('by-name', i + 1, 'finds a program by name');
  });
}

export function commandPlaces(files) {
  const out = [], near = f => f.split('/').slice(-2).join('/');
  for (const [file, text] of files) {
    if (!WORTH_READING.test(text) || file === OPENER || file.endsWith('.d.ts') || file.endsWith('package-lock.json')) continue;
    const script = /\.(?:[cm]?js|ts)$/.test(file), lines = /\.(?:sh|py|ya?ml)$|(?:^|\/)package\.json$/.test(file);
    if (!script && !lines) continue;
    const put = (rule, line, what) => out.push({ rule, file, line, key: `${near(file)}: ${what}`, what });
    if (script) inScript(file, text, put); else inLines(file, text, put);
  }
  return out;
}
