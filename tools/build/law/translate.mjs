// Writes the WGSL of a law that is written in TypeScript. What is known while building (records, colours, seeds) is taken
// from the running modules; what a pixel decides keeps the control flow of the source.
import ts from 'typescript';
import { freeNames, lawAt } from './tag.mjs';

class NeedStatic extends Error { constructor(name) { super('Known only on the chip: ' + name); this.needs = name; } }
export class Unwritable extends Error {}
const K = ts.SyntaxKind;
export const known = v => ({ v });
export const chip = (e, t) => ({ e, t });
export const isKnown = x => 'v' in x;
const MOST_TURNS = 12;

export function number(x, type = 'f') {
  if (type === 'i') return x < 0 ? `(${Math.trunc(x) | 0})` : String(Math.trunc(x) | 0);
  if (!Number.isFinite(x)) return x > 0 ? '1e38' : '-1e38';
  let text = String(Math.fround(x) === x ? x : Number(x.toPrecision(9)));
  if (!/[.e]/.test(text)) text += '.0';
  return x < 0 ? `(${text})` : text;
}
const WORD = { f: 'f32', i: 'i32', b: 'bool', v3: 'vec3f' };
const wordOf = type => WORD[type] ?? `array<f32, ${type.slice(1)}>`;
const zero = type => ({ v3: 'vec3f()', b: 'false', i: '0', f: '0.0' })[type] ?? wordOf(type) + '()';
const isColour = v => (Array.isArray(v) || ArrayBuffer.isView(v)) && v.length === 3 && [...v].every(x => typeof x === 'number');
const isList = v => Array.isArray(v) || ArrayBuffer.isView(v);
const isName = e => /^[A-Za-z_]\w*$/.test(e);

// one of a list of known things, the one that a number of the pixel picks
const picked = (list, by) => ({ list, by });
function natural(x) {
  if (x.list) return x.list.every(v => typeof v === 'number' || v === undefined) ? 'f' : x.list.every(v => v === undefined || isColour(v)) ? 'v3' : undefined;
  if (x.fn || x.props) return undefined;
  if (x.items) return x.items.length === 3 ? 'v3' : 'a' + x.items.length;
  if (!isKnown(x)) return x.t;
  if (typeof x.v === 'boolean') return 'b';
  if (typeof x.v === 'number') return Number.isInteger(x.v) ? 'i' : 'f';
  if (isColour(x.v)) return 'v3';
  return isList(x.v) ? 'a' + x.v.length : undefined;
}

// a value that is named only to be used once is written where it is used: in a call that reads nothing but names, or in what it is put in on the line after
function straightened(lines) {
  const uses = new Map(), out = [];
  for (const line of lines) for (const [name] of line.matchAll(/\b[a-z]\w*_\d+\b/g)) uses.set(name, (uses.get(name) ?? 0) + 1);
  const named = indent => {
    const [, at, name, value] = /^(\s*)let (\w+) = (.*);$/.exec(out.at(-1) ?? '') ?? [];
    return name && at === indent && uses.get(name) === 2 ? { name, value } : undefined;
  };
  for (let line of lines) {
    const indent = /^\s*/.exec(line)[0], put = /^\s*\w+ = (\w+);$/.exec(line);
    if (/^\s*(?:let )?\w+ = \w+\([^()]*\);$/.test(line)) for (let last; (last = named(indent)) && /^\w+$/.test(last.value) && new RegExp(`[(,] ?${last.name}[,)]`).test(line);) {
      line = line.replace(new RegExp(`\\b${last.name}\\b`), last.value);
      out.pop();
    }
    const last = put && named(indent);
    if (last?.name === put?.[1] && last) { out.pop(); line = line.replace(/= \w+;$/, () => `= ${last.value};`); }
    out.push(line);
  }
  return out;
}

export class Law {
  /** laws: what each marked function is; chips: functions that have a form of their own on the chip, by name; dropped: objects that only count */
  constructor(laws, { chips = {}, dropped = new Set(), writers = new Set() }) {
    Object.assign(this, { laws, chips, dropped, writers, types: new Map(), mustKnow: new Map(), sometimesGiven: new Set() });
    this.begin();
  }

  begin() {
    for (const name of ['functions', 'memory', 'fields', 'ids', 'places', 'tables']) this[name] = new Map();
    this.samples ??= new Set();
    for (const sample of this.samples) this.record(sample, 'sample');
    this.changed = false;
  }

  /** Repeats until the type of every variable has settled. */
  write(run) {
    for (let turn = 0; turn < MOST_TURNS; turn++) {
      this.begin();
      const made = run(this);
      if (!this.changed) return [...this.globals(), ...[...this.functions.values()].map(f => f.text), made].join('\n');
    }
    throw new Unwritable('The types of its variables do not settle');
  }

  /** A list of the module, once however often it is read. */
  table(text) {
    if (!this.tables.has(text)) this.tables.set(text, `LAW_TABLE_${this.tables.size}`);
    return this.tables.get(text);
  }

  globals() { return [...[...this.tables].map(([text, name]) => `const ${name} = ${text};`), ...this.fields].map(x => typeof x === 'string' ? x : `var<private> ${x[0]}: ${wordOf(x[1])};`); }

  typed(key, type) {
    const had = this.types.get(key);
    if (had === type || had === 'f' && type === 'i') return had;
    if (had !== undefined && !(had === 'i' && type === 'f')) throw new Unwritable(`${key.split('|').at(-1)} is ${had} and ${type}`);
    this.types.set(key, type);
    this.changed = true;
    return type;
  }

  idOf(value) {
    if (value === undefined) return 'none';
    if (value === null || typeof value !== 'object' && typeof value !== 'function') return JSON.stringify(value) + '';
    if (!this.ids.has(value)) this.ids.set(value, '#' + this.ids.size);
    return this.ids.get(value);
  }

  /** An object whose numbers live on the chip; some of them may be known all the same. */
  record(object, name, statics = {}) {
    if (!this.memory.has(object)) this.memory.set(object, { name: `${name}_${this.memory.size}`, object, statics });
    return this.memory.get(object);
  }
  isRecord(object) { return typeof object === 'object' && object !== null && this.memory.has(object); }

  field(record, key, type) {
    const name = `${record.name}_${key}`, value = record.object[key];
    const settled = isList(value) ? 'a' + value.length : this.types.get(name) ?? this.typed(name, type ?? 'i');
    this.fields.set(name, settled);
    return { name, type: settled };
  }

