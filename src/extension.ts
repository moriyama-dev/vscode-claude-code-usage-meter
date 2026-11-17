import * as vscode from 'vscode';
import { REFRESH_COMMAND, UsageMeter } from './meter';

export function activate(context: vscode.ExtensionContext): void {
  const log = vscode.window.createOutputChannel(vscode.l10n.t('Usage Meter for Claude Code'), { log: true });
  const meter = new UsageMeter(log);

  context.subscriptions.push(
    log,
    meter,
    vscode.commands.registerCommand(REFRESH_COMMAND, () => meter.refresh()),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('claudeCodeUsageMeter')) {
        meter.schedule();
      }
    }),
  );

  void meter.start();
}

export function deactivate(): void {}
