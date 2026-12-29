// The committed module is valid WGSL with G2 enabled. Remove the
// optional declarations and code before the normal import pass so a
// disabled build gives the driver exactly the original shader source.
export function gasShader(source: string, enabled: boolean) {
  if (enabled || !source.includes('/*gas*/')) return source;
  return source.replace(/\/\*gas\*\/[\s\S]*?\/\*endgas\*\//g, '')
    .replace(/\/\*legacy:([\s\S]*?)\*\//g, '$1');
}
