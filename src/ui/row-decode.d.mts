export interface Layout { name: string; size: number; members?: { name: string; offset: number; type: unknown }[] }
export const scalar: Record<string, Float32ArrayConstructor | Int32ArrayConstructor | Uint32ArrayConstructor>;
export function layoutOf(name: string, sources: string[], table?: unknown): Layout;
export function decodeRows(buffer: ArrayBuffer, layout: Layout): { rows: unknown[]; nonFinite: number };
export function textureValues(bytes: ArrayBuffer, format: string): { values: Float32Array; channels: number; nonFinite: number };
