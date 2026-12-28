export function trackedPaths(root: string): Set<string>;
export function trackedFiles(root: string, wanted?: (name: string) => boolean, paths?: ReadonlySet<string>): Map<string, string>;
