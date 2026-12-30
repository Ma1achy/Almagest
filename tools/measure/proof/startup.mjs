import { readPlugs } from '../../../src/session/plug/read.mjs';
import { runCommand } from './revision.mjs';

const cli = 'tools/cli/almagest.mjs';
const invoke = (root, args, input) => runCommand(root, process.execPath, [cli, ...args], { input });
const issue = (name, told, error) => ({ kind: name, reason: told.error?.message || told.stderr.trim() || String(error), next: `node ${cli} ${name === 'cli-start' ? 'help --json' : 'mcp'}` });

export async function cardStartup(root) {
  try {
    const cards = await readPlugs(root);
    return { state: 'passed', count: cards.length, faults: [] };
  } catch (error) {
    return { state: 'failed', faults: error.faults ?? [{ kind: 'card-load-failed', reason: String(error) }] };
  }
}

export function transports(root) {
  const help = invoke(root, ['help', '--json']);
  const input = [
    { id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'join-check', version: '1' } } },
    { method: 'notifications/initialized' },
    { id: 2, method: 'tools/list' },
  ].map(message => JSON.stringify({ jsonrpc: '2.0', ...message })).join('\n') + '\n';
  const mcp = invoke(root, ['mcp'], input), faults = [];
  let verbs, tools;
  try {
    verbs = JSON.parse(help.stdout).data.verbs;
    if (help.status !== 0 || !verbs.some(verb => verb.name === 'help')) faults.push(issue('cli-start', help, 'Help did not list its own verb.'));
  } catch (error) { faults.push(issue('cli-start', help, error)); }
  try {
    const messages = mcp.stdout.trim().split('\n').map(line => JSON.parse(line));
    tools = messages.find(message => message.id === 2)?.result?.tools;
    if (mcp.status !== 0 || !messages.find(message => message.id === 1)?.result?.protocolVersion || !tools?.some(tool => tool.name === 'do')) {
      faults.push(issue('mcp-start', mcp, 'MCP did not complete its handshake and list do.'));
    }
  } catch (error) { faults.push(issue('mcp-start', mcp, error)); }
  return { cliVerbs: verbs?.length, mcpTools: tools?.length, faults };
}
