export function planetShaderPath(name) {
  const path = name.replace(/^(air|cloud|sea|solid)-/, '$1/');
  return (path === 'cloud/blend' ? 'cloud/interpolation' : path) + '.wgsl';
}
