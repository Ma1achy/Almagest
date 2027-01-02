import { graph } from './files.mjs';

export function testsOf(files, touched) {
  const users = new Map();
  for (const [file, node] of graph(files)) for (const edge of node.edges) if (edge.mode !== 'scan') {
    if (!users.has(edge.to)) users.set(edge.to, new Set());
    users.get(edge.to).add(file);
  }
  const queue = [...touched], found = new Set(queue);
  for (const file of queue) for (const reader of users.get(file) ?? []) if (!found.has(reader)) {
    found.add(reader);
    queue.push(reader);
  }
  return [...found].filter(file => /^tests\/unit\/.*\.test\.[cm]?[jt]s$/.test(file) && files.has(file)).sort();
}
