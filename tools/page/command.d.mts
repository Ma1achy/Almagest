export function command(args: string[]): { request: { action: string; kind?: string; seed?: number; at?: string; fault?: unknown }; port: number; output?: string };
