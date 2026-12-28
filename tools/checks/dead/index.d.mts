export interface Finding {
  id: string;
  file: string;
  kind: string;
  name?: string;
  line: number;
  who: string[];
  from: string[];
  internal?: boolean;
  launchedBy?: string[];
  dead: boolean;
  waiting?: string;
}
export function reach(files: Map<string, string>): Finding[];
export function against(waiting: { reason: string; items: string[] }[], rows: Finding[]): {
  fresh: Finding[]; mended: string[]; errors: string[];
};
