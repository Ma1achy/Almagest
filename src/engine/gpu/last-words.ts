/**
 * What a compiler said, short enough for a report. Some browsers put the error first and the shader after it, others the whole shader
 * first and the error last: both ends stay, and what lies between them goes.
 */
export function lastWords(text: string, head = 2, tail = 4, width = 240): string {
  const cut = (l: string) => l.length > width ? l.slice(0, width) + '...' : l, lines = text.split('\n').map(l => l.trimEnd()).filter(Boolean);
  if (lines.length <= head + tail) return lines.map(cut).join('\n');
  return [...lines.slice(0, head), `[${lines.length - head - tail} lines left out]`, ...lines.slice(-tail)].map(cut).join('\n');
}

/** Pipelines that could not be made, newest last: at their use the device only says that they are invalid. */
export const refusedPipelines: string[] = [];
export function noteRefused(text: string): void { if (!refusedPipelines.includes(text)) { refusedPipelines.push(text); if (refusedPipelines.length > 8) refusedPipelines.shift(); } }
