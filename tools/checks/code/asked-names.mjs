import { relative, sep } from 'node:path';
import ts from 'typescript';

export const ASKED_NAME_SAYS = {
  'asked-name': 'The type of this value does not tell of this name, so a rename passes here unseen. Add the part to the type, as one that may be missing, and read it.',
};

const OPEN = ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.NonPrimitive | ts.TypeFlags.Never;
const near = file => file.split('/').slice(-2).join('/');
const isMember = n => ts.isPropertySignature(n) || ts.isMethodSignature(n) || ts.isPropertyDeclaration(n) || ts.isMethodDeclaration(n) || ts.isAccessor(n) || ts.isPropertyAssignment(n) || ts.isShorthandPropertyAssignment(n) || ts.isParameterPropertyDeclaration(n, n.parent);

function namesOf(program) {
  const names = new Set();
  for (const source of program.getSourceFiles()) (function walk(n) {
    if (isMember(n) && n.name && (ts.isIdentifier(n.name) || ts.isStringLiteralLike(n.name))) names.add(n.name.text);
    ts.forEachChild(n, walk);
  })(source);
  return names;
}

export function askedNames(program, root) {
  const checker = program.getTypeChecker(), out = [];
  let names;
  const isOpen = type => type.flags & OPEN || type.symbol?.name === 'globalThis' || type.isIntersection() && type.types.some(isOpen);
  const holds = (type, name) => {
    const real = checker.getBaseConstraintOfType(type) ?? type;
    if (real.isUnion()) return real.types.some(t => holds(t, name));
    if (isOpen(real) || !(checker.getPropertiesOfType(real).length || real.getStringIndexType())) return (names ??= namesOf(program)).has(name);
    return !!checker.getPropertyOfType(real, name) || !!real.getStringIndexType();
  };
  for (const source of program.getSourceFiles()) {
    const file = relative(root, source.fileName).split(sep).join('/');
    if (!file.startsWith('src/') || source.isDeclarationFile) continue;
    (function walk(n) {
      if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.InKeyword && ts.isStringLiteralLike(n.left) && !holds(checker.getTypeAtLocation(n.right), n.left.text)) {
        const what = `asks for '${n.left.text}' in ${n.right.getText(source).replace(/\s+/g, ' ')}`;
        out.push({ rule: 'asked-name', file, line: source.getLineAndCharacterOfPosition(n.getStart(source)).line + 1, key: `${near(file)}: ${what}`, what });
      }
      ts.forEachChild(n, walk);
    })(source);
  }
  return out;
}
