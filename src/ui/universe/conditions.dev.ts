import { nearest, usage } from '../verbs.mjs';

export function field(root: unknown, path: string): unknown {
  let value = root;
  for (const key of path.split('.')) {
    if (value == null || typeof value !== 'object' || !Object.hasOwn(value, key))
      usage(`Unknown field ${key}. Try ${nearest(key, Object.keys(value ?? {}))}`);
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}
export function testCondition(root: unknown, condition: string) {
  const match = /^([\w.]+)(?:\s*(==|!=|>=|<=|=|>|<)\s*(.+))?$/.exec(condition);
  if (!match) usage('Try check ground.settled or check "counts.bodies>0"');
  const [, path, op, wanted] = match, actual = field(root, path!);
  const bound = typeof actual === 'number' && op ? Number.isFinite(Number(wanted)) ? Number(wanted) : usage('Give a finite number') : 0;
  const pass = !op ? actual === true : op === '!=' ? String(actual) !== wanted : op === '=' || op === '==' ? String(actual) === wanted
    : typeof actual === 'number' && (op === '>' ? actual > bound : op === '<' ? actual < bound : op === '>=' ? actual >= bound : actual <= bound);
  return { condition, actual, pass };
}
