export function gasShader(source: string, enabled: boolean) {
  if (enabled || !source.includes('/*gas*/')) return source;
  return source.replace(/\/\*gas\*\/[\s\S]*?\/\*endgas\*\//g, '')
    .replace(/\/\*legacy:([\s\S]*?)\*\//g, '$1');
}