  colour(v) { return chip(`vec3f(${[...v].map(x => number(x)).join(', ')})`, 'v3'); }

  /** Writes a function once for each set of the things it must know, and says how to call it. */
  call(law, args) {
    const { id, scope } = this.laws.get(law), node = lawAt(id);
    if (!node) throw new Unwritable('No source at ' + id);
    const must = this.mustKnow.get(id) ?? new Set();
    const bound = node.parameters.map((p, k) => {
      const given = args[k], name = ts.isIdentifier(p.name) ? p.name.text : undefined;
      // where some call gives this number and another leaves it at its own, one function serves both
      const absent = !given || isKnown(given) && given.v === undefined, stands = !!p.initializer && ts.isNumericLiteral(p.initializer), param = id + '|' + k;
      if (!absent && stands && !this.sometimesGiven.has(param)) { this.sometimesGiven.add(param); this.changed = true; }
      const arg = absent && stands && this.sometimesGiven.has(param) ? known(Number(p.initializer.text)) : given;
      if (!arg || isKnown(arg) && arg.v === undefined) return { p, name, how: 'absent' };
      if (arg.fn || arg.props || arg.list) throw new Unwritable('is given a function or a record made on the chip');
      if (arg.items) return { p, name, how: 'chip', arg: chip(arg.items.length === 3 ? `vec3f(${arg.items.map(x => new Writer(this, {}, '').as(x, 'f')).join(', ')})` : '', 'v3'), type: 'v3' };
      if (!isKnown(arg)) {
        if (must.has(name)) throw new NeedStatic(arg.turn ?? arg.param ?? name);
        return { p, name, how: 'chip', arg, type: arg.t };
      }
      if (typeof arg.v === 'number' && !must.has(name)) return { p, name, how: 'chip', arg: chip(number(arg.v), 'f'), type: 'f' };
      if (isColour(arg.v) && !this.isRecord(arg.v) && !must.has(name)) return { p, name, how: 'chip', arg: this.colour(arg.v), type: 'v3' };
      return { p, name, how: 'known', arg };
    });
    const key = id + '|' + this.idOf(law) + '|' + bound.map(b => b.how === 'chip' ? b.type : b.how === 'absent' ? '-' : this.idOf(b.arg.v)).join(',');
    if (!this.functions.has(key)) {
      const said = ts.isFunctionDeclaration(node) ? node.name?.text : ts.isVariableDeclaration(node.parent) && ts.isIdentifier(node.parent.name) ? node.parent.name.text : undefined;
      const name = `law_${said ?? 'part'}_${this.functions.size}`, place = { name, returns: undefined, text: '' };
      this.functions.set(key, place);
      const writer = new Writer(this, scope, key), params = [];
      writer.root = node;
      for (const b of bound) if (b.how === 'chip') {
        const own = writer.fresh(b.name ?? 'given');
        params.push(`${own}: ${wordOf(b.type)}`);
        const x = { ...chip(own, b.type), param: b.name };
        if (b.name) writer.declare(b.p.name, x, writer.changes(node, b.name)); else writer.bind(b.p.name, x);
      }
      for (const b of bound) if (b.how !== 'chip') {
        const value = b.how === 'known' ? b.arg : b.p.initializer ? writer.value(b.p.initializer) : known(undefined);
        if (b.name) writer.declare(b.p.name, value, writer.changes(node, b.name)); else writer.bind(b.p.name, value);
      }
      try { writer.body(node, place); } catch (why) {
        this.functions.delete(key);
        if (why instanceof NeedStatic && bound.some(b => b.name === why.needs && b.how === 'chip')) {
          this.mustKnow.set(id, new Set([...must, why.needs]));
          return this.call(law, args);
        }
        (why.trail ??= []).push(name);
        throw why;
      }
      const back = place.returns !== 'none' ? ` -> ${wordOf(place.returns)}` : '';
      place.text = `fn ${name}(${params.join(', ')})${back} {\n${straightened(writer.lines).map(line => '  ' + line).join('\n')}\n}`;
    }
    const { name, returns, gives } = this.functions.get(key);
    return { call: `${name}(${bound.filter(b => b.how === 'chip').map(b => b.arg.e).join(', ')})`, returns, gives };
  }
}

export class Writer {
  constructor(law, scope, key) {
    Object.assign(this, { law, scope, key, lines: [], names: new Map(), depth: 0, taken: new Map(), turn: '' });
  }
  say(line) { this.lines.push('  '.repeat(this.depth) + line); }
  fresh(word) {
    const base = word.replace(/[^A-Za-z0-9]/g, '') || 'x', n = this.taken.get(base) ?? 0;
    this.taken.set(base, n + 1);
    return `${base}_${n}`;
  }
  no(node, why) {
    const file = node.getSourceFile(), { line } = file.getLineAndCharacterOfPosition(node.getStart());
    throw new Unwritable(`${file.fileName.split('/').slice(-2).join('/')}:${line + 1} ${why}: ${node.getText().slice(0, 90)}`);
  }
  as(x, type) {
    if (isKnown(x)) {
      if (type === 'v3') return isColour(x.v) ? this.law.colour(x.v).e : zero(type);
      if (type === 'b') return String(!!x.v);
      if (typeof x.v === 'boolean') return number(Number(x.v), type);
      if (type.startsWith('a')) return `${wordOf(type)}(${[...x.v].map(v => number(v)).join(', ')})`;
      return number(x.v ?? 0, type);
    }
    if (x.list) return this.as(this.pick(x), type);
    if (x.items) return `${wordOf(type)}(${x.items.map(item => this.as(item, 'f')).join(', ')})`;
    if (x.t === type) return x.e;
    if (type === 'f' && x.t === 'i') return `f32(${x.e})`;
    if (type === 'i' && x.t === 'f') return `i32(${x.e})`;
    if (x.t === 'b') return type === 'f' ? `select(0.0, 1.0, ${x.e})` : `select(0, 1, ${x.e})`;
    throw new Unwritable(`${x.t} for ${type}`);
  }
  hold(x, word = 't') {
    if (isKnown(x) || x.items || x.fn || x.props || x.list || isName(x.e) && !x.live) return x;
    const name = this.fresh(word);
    this.say(`let ${name} = ${x.e};`);
    return { ...x, e: name, live: false };
  }
  pick({ list, by }) {
    const isColours = list.some(isColour), n = list.length;
    if (!list.every(v => v === undefined || (isColours ? isColour(v) : typeof v === 'number' || typeof v === 'boolean'))) throw new Unwritable('picks between things the chip cannot hold');
    const name = this.law.table(`array<${isColours ? 'vec3f' : 'f32'}, ${n}>(${list.map(v => isColours ? this.law.colour(v ?? [0, 0, 0]).e : number(Number(v ?? 0))).join(', ')})`);
    return chip(`${name}[${by}]`, isColours ? 'v3' : 'f');
  }
  // what a name stood for when it was read, though it changes later
  freeze(x) { return !isKnown(x) && x.live ? this.hold(x, 'was') : x; }
  truth(x) {
    if (isKnown(x)) return !!x.v;
    if (x.fn || x.items || x.props) return true;
    if (x.list) { const yes = x.list.map(Boolean); return yes.every(v => v === yes[0]) ? yes[0] : `(${this.pick(picked(yes.map(Number), x.by)).e} > 0.5)`; }
    return x.t === 'b' ? x.e : `(${x.e} != ${zero(x.t)})`;
  }
  changes(root, name) {
    let found = false;
    (function walk(node) {
      if (found) return;
      let at = ts.isBinaryExpression(node) && node.operatorToken.kind >= K.FirstAssignment && node.operatorToken.kind <= K.LastAssignment ? node.left
        : (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) && [K.PlusPlusToken, K.MinusMinusToken].includes(node.operator) ? node.operand : undefined;
      while (at && (ts.isNonNullExpression(at) || ts.isParenthesizedExpression(at) || ts.isElementAccessExpression(at))) at = at.expression;
      if (at && (ts.isIdentifier(at) && at.text === name || ts.isArrayLiteralExpression(at) && at.elements.some(x => ts.isIdentifier(x) && x.text === name))) found = true;
      ts.forEachChild(node, walk);
    })(root);
    return found;
  }

