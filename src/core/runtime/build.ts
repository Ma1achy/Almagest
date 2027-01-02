export const buildName = (): string => {
  const source = typeof __ALMAGEST_BUILD_SOURCE__ === 'object' ? __ALMAGEST_BUILD_SOURCE__ : null;
  if (!source) return 'Development';
  return source.mode === 'build'
    ? (source.commit?.slice(0, 7) ?? 'unknown') + (source.dirty ? ' and changes' : '')
    : 'Development';
};

// source: seven sweeps of 1 and 2 January 2027 timed the developers' page, where a hand fetches every file by itself, and were read as what a visitor waits for
export const timedOn = (): string => buildName() === 'Development' ? "developers' page" : 'built ' + buildName();

export const buildVersion = (): string => {
  const v = typeof __ALMAGEST_VERSION__ === 'string' && __ALMAGEST_VERSION__ ? __ALMAGEST_VERSION__ : '0.1.0';
  return `${v} (${buildName()})`;
};

export function recordBuild(): string {
  const source = typeof __ALMAGEST_BUILD_SOURCE__ === 'object' ? __ALMAGEST_BUILD_SOURCE__ : null;
  return source?.mode === 'build' && source.dirty === false && source.commit ? source.commit : '';
}

// source: tools/build/page/laws.ts, the digest of all files that the jobs of a source are made by, '*' for the sources that share one card
export function lawsOf(source: string): string {
  const laws = typeof __ALMAGEST_LAWS__ === 'object' ? __ALMAGEST_LAWS__ : {};
  for (let id = source; id; id = id.slice(0, Math.max(0, id.lastIndexOf('/')))) {
    const digest = laws[id];
    if (digest) return digest;
  }
  return laws['*'] ?? recordBuild();
}

// source: tools/build/page/laws.ts; a page that is being worked on has no digest of its own, and takes what stands beside its files
export const homeLaws = (standing: string): string => typeof __ALMAGEST_HOME_LAWS__ === 'string' ? __ALMAGEST_HOME_LAWS__ : standing;
