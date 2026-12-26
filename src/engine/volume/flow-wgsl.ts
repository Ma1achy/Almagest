/**
 * Shader joints of the stored flow (engine/volume/shaders/flow.wgsl). They sit in the march and the
 * cull as `// #flow` comments, so a scene without a stored flow compiles exactly the
 * shaders it compiled before; `withFlow` uncomments them for the scenes that hold one.
 */
export function withFlow(source: string, module = ''): string {
  const out = source.replace('// #flow-module', module).replace(/^(\s*)\/\/ #flow /gm, '$1');
  if (out === source) throw new Error('The shader lost its stored-flow markers');
  return out;
}
