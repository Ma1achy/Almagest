import ts from 'typescript';
import { toRel } from './reach.mjs';

export const DEFAULT_ROOTS = [
  { file: 'src/engine/simulate/worlds/scene.ts', name: 'Sphere' },
  { file: 'src/universe/systems/record.ts', name: 'StarSystem' },
];

const NULLISH_FLAGS = ts.TypeFlags.Null | ts.TypeFlags.Undefined | ts.TypeFlags.Void;
const PRIMITIVE_FLAGS = ts.TypeFlags.StringLike | ts.TypeFlags.NumberLike | ts.TypeFlags.BooleanLike
  | ts.TypeFlags.BigIntLike | ts.TypeFlags.ESSymbolLike | ts.TypeFlags.Any | ts.TypeFlags.Unknown
  | ts.TypeFlags.Never | ts.TypeFlags.Void | ts.TypeFlags.Null | ts.TypeFlags.Undefined;

const BUILTIN_NAMES = new Set([
  'Array', 'ReadonlyArray', 'Float32Array', 'Float64Array', 'Int8Array', 'Uint8Array', 'Uint8ClampedArray',
  'Int16Array', 'Uint16Array', 'Int32Array', 'Uint32Array', 'BigInt64Array', 'BigUint64Array',
  'ArrayBuffer', 'SharedArrayBuffer', 'DataView', 'Date', 'RegExp', 'Promise', 'Error',
  'Map', 'ReadonlyMap', 'Set', 'ReadonlySet', 'WeakMap', 'WeakSet', 'URL', 'Function',
]);

export function declIdOf(decl, root) {
  const sf = decl.getSourceFile();
  return `${toRel(root, sf.fileName)}:${decl.getStart(sf)}`;
}

export function declNodesOfSymbol(sym, seen = new Set()) {
  if (!sym || seen.has(sym)) return [];
  seen.add(sym);
  const direct = sym.declarations?.length ? sym.declarations : (sym.valueDeclaration ? [sym.valueDeclaration] : []);
  if (direct.length) return direct;
  const links = sym.links;
  if (links?.syntheticOrigin) return declNodesOfSymbol(links.syntheticOrigin, seen);
  if (links?.target) return declNodesOfSymbol(links.target, seen);
  return [];
}

export function declIdsOfSymbol(sym, root) {
  const ids = new Set();
  for (const decl of declNodesOfSymbol(sym)) {
    const sf = decl.getSourceFile();
    if (!sf || sf.isDeclarationFile) continue;
    ids.add(declIdOf(decl, root));
  }
  return [...ids];
}

export function nonNullParts(type) {
  if (!type) return [];
  if (type.isUnion()) return type.types.flatMap(nonNullParts);
  if (type.flags & NULLISH_FLAGS) return [];
  return [type];
}

export function primitiveKindOf(type) {
  if (type.flags & ts.TypeFlags.StringLike) return 'text';
  if (type.flags & ts.TypeFlags.NumberLike) return 'number';
  if (type.flags & ts.TypeFlags.BooleanLike) return 'boolean';
  if (type.flags & ts.TypeFlags.BigIntLike) return 'bigint';
  return undefined;
}

export function isRecordMapType(type, checker) {
  const alias = type.aliasSymbol?.name ?? type.target?.aliasSymbol?.name;
  if (alias === 'Record') return true;
  if (type.flags & ts.TypeFlags.Object) {
    const flags = type.objectFlags;
    if ((flags & ts.ObjectFlags.Mapped) && alias && (alias === 'Readonly' || alias === 'Partial' || alias === 'Required')) {
      const arg = type.aliasTypeArguments?.[0];
      if (arg && isRecordMapType(arg, checker)) return true;
    }
    if (type.getStringIndexType() && checker.getPropertiesOfType(type).length === 0) return true;
  }
  return false;
}

function recordMapValueType(type, checker) {
  const alias = type.aliasSymbol?.name ?? type.target?.aliasSymbol?.name;
  if (alias === 'Record' && type.aliasTypeArguments?.[1]) return type.aliasTypeArguments[1];
  if (alias && (alias === 'Readonly' || alias === 'Partial' || alias === 'Required') && type.aliasTypeArguments?.[0]) {
    const inner = recordMapValueType(type.aliasTypeArguments[0], checker);
    if (inner) return inner;
  }
  return type.getStringIndexType();
}

