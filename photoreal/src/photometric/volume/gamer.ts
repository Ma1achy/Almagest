/** Experimental specialization selected before constructing the renderer. */
export const gamerMode = (globalThis as { __gamer?: string }).__gamer ?? 'off';

export function gamerShader(code: string): string {
  return gamerMode === 'off' ? code : code.replace('const GAMER_MUL = false;', 'const GAMER_MUL = true;');
}
