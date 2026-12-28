export function consoleAnswer(answer: unknown) {
  const lines = (answer as { value?: { lines?: unknown } } | null)?.value?.lines;
  return Array.isArray(lines) && lines.every(line => typeof line === 'string') ? lines.join('\n') : JSON.stringify(answer);
}