function isBrandedPrimitive(type) {
  return type.isIntersection() && type.types.some(t => !!(t.flags & PRIMITIVE_FLAGS));
}

function isBuiltinOrExternal(type, root) {
  const sym = type.getSymbol();
  if (!sym) return false;
  if (BUILTIN_NAMES.has(sym.name)) return true;
  const decls = sym.declarations;
  if (!decls?.length) return false;
  return decls.every(d => {
    const sf = d.getSourceFile();
    if (!sf || sf.isDeclarationFile) return true;
    const rel = toRel(root, sf.fileName);
    return !rel.startsWith('src/') && rel.includes('node_modules');
  });
}

function isCallableOnly(type, checker) {
  return type.getCallSignatures().length > 0 && checker.getPropertiesOfType(type).length === 0;
}

function isRecordObject(type, checker, root) {
  if (!type || (type.flags & PRIMITIVE_FLAGS) || isBrandedPrimitive(type)) return false;
  if (checker.isArrayType(type) || checker.isTupleType(type)) return false;
  if (isRecordMapType(type, checker)) return false;
  if (isBuiltinOrExternal(type, root)) return false;
  if (isCallableOnly(type, checker)) return false;
  const props = checker.getPropertiesOfType(type);
  return props.length > 0;
}

function isDataProperty(prop) {
  if (prop.escapedName.startsWith('__@')) return false;
  const decls = declNodesOfSymbol(prop);
  if (!decls.length) return false;
  return decls.some(d => {
    if (ts.isMethodSignature(d) || ts.isMethodDeclaration(d)) return false;
    const modFlags = ts.canHaveModifiers(d) ? ts.getCombinedModifierFlags(d) : 0;
    if (modFlags & (ts.ModifierFlags.Private | ts.ModifierFlags.Protected)) return false;
    return !d.getSourceFile().isDeclarationFile;
  });
}

function mixedPrimitiveBranches(type, checker, root) {
  const parts = nonNullParts(type);
  if (parts.length < 2) return [];
  let hasObject = false;
  const primitives = new Set();
  for (const part of parts) {
    const prim = primitiveKindOf(part);
    if (prim) primitives.add(prim);
    else if (isRecordObject(part, checker, root) || checker.isArrayType(part) || isRecordMapType(part, checker)) hasObject = true;
  }
  return hasObject ? [...primitives].sort() : [];
}

function unwrapContainerStep(type, checker, root, seen = new Set()) {
  const results = [];
  for (const part of nonNullParts(type)) {
    if (seen.has(part)) continue;
    seen.add(part);
    if (checker.isArrayType(part)) {
      const elem = checker.getTypeArguments(part)?.[0] ?? part.getNumberIndexType();
      if (elem) {
        for (const sub of unwrapContainerStep(elem, checker, root, seen)) results.push({ type: sub.type, suffix: '[]' + sub.suffix });
      }
    } else if (checker.isTupleType(part)) {
      const elems = checker.getTypeArguments(part) ?? [];
      for (const elem of elems) {
        for (const sub of unwrapContainerStep(elem, checker, root, seen)) results.push({ type: sub.type, suffix: '[]' + sub.suffix });
      }
    } else if (isRecordMapType(part, checker)) {
      const val = recordMapValueType(part, checker);
      if (val) {
        for (const sub of unwrapContainerStep(val, checker, root, seen)) results.push({ type: sub.type, suffix: '[]' + sub.suffix });
      }
    } else if (isRecordObject(part, checker, root)) {
      results.push({ type: part, suffix: '' });
    }
  }
  return results;
}

