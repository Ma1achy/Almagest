import { succeeded } from '../../core/result';
import type { AgentRequest, AgentVisit } from './visit';
import { unusable, type Answer } from './answer';

export async function fromVisit({ agent }: AgentRequest, read: (visit: AgentVisit) => unknown): Answer {
  return agent ? succeeded(await read(agent)) : unusable('Open a visit before asking about the page');
}
