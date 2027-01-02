import ts from 'typescript';
import { treeOf } from '../parsed.mjs';
import { isPlug } from './plug.mjs';
import { runtimeGraph } from './triage.mjs';

export const PHYSICS_SAYS = {
  'core-physics': 'Keep the rest of core independent of physics. Move the law into src/core/physics or use a plain maths type.',
  'world-camera': 'Pass the place, direction and image size to the world. Keep the camera in the renderer.',
  kepler: 'Kepler’s equation already has a solver. Use eccentricAnomaly or anomaly from src/core/physics/orbits.',
};

const strip = node => ts.isParenthesizedExpression(node) ? strip(node.expression) : node;
const binary = (node, op) => ts.isBinaryExpression(node) && node.operatorToken.kind === op;
const isCamera = file => file.startsWith('src/engine/') && file.includes('/camera/');

function keplerLoop(loop, tree) {
  const residuals = new Set(), slopes = new Set(), values = new Map();
  let fixedPoint = false;
  const text = node => strip(node).getText(tree);
  const trig = node => {
    if (ts.isIdentifier(node)) return values.get(node.text);
    if (!ts.isCallExpression(node) || node.arguments.length !== 1) return;
    const name = text(node.expression).split('.').at(-1);
    if (/^(sin|cos)h?$/.test(name)) return { name, angle: text(node.arguments[0]) };
  };
  function product(node) {
    if (!binary(node, ts.SyntaxKind.AsteriskToken)) return;
    for (const [a, b] of [[node.left, node.right], [node.right, node.left]]) {
      const fn = trig(strip(b));
      if (fn) return { ...fn, key: text(a) + ':' + fn.angle };
    }
  }
  function visit(node) {
    if (ts.isFunctionLike(node) || ts.isIterationStatement(node, false)) return;
    if (ts.isVariableDeclaration(node) && node.initializer) {
      const init = strip(node.initializer);
      if (ts.isIdentifier(node.name)) values.set(node.name.text, trig(init));
      if (ts.isArrayBindingPattern(node.name) && node.name.elements.length === 2
          && ts.isCallExpression(init) && init.arguments.length === 1 && /^(trig|sincos)$/i.test(text(init.expression))) {
        const angle = text(init.arguments[0]);
        node.name.elements.forEach((el, i) => values.set(text(el), { name: i ? 'cos' : 'sin', angle }));
      }
    }
    if (binary(node, ts.SyntaxKind.MinusToken)) {
      const right = product(strip(node.right)), left = product(strip(node.left));
      if (right?.name === 'sin' && text(node.left) === right.angle) residuals.add(right.key);
      if (right?.name === 'cos' && text(node.left) === '1') slopes.add(right.key);
      if (left?.name === 'sinh' && text(node.right) === left.angle) residuals.add('h:' + left.key);
      if (left?.name === 'cosh' && text(node.right) === '1') slopes.add('h:' + left.key);
    }
    if (binary(node, ts.SyntaxKind.EqualsToken)) {
      const sum = strip(node.right);
      if (binary(sum, ts.SyntaxKind.PlusToken)) {
        const term = product(strip(sum.right)) ?? product(strip(sum.left));
        if (term?.name === 'sin' && text(node.left) === term.angle) fixedPoint = true;
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(loop.statement);
  return fixedPoint || [...residuals].some(key => slopes.has(key));
}

export function physicsPlaces(files) {
  const faults = [];
  const fault = (rule, file, line, what) => faults.push({ rule, file, line, what, key: file + ': ' + what });
  const { lines } = runtimeGraph(files, true, files, (file, target) =>
    !(file === 'src/core/plugs/cards.ts' && isCamera(target) && isPlug(target)));
  for (const [file, imports] of lines) {
    if (/^src\/(core|makers|universe)\//.test(file)) {
      for (const [target, line] of imports) {
        if (file.startsWith('src/core/') && !file.startsWith('src/core/physics/') && target.startsWith('src/core/physics/'))
          fault('core-physics', file, line, 'imports ' + target);
        if (isCamera(target))
          fault('world-camera', file, line, 'imports ' + target);
      }
    }
    if (!/\.(?:ts|mts|mjs)$/.test(file) || file.startsWith('src/core/physics/orbits/')) continue;
    const source = files.get(file);
    if (!source.includes('*') || !source.includes('-') && !source.includes('+')) continue;
    const tree = treeOf(file, source);
    function visit(node) {
      if (ts.isIterationStatement(node, false) && keplerLoop(node, tree))
        fault('kepler', file, tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1, 'iterates Kepler’s equation');
      ts.forEachChild(node, visit);
    }
    visit(tree);
  }
  return faults;
}
