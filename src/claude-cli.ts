import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import * as vscode from 'vscode';

export const CLAUDE_CODE_EXTENSION_ID = 'anthropic.claude-code';

const CLI_TIMEOUT_MS = 60_000;

/** The CLI that ships inside the Claude Code extension. */
export function findClaudeBinary(): string | undefined {
  const extension = vscode.extensions.getExtension(CLAUDE_CODE_EXTENSION_ID);
  if (!extension) {
    return undefined;
  }
  const name = process.platform === 'win32' ? 'claude.exe' : 'claude';
  const binary = path.join(extension.extensionPath, 'resources', 'native-binary', name);
  return existsSync(binary) ? binary : undefined;
}

/** Claude Code's own config file, which holds its cached usage numbers. */
export function claudeConfigPath(): string {
  const configDir = process.env.CLAUDE_CONFIG_DIR;
  return configDir ? path.join(configDir, '.claude.json') : path.join(os.homedir(), '.claude.json');
}

export async function readClaudeConfig(): Promise<unknown> {
  return JSON.parse(await readFile(claudeConfigPath(), 'utf8')) as unknown;
}

export interface UsageCommandResult {
  /** The text `/usage` printed, when the command succeeded. */
  text?: string;
  error?: string;
}

/**
 * Runs `/usage` through the CLI. It is a local command: no model call and no
 * tokens. When Claude Code's cached numbers are a few minutes old, the CLI
 * fetches fresh ones and writes them back to its config file, which is what
 * this extension reads.
 *
 * Hooks and MCP servers are turned off for the run, so the user's
 * SessionStart/SessionEnd hooks do not fire every few minutes, and no session
 * file is written.
 */
export function runUsageCommand(binary: string): Promise<UsageCommandResult> {
  const args = [
    '-p',
    '/usage',
    '--output-format',
    'json',
    '--no-session-persistence',
    '--strict-mcp-config',
    '--settings',
    JSON.stringify({ disableAllHooks: true }),
  ];
  return new Promise((resolve) => {
    execFile(
      binary,
      args,
      { cwd: os.homedir(), timeout: CLI_TIMEOUT_MS, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      (error, stdout) => {
        if (error) {
          resolve({ error: error.message });
          return;
        }
        try {
          const output = JSON.parse(stdout) as { is_error?: unknown; result?: unknown };
          if (output.is_error === true || typeof output.result !== 'string') {
            resolve({ error: typeof output.result === 'string' ? output.result : 'Unexpected output from /usage' });
            return;
          }
          resolve({ text: output.result });
        } catch {
          resolve({ error: 'Could not parse the output of /usage' });
        }
      },
    );
  });
}
