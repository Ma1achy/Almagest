import type { BrowserContext, Page } from '@playwright/test';

export function hands(options: {
  page: Page;
  context: BrowserContext;
  errors: string[];
  events: string[];
  timeout: number;
  only: true;
}): Promise<{ act(words: string[]): Promise<{ did: string; held: string[]; errors: string[] }> }>;
