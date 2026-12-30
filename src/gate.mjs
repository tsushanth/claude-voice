// Decides which tool calls may run on their own and which need a tap on the phone.
// This stops mistakes and misheard speech. It is NOT a sandbox: a script can hide what it does.
import { alwaysAsk } from './config.mjs';
const RISKY_BASH = [
  ...alwaysAsk.map((re) => [re, 'run a command you marked as always ask']),
  [/\brm\b|\brmdir\b|\bunlink\b|\bshred\b|-delete\b|\btrash\b/, 'delete files'],
  [/\bgit\b.*\b(push\b|reset\s+--hard|clean|filter-branch|branch\s+-D|worktree\s+remove|stash\s+(?:drop|clear)|checkout\s+(--|\.)(?=\s|$)|restore\b)/s, 'change git history or remote'],
  [/\bgh\b.*\b(merge|create|close|delete|edit|comment|review|release|run|secret)\b/s, 'change something on GitHub'],
  [/\bgh\s+api\b.*(-X|--method|-f\b|-F\b|--field|--input)/s, 'change something on GitHub'],
  [/\b(fly|flyctl|wrangler|vercel|netlify|firebase|supabase|gcloud|aws|terraform|pulumi|kubectl|docker|fastlane|pm2|hcloud|stripe|twilio|eas)\b/, 'touch a deploy or cloud tool'],
  [/\b(npm|pnpm|yarn|bun|cargo|gem|twine)\s+(publish|unpublish)\b/, 'publish a package'],
  [/\bcurl\b.*(-X\s*['"]?(POST|PUT|PATCH|DELETE)|--request|-d\b|--data|--json|-F\b|--form|-T\b|--upload)/s, 'send data to a server'],
  [/\b(sudo|launchctl|crontab|killall|pkill|kill|shutdown|reboot|diskutil|dd|mkfs\S*|chmod|chown|defaults\s+write|security)\b/, 'change the system'],
  [/\b(ssh|scp|rsync|sftp)\b/, 'reach another machine'],
  [/\b(psql|mysql|mongosh|redis-cli|sqlite3)\b/, 'touch a database'],
  [/\badb\b/, 'control a phone'],
  [/\b(osascript|cliclick|open\s+-a|mail|sendmail|msmtp)\b/, 'control apps or send mail'],
  [/claude-voice|claude\s.*(--dangerously|bypass)/s, 'touch a protected tool'],
  [/\.claude\/(settings|hooks|CLAUDE\.md)|\.ssh\/|\.zshrc|\.zprofile|private_keys|LaunchAgents/, 'touch protected settings or keys'],
];
const PROTECTED_PATH = /\/\.claude\/(settings|hooks|CLAUDE\.md)|\/\.ssh\/|\/\.zshrc|\/\.zprofile|\/LaunchAgents\/|\/claude-voice\/|\/private_keys\//;
const SAFE_TOOLS = new Set(['Read','Glob','Grep','LS','WebSearch','WebFetch','TodoWrite','ToolSearch','Skill','Agent','Task','AskUserQuestion',
  'Edit','Write','NotebookEdit','MultiEdit','BashOutput','TaskOutput','TaskCreate','TaskUpdate','TaskList','TaskGet','TaskStop','KillShell','Monitor',
  'EnterPlanMode','ExitPlanMode','ListAgents','ListMcpResourcesTool','ReadMcpResourceTool','ReadMcpResourceDirTool','StructuredOutput','ReportFindings']);
const READ_VERB = /^(get|list|search|read|fetch|find|query|describe|check|browse|whoami|lookup|show|view|export-?read)([-_A-Z]|$)/;

export function classify(tool, input = {}) {
  if (tool === 'Bash' || tool === 'Monitor') {
    const cmd = String(input.command ?? '');
    for (const [re, why] of RISKY_BASH) if (re.test(cmd)) return { ask: true, why };
    return { ask: false };
  }
  if (tool.startsWith('mcp__')) {
    const name = tool.split('__').pop().replace(/^(gmail|public|bb|db|TwilioApiV2010--)_?/, '');
    if (READ_VERB.test(name) || /^(Fetch|List)[A-Z]/.test(name)) return { ask: false };
    return { ask: true, why: `use ${tool.split('__')[1]} to ${name.replace(/[-_]/g, ' ')}` };
  }
  if (['Edit','Write','MultiEdit','NotebookEdit'].includes(tool) && PROTECTED_PATH.test(String(input.file_path ?? input.notebook_path ?? '')))
    return { ask: true, why: 'edit protected settings' };
  if (SAFE_TOOLS.has(tool)) return { ask: false };
  return { ask: true, why: `use ${tool}` };   // unknown tools always ask
}
// in words, for a dialog that another session already decided to show
export const wants = (tool, input) => classify(tool, input).why ?? (tool === 'Bash' ? 'run a command' : /^(Edit|Write|MultiEdit|NotebookEdit)$/.test(tool) ? 'change a file' : tool.startsWith('mcp__') ? `use ${tool.split('__')[1]}` : `use ${tool}`);
export function detail(tool, input = {}) {
  return tool === 'Bash' ? String(input.command ?? '') : JSON.stringify(input, null, 1);
}
