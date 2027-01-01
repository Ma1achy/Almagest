export const buildName = (): string => {
  const source = typeof __ALMAGEST_BUILD_SOURCE__ === 'object' ? __ALMAGEST_BUILD_SOURCE__ : null;
  if (!source) return 'Development';
  return source.mode === 'build'
    ? (source.commit?.slice(0, 7) ?? 'unknown') + (source.dirty ? ' and changes' : '')
    : 'Development';
};

export const buildVersion = (): string => {
  const v = typeof __ALMAGEST_VERSION__ === 'string' && __ALMAGEST_VERSION__ ? __ALMAGEST_VERSION__ : '0.1.0';
  return `${v} (${buildName()})`;
};

export function recordBuild(): string {
  const source = typeof __ALMAGEST_BUILD_SOURCE__ === 'object' ? __ALMAGEST_BUILD_SOURCE__ : null;
  return source?.mode === 'build' && source.dirty === false && source.commit ? source.commit : '';
}