  body(node, place) {
    this.place = place;
    this.root = node;
    if (ts.isBlock(node.body)) {
      this.block(node.body.statements);
      place.returns ??= 'none';
      if (place.returns !== 'none' && !/^\s*return/.test(this.lines.at(-1) ?? '')) this.say(`return ${zero(place.returns)};`);
      return;
    }
    const x = this.value(node.body);
    if (natural(x)) this.giveBack(x); else if (isKnown(x) && this.law.isRecord(x.v)) place.gives = x.v;
    place.returns ??= 'none';
  }
  giveBack(x) {
    const kind = natural(x);
    if (!kind) throw new Unwritable('gives back what the chip cannot hold');
    this.place.returns = this.law.typed(`${this.key}/return`, kind);
    this.say(`return ${this.as(x, this.place.returns)};`);
  }

  block(statements) { for (const s of statements) this.statement(s); }
  // a block of its own: names made in it end with it
  inside(work) {
    const names = this.names;
    this.names = new Map(names);
    this.depth++;
    try { return work(); } finally {
      this.depth--;
      for (const [name, own] of names) {
        if (own.kind === 'turn') own.value = this.names.get(name)?.value ?? own.value;
        if (own.kind === 'held' && this.names.get(name) !== own) names.set(name, { ...own, lost: true });
      }
      this.names = names;
    }
  }