function typeSignatureKey(type, checker, root) {
  const sym = type.getSymbol();
  if (sym?.declarations?.length && sym.name !== '__type' && sym.name !== '__object') {
    const first = sym.declarations[0];
    if (!first.getSourceFile().isDeclarationFile) {
      const typeArgs = checker.getTypeArguments(type);
      const argsKey = typeArgs?.length ? '<' + typeArgs.map(t => checker.typeToString(t)).join(',') + '>' : '';
      return `${declIdOf(first, root)}#${sym.name}${argsKey}`;
    }
  }
  const propKeys = checker.getPropertiesOfType(type)
    .filter(isDataProperty)
    .map(p => `${p.name}=${declIdsOfSymbol(p, root).sort().join('|')}`)
    .sort();
  return propKeys.length ? '{' + propKeys.join(';') + '}' : undefined;
}

export function collectSchema(program, root, roots = DEFAULT_ROOTS) {
  const checker = program.getTypeChecker();
  const fields = [];
  const fieldByPath = new Map();
  const declToFields = new Map();
  const typeNodes = new Map();

  function findRootType(spec) {
    for (const sf of program.getSourceFiles()) {
      if (toRel(root, sf.fileName) !== spec.file) continue;
      const modSym = checker.getSymbolAtLocation(sf);
      if (modSym) {
        const exp = checker.getExportsOfModule(modSym).find(s => s.name === spec.name);
        if (exp) return checker.getDeclaredTypeOfSymbol(exp);
      }
      for (const stmt of sf.statements) {
        if ((ts.isInterfaceDeclaration(stmt) || ts.isTypeAliasDeclaration(stmt)) && stmt.name.text === spec.name) {
          const sym = checker.getSymbolAtLocation(stmt.name);
          if (sym) return checker.getDeclaredTypeOfSymbol(sym);
        }
      }
    }
    return undefined;
  }

  function registerDecl(declId, field) {
    let set = declToFields.get(declId);
    if (!set) declToFields.set(declId, set = new Set());
    set.add(field);
  }

  const queue = [];

  for (const spec of roots) {
    const type = findRootType(spec);
    if (!type) throw new Error(`Record root ${spec.name} was not found in ${spec.file}. Check the root file and type name.`);
    const label = spec.label ?? spec.name;
    for (const step of unwrapContainerStep(type, checker, root)) {
      const key = typeSignatureKey(step.type, checker, root);
      if (!key) continue;
      let node = typeNodes.get(key);
      if (!node) {
        node = { key, type: step.type, path: label + step.suffix, parentFields: new Set(), expanded: false };
        typeNodes.set(key, node);
        queue.push(node);
      }
    }
  }

  while (queue.length) {
    const owner = queue.shift();
    if (owner.expanded) continue;
    owner.expanded = true;

    const props = checker.getPropertiesOfType(owner.type).filter(isDataProperty);
    for (const prop of props) {
      const propType = checker.getTypeOfSymbol(prop);
      const parts = nonNullParts(propType);
      if (!parts.length) continue;
      if (parts.every(p => !!(p.flags & ts.TypeFlags.Never))) continue;

      const declIds = declIdsOfSymbol(prop, root);
      if (!declIds.length) continue;

      const path = `${owner.path}.${prop.name}`;
      let field = fieldByPath.get(path);
      if (!field) {
        field = {
          path,
          name: prop.name,
          ownerKey: owner.key,
          declIds: new Set(declIds),
          parentFields: owner.parentFields,
          primitiveBranches: new Set(mixedPrimitiveBranches(propType, checker, root)),
          childTypeKeys: new Set(),
        };
        fieldByPath.set(path, field);
        fields.push(field);
      } else {
        for (const id of declIds) field.declIds.add(id);
        for (const b of mixedPrimitiveBranches(propType, checker, root)) field.primitiveBranches.add(b);
      }
      for (const id of declIds) registerDecl(id, field);

      for (const step of unwrapContainerStep(propType, checker, root)) {
        const childKey = typeSignatureKey(step.type, checker, root);
        if (!childKey) continue;
        field.childTypeKeys.add(childKey);
        let childNode = typeNodes.get(childKey);
        if (!childNode) {
          childNode = { key: childKey, type: step.type, path: path + step.suffix, parentFields: new Set([field]), expanded: false };
          typeNodes.set(childKey, childNode);
          queue.push(childNode);
        } else {
          childNode.parentFields.add(field);
        }
      }
    }
  }

  return { fields, declToFields, typeNodes };
}
