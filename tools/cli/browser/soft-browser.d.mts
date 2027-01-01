import type { Browser, BrowserType } from '@playwright/test';

export type SoftwareDriver = 'swiftshader' | 'lavapipe';
export interface AdapterInfoRecord {
  vendor: string;
  architecture: string;
  device: string;
  description: string;
  isFallbackAdapter: boolean;
}
export interface SoftwareAdapter {
  driver: SoftwareDriver;
  adapter: string;
  info?: AdapterInfoRecord;
}
export type SoftwareLaunchFault =
  | { kind: 'unknown-driver'; driver: string; message: string }
  | { kind: 'unsupported-platform'; driver: SoftwareDriver; platform: string; message: string }
  | { kind: 'missing-icd'; tried: string[]; message: string };
export type SoftwareAdapterFault =
  | { kind: 'unknown-driver'; driver: string; message: string }
  | { kind: 'no-adapter'; driver: SoftwareDriver; adapter: 'none'; message: string }
  | { kind: 'wrong-adapter'; driver: SoftwareDriver; adapter: string; message: string };
export type SoftResult<T, E> = { ok: true; value: T } | { ok: false; error: E };

export const STOPPED: 86;
export const SOFTWARE_DRIVERS: readonly SoftwareDriver[];
export const LAVAPIPE_ICDS: readonly string[];
export function softwareDriver(asked?: string, env?: Record<string, string | undefined>): SoftResult<SoftwareDriver, { kind: 'unknown-driver'; driver: string; message: string }>;
export function findLavapipeIcd(env?: Record<string, string | undefined>, exists?: (path: string) => boolean): SoftResult<string, { kind: 'missing-icd'; tried: string[]; message: string }>;
export function softwareLaunch(asked?: string, options?: { platform?: string; env?: Record<string, string | undefined>; exists?: (path: string) => boolean; args?: string[] }): SoftResult<{ driver: SoftwareDriver; args: string[]; ignoreDefaultArgs: string[]; env?: Record<string, string | undefined> }, SoftwareLaunchFault>;
export function checkSoftwareAdapter(asked: string | undefined, found: string | AdapterInfoRecord): SoftResult<SoftwareAdapter, SoftwareAdapterFault>;
export function verifySoftwareAdapter(browser: Browser, driver?: string): Promise<SoftResult<SoftwareAdapter, SoftwareAdapterFault>>;
export function adapterDetails(browser: Browser): Promise<'none' | AdapterInfoRecord>;
export function softwareAdapterOf(browser: Browser): SoftwareAdapter | undefined;
export function realAdapter(line: string): string | null;
export function withoutSwiftShader(shell: string, store?: string): string;
export function findShell(env?: Record<string, string | undefined>, platform?: string): string;
export function chipOptions(args?: string[]): { executablePath: string; args: string[] };
export function chipBrowser(type: BrowserType, options?: { args?: string[] }): Promise<Browser>;
export function openBrowser(type: BrowserType, options?: { args?: string[]; driver?: SoftwareDriver }): Promise<Browser>;
export function softBrowser(chromium: BrowserType, options?: { args?: string[]; log?: (line: string) => void; driver?: SoftwareDriver }): Promise<Browser>;
export function guarded(shell: string, dir: string): { run: string; said: string; watch(each: (line: string) => void): { heard(): boolean; end(): void } };
export function withLlvm(shell: string, library?: string, store?: string): string;