  statement(s) {
    if (ts.isBlock(s)) {
      const names = this.names;
      this.names = new Map(names);
      this.block(s.statements);
      this.names = names;
    } else if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) {
      if (!d.initializer) this.declare(d.name, known(undefined), true);
      else if (ts.isIdentifier(d.name)) {
        const x = this.value(d.initializer), isList = x.items || isKnown(x) && (Array.isArray(x.v) || ArrayBuffer.isView(x.v)) || x.t?.startsWith('a');
        // of a constant only the parts of a list change, whatever else in the function has its name
        this.declare(d.name, x, (isList || !(s.declarationList.flags & ts.NodeFlags.Const)) && this.changes(this.root, d.name.text));
      }
      else this.bind(d.name, this.value(d.initializer), !!(s.declarationList.flags & ts.NodeFlags.Const));
    } else if (ts.isExpressionStatement(s)) this.value(s.expression, true);
    else if (ts.isReturnStatement(s)) this.leaveWith(s);
    else if (ts.isIfStatement(s)) this.branch(s);
    else if (ts.isForStatement(s)) this.loop(s);
    else if (ts.isForOfStatement(s)) this.each(s);
    else if (ts.isBreakStatement(s)) this.say(this.leave ?? 'break;');
    else if (ts.isContinueStatement(s)) this.say(this.skip ?? 'continue;');
    else if (!ts.isEmptyStatement(s) && !ts.isInterfaceDeclaration(s) && !ts.isTypeAliasDeclaration(s)) this.no(s, 'cannot be written');
  }
  leaveWith(s) {
    const x = s.expression ? this.value(s.expression) : known(undefined);
    if (this.inlined) this.inlined.value = x;
    else if (isKnown(x) && (x.v === undefined || this.law.isRecord(x.v))) { this.place.gives ??= x.v; this.say('return;'); }
    else this.giveBack(x);
  }
  branch(s) {
    const c = this.truth(this.value(s.expression));
    if (typeof c === 'boolean') {
      const taken = c ? s.thenStatement : s.elseStatement;
      if (taken) this.statement(taken);
      return;
    }
    if (this.inlined && /\breturn\b/.test(s.getText())) this.no(s, 'returns from the middle of a part');
    this.say(`if (${c}) {`);
    this.inside(() => this.statement(s.thenStatement));
    if (s.elseStatement) {
      this.say('} else {');
      this.inside(() => this.statement(s.elseStatement));
    }
    this.say('}');
  }

  // a loop stays a loop unless something in it must know which turn it is
  loop(s) {
    const lines = this.lines.length, { names, leave, skip, depth } = this;
    const list = s.initializer && ts.isVariableDeclarationList(s.initializer) ? s.initializer.declarations : [];
    this.names = new Map(names);
    this.leave = this.skip = undefined;
    try {
      for (const d of list) this.declare(d.name, this.value(d.initializer), true, d.name.getText());
      this.say('loop {');
      this.inside(() => {
        const c = s.condition ? this.truth(this.value(s.condition)) : true;
        if (c === false) this.say('break;'); else if (c !== true) this.say(`if (!(${c})) { break; }`);
        this.statement(s.statement);
        this.say('continuing {');
        this.inside(() => { if (s.incrementor) this.value(s.incrementor, true); });
        this.say('}');
      });
      this.say('}');
      this.names = names;
    } catch (why) {
      if (!(why instanceof NeedStatic) || !list.some(d => d.name.getText() === why.needs)) throw why;
      this.lines.length = lines;
      Object.assign(this, { names, depth });
      this.unrolled(s);
    } finally { Object.assign(this, { leave, skip }); }
  }
  // turns written out one after another need a loop around them only where one of them leaves it
  straight(first) {
    const inner = this.lines.slice(first + 1, -2);
    for (let n = 0; n < inner.length; n++) {
      const [, indent, word] = /^(\s*)(\w*)/.exec(inner[n]);
      if (word === 'loop' || word === 'for') { n = inner.indexOf(indent + '}', n); continue; }
      if (inner[n].includes('break;')) return;
    }
    const bare = [];
    for (let n = 0; n < inner.length; n++) {
      const line = inner[n].slice(2), indent = /^\s*/.exec(inner[n])[0], end = line.trim() === '{' ? inner.indexOf(indent + '}', n) : -1, within = inner.slice(n + 1, end);
      // names of a turn keep to it
      if (end < 0 || within.some(x => x.startsWith(indent + '  let ') || x.startsWith(indent + '  var '))) { bare.push(line); continue; }
      bare.push(...within.map(x => x.slice(4)));
      n = end;
    }
    this.lines.splice(first, Infinity, ...bare);
  }
  unrolled(s) {
    const { names, turn } = this, continues = /\bcontinue\b/.test(s.statement.getText());
    this.names = new Map(names);
    for (const d of s.initializer.declarations) {
      const x = this.value(d.initializer), name = d.name.getText();
      if (isKnown(x) && !this.changes(s.statement, name)) this.names.set(name, { kind: 'turn', value: x.v });
      else this.declare(d.name, x, true);
    }
    const over = continues ? this.fresh('over') : '';
    if (continues) this.say(`var ${over} = false;`);
    const first = this.lines.length;
    this.say('loop {');
    this.depth++;
    for (let n = 0; ; n++) {
      if (n > 64) this.no(s, 'turns too often');
      const c = s.condition ? this.truth(this.value(s.condition)) : true;
      if (c === false) break;
      if (c !== true) this.say(`if (!(${c})) { break; }`);
      this.turn = `${turn}.${n}`;
      this.leave = continues ? `{ ${over} = true; break; }` : undefined;
      this.skip = continues ? 'break;' : undefined;
      this.say(continues ? 'loop {' : '{');
      this.inside(() => {
        this.statement(s.statement);
        if (continues) this.say('break;');
      });
      this.say('}');
      if (continues) this.say(`if (${over}) { break; }`);
      if (s.incrementor) this.value(s.incrementor, true);
    }
    this.say('break;');
    this.depth--;
    this.say('}');
    this.straight(first);
    Object.assign(this, { names, turn });
  }
  each(s) {
    const over = this.value(s.expression), { names, leave, skip, turn } = this;
    if (over.list) return this.eachOf(s, over);
    const items = over.items ?? (isKnown(over) && over.v?.[Symbol.iterator] ? Array.from(over.v, known) : this.no(s, 'goes over what only the chip knows'));
    if (items.length > 6 && items.every(isKnown) || /\bcontinue\b/.test(s.statement.getText())) return this.eachRow(s, items.map(x => x.v));
    this.leave = this.skip = undefined;
    const first = this.lines.length;
    this.say('loop {');
    this.depth++;
    items.forEach((item, n) => {
      this.turn = `${turn}.${n}`;
      this.say('{');
      this.inside(() => {
        this.bind(s.initializer.declarations[0].name, item, true);
        this.statement(s.statement);
      });
      this.say('}');
    });
    this.say('break;');
    this.depth--;
    this.say('}');
    this.straight(first);
    Object.assign(this, { names, leave, skip, turn });
  }

  // a long list is a table of the module, gone through row by row
  eachRow(s, list) {
    const { names, leave, skip } = this, by = this.fresh('row');
    this.leave = this.skip = undefined;
    this.say(`for (var ${by} = 0; ${by} < ${list.length}; ${by}++) {`);
    this.inside(() => {
      this.bind(s.initializer.declarations[0].name, this.settle(picked(list, by)), true);
      this.statement(s.statement);
    });
    this.say('}');
    Object.assign(this, { names, leave, skip });
  }
  // of lists of several lengths, as many turns as the picked one has
  eachOf(s, { list, by }) {
    const { names, leave, skip, turn } = this, most = Math.max(...list.map(v => v.length)), long = this.pick(picked(list.map(v => v.length), by));
    this.leave = this.skip = undefined;
    const first = this.lines.length;
    this.say('loop {');
    this.depth++;
    for (let n = 0; n < most; n++) {
      this.turn = `${turn}.${n}`;
      this.say(`if (${long.e} < ${number(n + .5)}) { break; }`);
      this.say('{');
      this.inside(() => {
        this.bind(s.initializer.declarations[0].name, this.settle(picked(list.map(v => v[n]), by)), true);
        this.statement(s.statement);
      });
      this.say('}');
    }
    this.say('break;');
    this.depth--;
    this.say('}');
    this.straight(first);
    Object.assign(this, { names, leave, skip, turn });
  }

  declare(name, x, changes, turn) {
    if (changes && (x.list || isKnown(x) && x.v !== null && typeof x.v === 'object' && !isList(x.v))) { this.names.set(name.text, { kind: 'held', x }); return; }
    if (!changes) {
      this.names.set(name.text, { kind: 'const', x: isKnown(x) ? x : x.items ? { items: x.items.map(item => this.freeze(item)) } : x.fn || x.props || x.list ? x : isName(x.e) && !x.live ? x : this.hold({ ...x, live: true }, name.text) });
      return;
    }
    const key = `${this.key}/${name.text}@${name.pos}`;
    const type = this.law.typed(key, isKnown(x) && x.v === undefined ? 'i' : turn ? 'f' : natural(x) ?? this.no(name, 'changes and is no number')), own = this.fresh(name.text);
    this.say(`var ${own}: ${wordOf(type)} = ${this.as(x, type)};`);
    this.names.set(name.text, { kind: 'var', name: own, type, key, turn, param: x.param });
  }
  bind(pattern, x, isConst = false) {
    if (ts.isIdentifier(pattern)) this.declare(pattern, x, !isConst && this.changes(this.root, pattern.text));
    else if (ts.isObjectBindingPattern(pattern)) for (const e of pattern.elements) this.bind(e.name, this.get(x, (e.propertyName ?? e.name).getText(), pattern), isConst);
    else pattern.elements.forEach((e, k) => { if (ts.isBindingElement(e)) this.bind(e.name, this.at(x, known(k), pattern), isConst); });
  }

  settle({ list, by }) {
    if (list.every(v => Object.is(v, list[0]))) return known(list[0]);
    return list.every(v => v === undefined || typeof v === 'number') || list.every(v => v === undefined || isColour(v)) ? this.hold({ ...this.pick(picked(list, by)), live: true }, 'picked') : picked(list, by);
  }
  get(x, key, node) {
    if (x.props) return x.props.get(key) ?? known(undefined);
    if (x.list) return this.settle(picked(x.list.map(v => v?.[key]), x.by));
    if (!isKnown(x)) {
      if (key === 'length') return known(x.items ? x.items.length : x.t === 'v3' ? 3 : Number(x.t.slice(1)));
      this.no(node, `has no ${key} on the chip`);
    }
    const object = x.v;
    if (this.law.isRecord(object)) {
      const record = this.law.memory.get(object);
      if (key in record.statics) return known(record.statics[key]);
      if (key === 'part') return known([]);
      if (object[key] === undefined || typeof object[key] === 'function') return known(object[key]);
      const { name, type } = this.law.field(record, key);
      return { ...chip(name, type), live: true };
    }
    if (object === undefined || object === null) this.no(node, `reads ${key} of nothing`);
    return known(object[key]);
  }
  at(x, index, node) {
    if (isKnown(index)) {
      if (x.list) return this.settle(picked(x.list.map(v => v?.[index.v]), x.by));
      if (x.items) return x.items[index.v] ?? known(undefined);
      if (isKnown(x)) return known(x.v[index.v]);
      if (x.t === 'v3') return { ...chip(`${x.e}.${'xyz'[index.v]}`, 'f'), live: x.live };
      return { ...chip(`${x.e}[${index.v}]`, 'f'), live: true };
    }
    if (index.turn ?? index.param) throw new NeedStatic(index.turn ?? index.param);
    if (x.list) this.no(node, 'an index only the chip knows');
    if (isKnown(x) && isList(x.v) && x.v.length <= 64 && [...x.v].every(v => typeof v === 'number')) {
      const name = this.fresh('row');
      this.say(`var ${name} = ${this.as(x, 'a' + x.v.length)};`);
      return chip(`${name}[${this.as(index, 'i')}]`, 'f');
    }
    if (isKnown(x) && isList(x.v) && x.v.length <= 64) {
      const by = this.hold({ ...chip(`clamp(${this.as(index, 'i')}, 0, ${x.v.length - 1})`, 'i'), live: true }, 'by');
      return this.settle(picked(Array.from(x.v), by.e));
    }
    if (isKnown(x) || x.items) this.no(node, 'an index only the chip knows');
    return { ...chip(`${x.e}[${this.as(index, 'i')}]`, 'f'), live: true };
  }

  find(name, node) {
    const own = this.names.get(name);
    if (own?.kind === 'const') return own.x;
    if (own?.kind === 'held') { if (own.lost) this.no(node, 'stands for one thing or another'); return own.x; }
    if (own?.kind === 'turn') return known(own.value);
    if (own?.kind === 'var') return { ...chip(own.name, own.type), live: true, turn: own.turn, param: own.param };
    if (this.scope[name]) return known(this.scope[name]());
    if (name === 'undefined') return known(undefined);
    if (name === 'Math') return known(Math);
    if (name === 'NaN' || name === 'Infinity') return known(globalThis[name]);
    return this.no(node, 'is not in sight');
  }

  value(node, isDropped = false) {
    switch (node.kind) {
      case K.NumericLiteral: return known(Number(node.text));
      case K.StringLiteral: case K.NoSubstitutionTemplateLiteral: return known(node.text);
      case K.TrueKeyword: return known(true);
      case K.FalseKeyword: return known(false);
      case K.NullKeyword: return known(null);
      case K.Identifier: return this.find(node.text, node);
      case K.ParenthesizedExpression: case K.NonNullExpression: case K.AsExpression: case K.SatisfiesExpression: case K.TypeAssertionExpression: return this.value(node.expression, isDropped);
      case K.VoidExpression: this.value(node.expression, true); return known(undefined);
      case K.PropertyAccessExpression: {
        const of = this.value(node.expression);
        if (node.questionDotToken && isKnown(of) && (of.v === undefined || of.v === null)) return known(undefined);
        return this.get(of, node.name.text, node);
      }
      case K.ElementAccessExpression: {
        const of = this.value(node.expression);
        if (isKnown(of) && (of.v === undefined || of.v === null)) return node.questionDotToken ? known(undefined) : this.no(node, 'reads a part of nothing');
        return this.at(of, this.value(node.argumentExpression), node);
      }
      case K.ArrowFunction: case K.FunctionExpression: return this.closure(node);
      case K.ArrayLiteralExpression: {
        const items = node.elements.flatMap(e => {
          if (!ts.isSpreadElement(e)) return [this.freeze(this.value(e))];
          const x = this.value(e.expression);
          return x.items ?? Array.from(x.v, known);
        });
        return items.every(isKnown) ? known(items.map(x => x.v)) : { items };
      }
      case K.NewExpression: {
        const args = (node.arguments ?? []).map(a => this.value(a)), made = { Float64Array, Float32Array }[node.expression.getText()];
        return made && args.every(isKnown) ? known(new made(...args.map(a => a.v))) : this.no(node, 'cannot be made on the chip');
      }
      case K.ObjectLiteralExpression: return this.object(node);
      case K.PrefixUnaryExpression: case K.PostfixUnaryExpression: return this.unary(node);
      case K.ConditionalExpression: return this.choose(node);
      case K.BinaryExpression: return this.binary(node, isDropped);
      case K.CallExpression: return this.called(node, isDropped);
      default: return this.no(node, 'cannot be written');
    }
  }

  closure(node) {
    const inner = new Map(this.names), free = [...freeNames(node)];
    // a function kept in a record must be known whole, and so must what it closes over
    if (!ts.isCallExpression(node.parent)) for (const name of free) { const own = inner.get(name); if (own?.x?.param) throw new NeedStatic(own.x.param); }
    if (ts.isCallExpression(node.parent) || free.some(name => { const own = inner.get(name); return own && !(own.kind === 'const' && isKnown(own.x)); })) return { fn: node, names: this.names };
    const { law } = this, place = `fn ${this.key}@${node.pos}${this.turn}`;
    if (!law.places.has(place)) {
      const made = () => {}, scope = { ...this.scope };
      for (const name of free) if (inner.has(name)) scope[name] = () => inner.get(name).x.v;
      law.laws.set(made, { id: `${node.getSourceFile().fileName}:${node.pos}`, scope });
      law.places.set(place, made);
    }
    return known(law.places.get(place));
  }

  object(node) {
    const spread = node.properties.find(ts.isSpreadAssignment), from = spread && this.value(spread.expression);
    if (from && isKnown(from) && this.law.isRecord(from.v)) {
      const { law } = this, place = `${this.key}@${node.pos}${this.turn}`;
      if (!law.places.has(place)) law.places.set(place, { ...from.v });
      const copy = law.places.get(place), record = law.record(copy, 'copy', law.memory.get(from.v).statics);
      for (const key of Object.keys(from.v)) if (typeof from.v[key] === 'number') this.put(this.get(from, key, node), record, key);
      for (const p of node.properties) if (ts.isPropertyAssignment(p)) this.put(this.value(p.initializer), record, p.name.getText());
      return known(copy);
    }
    const props = new Map();
    for (const p of node.properties) {
      if (ts.isSpreadAssignment(p)) for (const [k, x] of from.props ?? Object.entries(from.v ?? {}).map(([key, v]) => [key, known(v)])) props.set(k, x);
      else if (ts.isShorthandPropertyAssignment(p)) props.set(p.name.text, this.freeze(this.find(p.name.text, p)));
      else if (ts.isPropertyAssignment(p)) props.set(p.name.text ?? p.name.getText(), this.freeze(this.value(p.initializer)));
      else this.no(p, 'cannot be written');
    }
    if (![...props.values()].every(isKnown)) return { props };
    // the same record each time it is read, so that a function written for it is written once
    const place = `{} ${this.key}@${node.pos}${this.turn}`, made = Object.fromEntries([...props].map(([k, x]) => [k, x.v])), had = this.law.places.get(place);
    if (had && Object.keys(made).every(k => Object.is(made[k], had[k]))) return known(had);
    this.law.places.set(place, made);
    return known(made);
  }

  unary(node) {
    if (node.operator === K.PlusPlusToken || node.operator === K.MinusMinusToken) {
      const by = node.operator === K.PlusPlusToken ? 1 : -1, before = this.value(node.operand);
      if (isKnown(before)) { this.assign(node.operand, known(before.v + by)); return known(before.v + (ts.isPrefixUnaryExpression(node) ? by : 0)); }
      const isWanted = !ts.isPrefixUnaryExpression(node) && !ts.isExpressionStatement(node.parent) && !ts.isForStatement(node.parent) && !(ts.isBinaryExpression(node.parent) && node.parent.operatorToken.kind === K.CommaToken);
      const was = isWanted ? this.freeze(before) : before;
      this.assign(node.operand, chip(`${before.e} ${by > 0 ? '+' : '-'} ${before.t === 'i' ? '1' : '1.0'}`, before.t));
      return was;
    }
    const x = this.value(node.operand), minus = node.operator === K.MinusToken, not = node.operator === K.ExclamationToken;
    if (isKnown(x)) return known(minus ? -x.v : not ? !x.v : node.operator === K.TildeToken ? ~x.v : +x.v);
    if (not) { const c = this.truth(x); return typeof c === 'boolean' ? known(!c) : chip(`(!${c})`, 'b'); }
    return minus ? chip(`(-${x.e})`, x.t) : x;
  }

  // lines that a part of an expression needs, kept back until it is known where they stand
  apart(work) {
    const from = this.lines.length;
    this.depth++;
    const x = work();
    this.depth--;
    return { x, lines: this.lines.splice(from) };
  }
  // either side may call, so each stands in its own branch
  choose(node) {
    const c = this.truth(this.value(node.condition));
    if (typeof c === 'boolean') return this.value(c ? node.whenTrue : node.whenFalse);
    const sides = [node.whenTrue, node.whenFalse].map(side => this.apart(() => this.freeze(this.value(side))));
    if (sides.every(({ x }) => isKnown(x) && x.v === undefined)) {
      this.say(`if (${c}) {`); this.lines.push(...sides[0].lines); this.say('} else {'); this.lines.push(...sides[1].lines); this.say('}');
      return known(undefined);
    }
    let type;
    for (const { x } of sides) type = this.law.typed(`${this.key}?${node.pos}${this.turn}`, natural(x) ?? this.no(node, 'chooses between things the chip cannot hold'));
    if (!sides[0].lines.length && !sides[1].lines.length && !type.startsWith('a')) return chip(`select(${this.as(sides[1].x, type)}, ${this.as(sides[0].x, type)}, ${c})`, type);
    const name = this.fresh('one');
    this.say(`var ${name}: ${wordOf(type)};`);
    this.say(`if (${c}) {`);
    this.lines.push(...sides[0].lines);
    this.say(`  ${name} = ${this.as(sides[0].x, type)};`);
    this.say('} else {');
    this.lines.push(...sides[1].lines);
    this.say(`  ${name} = ${this.as(sides[1].x, type)};`);
    this.say('}');
    return chip(name, type);
  }

  assign(target, x) {
    let node = target;
    while (ts.isParenthesizedExpression(node) || ts.isNonNullExpression(node)) node = node.expression;
    if (ts.isIdentifier(node)) {
      const own = this.names.get(node.text);
      if (own?.kind === 'turn' && isKnown(x)) { own.value = x.v; return; }
      if (own?.kind === 'held') { this.names.set(node.text, { kind: 'held', x }); return; }
      if (own?.kind !== 'var') this.no(node, 'cannot be set');
      this.law.typed(own.key, natural(x) ?? this.no(node, 'becomes what the chip cannot hold'));
      this.say(`${own.name} = ${this.as(x, own.type)};`);
    } else if (ts.isPropertyAccessExpression(node)) {
      const of = this.value(node.expression);
      if (isKnown(of) && this.law.dropped.has(of.v)) return;
      if (isKnown(of) && of.v && typeof of.v === 'object' && !this.law.isRecord(of.v)) {
        // a law's own notebook: what it writes into it is of one pixel
        this.law.samples.add(of.v);
        this.law.record(of.v, 'sample');
        this.law.changed = true;
      }
      if (!isKnown(of) || !this.law.isRecord(of.v)) this.no(node, 'sets what is no record of a pixel');
      this.put(x, this.law.memory.get(of.v), node.name.text);
    } else if (ts.isElementAccessExpression(node)) {
      const of = this.value(node.expression);
      if (isKnown(of) && isList(of.v) && !of.v.length) return;
      const place = this.at(of, this.value(node.argumentExpression), node);
      if (isKnown(place)) this.no(node, 'sets what is known');
      this.say(`${place.e} = ${this.as(x, 'f')};`);
    } else if (ts.isArrayLiteralExpression(node)) {
      const held = node.elements.map((_, k) => this.hold({ ...this.at(x, known(k), node), live: true }, 'part'));
      node.elements.forEach((e, k) => this.assign(e, held[k]));
    } else this.no(node, 'cannot be set');
  }
  put(x, record, key) {
    if (key in record.statics) return;
    const own = this.law.field(record, key, this.law.typed(`${record.name}_${key}`, natural(x)));
    this.say(`${own.name} = ${this.as(x, own.type)};`);
  }

  binary(node, isDropped) {
    const op = node.operatorToken.kind;
    if (op === K.CommaToken) { this.value(node.left, true); return this.value(node.right, isDropped); }
    if (op === K.EqualsToken) { const x = this.value(node.right); this.assign(node.left, x); return x; }
    const compound = { [K.PlusEqualsToken]: K.PlusToken, [K.MinusEqualsToken]: K.MinusToken, [K.AsteriskEqualsToken]: K.AsteriskToken, [K.SlashEqualsToken]: K.SlashToken, [K.AsteriskAsteriskEqualsToken]: K.AsteriskAsteriskToken }[op];
    if (compound) {
      const right = this.value(node.right);
      if (ts.isPropertyAccessExpression(node.left)) { const of = this.value(node.left.expression); if (isKnown(of) && this.law.dropped.has(of.v)) return known(undefined); }
      this.assign(node.left, this.sum(this.value(node.left), compound, right, node));
      return isDropped ? known(undefined) : this.value(node.left);
    }
    if (op === K.AmpersandAmpersandToken || op === K.BarBarToken) return this.both(node, op === K.AmpersandAmpersandToken);
    if (op === K.QuestionQuestionToken) { const left = this.value(node.left); return isKnown(left) && (left.v === undefined || left.v === null) ? this.value(node.right) : left; }
    const left = this.value(node.left);
    return this.sum(/\(/.test(node.right.getText()) ? this.freeze(left) : left, op, this.value(node.right), node);
  }
  both(node, isAnd) {
    const left = this.value(node.left), c = this.truth(left);
    if (typeof c === 'boolean') return c === isAnd ? this.value(node.right) : left;
    if (!isAnd && left.t !== 'b') return chip(`select(${this.as(this.value(node.right), 'f')}, ${this.as(left, 'f')}, ${c})`, 'f');
    const { x: r, lines } = this.apart(() => this.truth(this.value(node.right)));
    if (!lines.length) return typeof r === 'boolean' ? r === isAnd ? chip(c, 'b') : known(!isAnd) : chip(`(${c} ${isAnd ? '&&' : '||'} ${r})`, 'b');
    const name = this.fresh('both');
    this.say(`var ${name} = ${c};`);
    this.say(`if (${isAnd ? name : `!${name}`}) {`);
    this.lines.push(...lines);
    this.say(`  ${name} = ${r};`);
    this.say('}');
    return chip(name, 'b');
  }

  sum(a, op, b, node) {
    if (isKnown(a) && isKnown(b)) return known((KNOWN[op] ?? this.no(node, 'cannot be written'))(a.v, b.v));
    if (a.items || b.items || a.fn || b.fn) this.no(node, 'reckons with what is no number');
    const i = x => this.as(x, 'i'), f = x => this.as(x, 'f');
    if (op === K.BarToken && isKnown(b) && b.v === 0) return chip(i(a), 'i');
    const bits = { [K.AmpersandToken]: '&', [K.BarToken]: '|', [K.CaretToken]: '^' }[op];
    if (bits) return chip(`(${i(a)} ${bits} ${i(b)})`, 'i');
    if (op === K.GreaterThanGreaterThanGreaterThanToken) return chip(`i32(bitcast<u32>(${i(a)}) >> u32(${i(b)}))`, 'i');
    if (op === K.GreaterThanGreaterThanToken || op === K.LessThanLessThanToken) return chip(`(${i(a)} ${op === K.LessThanLessThanToken ? '<<' : '>>'} u32(${i(b)}))`, 'i');
    if (op === K.AsteriskAsteriskToken) {
      if (!isKnown(b) || b.v !== 2) return chip(`pow(max(${f(a)}, 0.0), ${f(b)})`, 'f');
      const x = this.hold({ ...chip(f(a), 'f'), live: true }, 'square');
      return chip(`(${x.e} * ${x.e})`, 'f');
    }
    const whole = x => isKnown(x) ? Number.isInteger(x.v) : x.t === 'i', type = whole(a) && whole(b) && op !== K.SlashToken ? 'i' : 'f';
    if (COMPARE[op]) return a.t === 'b' || b.t === 'b' ? chip(`(${this.as(a, 'b')} ${COMPARE[op]} ${this.as(b, 'b')})`, 'b') : chip(`(${this.as(a, type)} ${COMPARE[op]} ${this.as(b, type)})`, 'b');
    if (op === K.AsteriskToken && (isKnown(a) && a.v === 1 || isKnown(b) && b.v === 1)) return isKnown(a) ? b : a;
    return chip(`(${this.as(a, type)} ${SIGN[op] ?? this.no(node, 'cannot be written')} ${this.as(b, type)})`, type);
  }

  called(node, isDropped) {
    const { expression } = node, given = () => node.arguments.map(a => this.freeze(this.value(a)));
    if (ts.isPropertyAccessExpression(expression)) {
      if (expression.expression.getText() === 'Math') return this.maths(expression.name.text, given(), node);
      const of = this.value(expression.expression), method = expression.name.text;
      if (node.questionDotToken || expression.questionDotToken) if (isKnown(of) && (of.v === undefined || of.v === null)) return known(undefined);
      if (isKnown(of) && this.law.isRecord(of.v) && this.law.chips[method]) return this.hold({ ...this.law.chips[method](this, given()), live: true }, method);
      const list = of.items ?? (isKnown(of) && isList(of.v) ? Array.from(of.v, known) : undefined);
      if (list && ['forEach', 'map', 'reduce'].includes(method)) return this.over(list, method, node.arguments.map(a => this.value(a)));
      if (isKnown(of) && typeof of.v?.[method] === 'function' && !this.law.laws.has(of.v[method]) && !this.law.isRecord(of.v)) {
        const args = given();
        if (args.every(isKnown)) return known(of.v[method](...args.map(a => a.v)));
      }
    }
    const law = this.value(expression);
    if (law.fn) return this.inline(law, given());
    if (!isKnown(law) || typeof law.v !== 'function') return this.no(node, 'calls what is no function');
    return this.apply(law.v, given(), node, isDropped);
  }
  apply(f, args, node, isDropped) {
    const one = args.findIndex(a => a.list);
    if (one >= 0 && args.every((a, k) => k === one || isKnown(a) && !this.law.isRecord(a.v)))
      return this.settle(picked(args[one].list.map(v => f(...args.map((a, k) => k === one ? v : a.v))), args[one].by));
    const { law } = this, { name } = f, own = Object.hasOwn(law.chips, name) && law.chips[name];
    if (args.every(isKnown) && !args.some(a => law.isRecord(a.v)) && !law.writers.has(name)) {
      const made = f(...args.map(a => a.v));
      if (made === null || typeof made !== 'object' || !('part' in made)) return known(made);
      const place = `${this.key}@${node.pos}${this.turn}`;
      if (!law.places.has(place)) law.places.set(place, made);
      const kept = law.places.get(place), record = law.record(kept, 'out');
      for (const [key, v] of Object.entries(made)) if (typeof v === 'number') this.put(known(v), record, key);
      return known(kept);
    }
    if (own) { const x = own(this, args, f); return isKnown(x) ? x : this.hold({ ...x, live: true }, name); }
    if (!law.laws.has(f)) return this.no(node, 'calls a function outside the laws');
    if (args.some(a => a.fn || a.props || a.list)) this.no(node, 'hands over a function or a record made on the chip');
    const { call, returns, gives } = law.call(f, args);
    if (returns === 'none') {
      this.say(call + ';');
      return known(isDropped ? undefined : gives);
    }
    if (isDropped) { this.say(`_ = ${call};`); return known(undefined); }
    return this.hold({ ...chip(call, returns), live: true }, name || 'got');
  }
  inline({ fn, names }, args) {
    const outer = { names: this.names, inlined: this.inlined, leave: this.leave, skip: this.skip, root: this.root };
    this.names = new Map(names);
    this.root = fn;
    fn.parameters.forEach((p, k) => {
      const x = args[k] ?? (p.initializer ? this.value(p.initializer) : known(undefined));
      if (ts.isIdentifier(p.name)) this.declare(p.name, x, this.changes(fn, p.name.text)); else this.bind(p.name, x);
    });
    this.inlined = { value: known(undefined) };
    if (ts.isBlock(fn.body)) this.block(fn.body.statements); else this.inlined.value = this.freeze(this.value(fn.body));
    const { value } = this.inlined;
    Object.assign(this, outer);
    return value;
  }
  over(list, method, args) {
    const [f] = args, { turn } = this, results = [];
    let sum = args[1];
    list.forEach((item, k) => {
      this.turn = `${turn}.${k}`;
      const run = (...given) => f.fn ? this.inline(f, given) : this.apply(f.v, given, f);
      if (method === 'reduce') sum = run(sum, item, known(k)); else results.push(run(item, known(k)));
    });
    this.turn = turn;
    if (method === 'reduce') return sum;
    return method === 'forEach' ? known(undefined) : results.every(isKnown) ? known(results.map(x => x.v)) : { items: results };
  }

  maths(name, args, node) {
    if (args.every(isKnown)) return known(Math[name](...args.map(a => a.v)));
    const f = x => this.as(x, 'f'), [a, b] = args;
    if (name === 'min' || name === 'max') return chip(args.map(f).reduce((x, y) => `${name}(${x}, ${y})`), 'f');
    if (name === 'hypot' && args.length > 1 && args.length < 5) return chip(`length(vec${args.length}f(${args.map(f).join(', ')}))`, 'f');
    if (name === 'round') return chip(`floor(${f(a)} + 0.5)`, 'f');
    if (name === 'pow') return chip(`pow(max(${f(a)}, 0.0), ${f(b)})`, 'f');
    if (name === 'imul') return chip(`(${this.as(a, 'i')} * ${this.as(b, 'i')})`, 'i');
    if (name === 'sqrt') return chip(`sqrt(max(${f(a)}, 0.0))`, 'f');
    if (name === 'atan2') return chip(`atan2(${f(a)}, ${f(b)})`, 'f');
    if (['abs', 'floor', 'ceil', 'sin', 'cos', 'tan', 'exp', 'log', 'log2', 'sign', 'atan', 'trunc', 'tanh', 'asin', 'acos'].includes(name)) return chip(`${name}(${f(a)})`, 'f');
    return this.no(node, 'cannot be written');
  }
}

