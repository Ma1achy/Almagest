import type { PassRecord } from './record.dev';

export interface Resource { name: string; bytes: number; format: string; size: number[] }
export interface Repeated { name: string; offset: number; bytes: number }

export interface FrameReport {
  passes: (Pick<PassRecord, 'name' | 'pipelines' | 'dispatches' | 'draws'> & {
    resources: Resource[]; incomplete: boolean; bytes: number;
  })[];
  repeated: Repeated[];
}
