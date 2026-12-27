export interface Files { air: () => Promise<ArrayBuffer>; state?: () => Promise<ArrayBuffer> }