const COMPARE = { [K.LessThanToken]: '<', [K.GreaterThanToken]: '>', [K.LessThanEqualsToken]: '<=', [K.GreaterThanEqualsToken]: '>=', [K.EqualsEqualsEqualsToken]: '==', [K.ExclamationEqualsEqualsToken]: '!=' };
const SIGN = { [K.PlusToken]: '+', [K.MinusToken]: '-', [K.AsteriskToken]: '*', [K.SlashToken]: '/', [K.PercentToken]: '%' };
const KNOWN = {
  [K.PlusToken]: (x, y) => x + y, [K.MinusToken]: (x, y) => x - y, [K.AsteriskToken]: (x, y) => x * y, [K.SlashToken]: (x, y) => x / y,
  [K.PercentToken]: (x, y) => x % y, [K.AsteriskAsteriskToken]: (x, y) => x ** y, [K.LessThanToken]: (x, y) => x < y, [K.GreaterThanToken]: (x, y) => x > y,
  [K.LessThanEqualsToken]: (x, y) => x <= y, [K.GreaterThanEqualsToken]: (x, y) => x >= y, [K.EqualsEqualsEqualsToken]: (x, y) => x === y,
  [K.ExclamationEqualsEqualsToken]: (x, y) => x !== y, [K.AmpersandToken]: (x, y) => x & y, [K.BarToken]: (x, y) => x | y, [K.CaretToken]: (x, y) => x ^ y,
  [K.LessThanLessThanToken]: (x, y) => x << y, [K.GreaterThanGreaterThanToken]: (x, y) => x >> y, [K.GreaterThanGreaterThanGreaterThanToken]: (x, y) => x >>> y,
};
