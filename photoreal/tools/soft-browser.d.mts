import type { Browser, BrowserType } from '@playwright/test';
export const STOPPED: 86;
export function realAdapter(line: string): string | null;
export function findShell(env?: Record<string, string | undefined>, platform?: string): string;
export function chipOptions(args?: string[]): { executablePath: string; args: string[] };
export function chipBrowser(type: BrowserType, options?: { args?: string[] }): Promise<Browser>;
export function openBrowser(type: BrowserType, options?: { args?: string[] }): Promise<Browser>;
export function softBrowser(chromium: BrowserType, options?: { args?: string[]; log?: (line: string) => void }): Promise<Browser>;
export function guarded(shell: string, dir: string): { run: string; said: string; watch(each: (line: string) => void): { heard(): boolean; end(): void } };
