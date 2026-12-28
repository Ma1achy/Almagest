import ts from 'typescript';
import { treeOf } from '../parsed.mjs';

export const STOPWATCH_SAYS = {
  stopwatch: 'A busy machine can fail this unit test. Count work instead, or use a fake clock to test a schedule.',
};

const CLOCK = /^(?:(?:window|globalThis|self)\.)?(?:performance\.(?:now|measure)|Date\.now|(?:process\.)?(?:hrtime(?:\.bigint)?|cpuUsage|uptime))$/;
const LIMIT = /^(?:toBe(?:Greater|Less)Than(?:OrEqual)?|toBeWithin|lessThan|greaterThan|below|above|lte?|gte?)$/;
const EQUAL = /^(?:toBe|toEqual|toStrictEqual|toBeCloseTo)$/;
const COMPARE = new Set(['<', '<=', '>', '>=']);
const ASSIGN = new Set(['=', '+=', '-=', '??=', '||=']);

function inspect(tree, report) {
  const scopes = [new Map()], fake = new Set(), results = [], returns = new WeakMap();
  const text = n => n.getText(tree).replace(/\s+/g, '');
  const scopeOf = name => scopes.findLast(s => s.has(name)) ?? scopes.at(-1);
  function bind(left, value, declaration = false) {
    if (ts.isBindingPattern(left)) {
      for (const e of left.elements) if (ts.isBindingElement(e)) bind(e.name, value, declaration);
    } else if (ts.isIdentifier(left)) {
      const scope = declaration ? scopes.at(-1) : scopeOf(left.text);
      scope.set(left.text, value || (!declaration && scope.get(left.text)));
    } else if (ts.isPropertyAccessExpression(left) || ts.isElementAccessExpression(left)) {
      if (value) bind(left.expression, value);
    } else if (ts.isParenthesizedExpression(left)) bind(left.expression, value);
    else if (ts.isBinaryExpression(left)) bind(left.left, value);
  }

  function measured(n) {
    if (!n) return false;
    if (ts.isIdentifier(n)) return scopeOf(n.text).get(n.text);
    if (ts.isStringLiteralLike(n) || ts.isTypeNode(n)) return false;
    if (ts.isNewExpression(n) && text(n.expression) === 'Date' && !n.arguments?.length) return 'instant';
    if (ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n)) {
      if (CLOCK.test(text(n))) return 'instant';
      return measured(n.expression);
    }
    if (ts.isNewExpression(n) && text(n.expression) === 'Promise' && timer(n)) return 'timer';
    if (ts.isCallExpression(n)) {
      const fn = text(n.expression);
      if (CLOCK.test(fn)) return n.arguments.length ? 'duration' : 'instant';
      if (fn === 'Promise.race' && n.arguments.some(timer)) return 'duration';
      const receiver = measured(n.expression);
      if (receiver) return receiver;
      if (fn === 'Array.from' || fn.endsWith('.map')) return n.arguments.some(a => returns.has(a)) && 'duration';
      if (/^(?:Math\.|Number$|BigInt$|parseFloat$|median|percentile|mean|average|sum|max|min)/i.test(fn)) return n.arguments.some(measured);
      return false;
    }
    if (ts.isBinaryExpression(n)) {
      if (COMPARE.has(text(n.operatorToken))) return comparison(n.left, n.right) && 'comparison';
      return (measured(n.left) || measured(n.right)) && 'duration';
    }
    if (ts.isFunctionLike(n)) return returns.get(n);
    if (ts.isBlock(n)) return false;
    return ts.forEachChild(n, measured);
  }

  function timer(n) {
    if (ts.isIdentifier(n)) return measured(n) === 'timer';
    return ts.isCallExpression(n) && /^(?:(?:globalThis|window)\.)?(?:setTimeout|setInterval)$/.test(text(n.expression)) || !!ts.forEachChild(n, timer);
  }

  function comparison(a, b) {
    const left = measured(a), right = measured(b);
    return (left || right) && !(left === 'instant' && right === 'instant');
  }
  function compares(n) {
    return ts.isBinaryExpression(n) && COMPARE.has(text(n.operatorToken)) && comparison(n.left, n.right) || !!ts.forEachChild(n, compares);
  }
  function visit(n) {
    if (ts.isFunctionLike(n)) results.push(undefined);
    if (ts.isReturnStatement(n) && results.length) results[results.length - 1] ||= measured(n.expression);
    const block = ts.isBlock(n) || ts.isFunctionLike(n);
    if (block) scopes.push(new Map());
    if (ts.isParameter(n)) bind(n.name, false, true);
    if (ts.isBinaryExpression(n) && ASSIGN.has(text(n.operatorToken))) bind(n.left, measured(n.right));
    if (ts.isCallExpression(n)) {
      const to = n.expression, fn = text(to);
      if (fn === 'beforeEach' || fn === 'beforeAll') {
        if (n.arguments.some(a => /\b(?:vi|jest)\.useFakeTimers\(/.test(text(a)))) fake.add(scopes.at(-1));
      }
      if (fn === 'vi.useFakeTimers' || fn === 'jest.useFakeTimers' || /^vi\.spyOn\((?:performance|Date),['"]now['"]\)\.mock/.test(fn)) fake.add(scopes.at(-1));
      if (fn === 'vi.useRealTimers' || fn === 'jest.useRealTimers') fake.delete(scopes.at(-1));
      if (ts.isPropertyAccessExpression(to) && ['push', 'set', 'add'].includes(to.name.text) && n.arguments.some(measured)) bind(to.expression, 'duration');
      if (!scopes.some(s => fake.has(s))) {
        if (fn === 'Promise.race' && n.arguments.some(timer)) report(n);
        else if (/^(?:expect(?:\.soft)?|assert(?:\.ok)?)$/.test(fn) && n.arguments[0] && compares(n.arguments[0])) report(n);
        else if (ts.isPropertyAccessExpression(to) && (LIMIT.test(to.name.text) || EQUAL.test(to.name.text))) {
          let call = to.expression;
          while (ts.isPropertyAccessExpression(call)) call = call.expression;
          if (ts.isCallExpression(call) && /^expect(?:\.soft)?$/.test(text(call.expression))) {
            const actual = call.arguments[0];
            if (LIMIT.test(to.name.text) && comparison(actual, n.arguments[0])) report(n);
            if (actual && EQUAL.test(to.name.text) && (measured(actual) === 'duration' || ts.isIdentifier(actual) && measured(actual) === 'comparison')) report(n);
          } else if (text(to.expression) === 'assert' && comparison(n.arguments[0], n.arguments[1])) report(n);
        }
      }
    }
    if (ts.isIfStatement(n) && !scopes.some(s => fake.has(s)) && compares(n.expression)
      && (ts.isThrowStatement(n.thenStatement) || ts.isBlock(n.thenStatement) && n.thenStatement.statements.some(ts.isThrowStatement))) report(n);
    ts.forEachChild(n, visit);
    if (block) scopes.pop();
    if (ts.isFunctionLike(n)) {
      const returned = results.pop() || measured(n.body);
      if (returned) returns.set(n, returned);
      if (ts.isFunctionDeclaration(n) && n.name) bind(n.name, returned, true);
    }
    if (ts.isVariableDeclaration(n)) {
      bind(n.name, measured(n.initializer), true);
      if (n.initializer && ts.isObjectBindingPattern(n.name)) for (const part of n.name.elements) {
        if (CLOCK.test(text(n.initializer) + '.' + text(part.propertyName ?? part.name))) bind(part.name, 'instant', true);
      }
    }
  }
  visit(tree);
}

export function stopwatchPlaces(files) {
  const out = [];
  for (const [file, source] of files) {
    if (!file.startsWith('tests/unit/') || !/\.[cm]?[jt]sx?$/.test(file) || !/performance|Date|hrtime|cpuUsage|uptime|setTimeout|setInterval/.test(source)) continue;
    const tree = treeOf(file, source);
    inspect(tree, node => {
      const line = tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1;
      const what = node.getText(tree).replace(/\s+/g, ' ').slice(0, 100);
      out.push({ file, rule: 'stopwatch', line, what, key: file.split('/').slice(-2).join('/') + ': ' + what });
    });
  }
  return out;
}
