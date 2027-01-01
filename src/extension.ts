import * as vscode from 'vscode';
import {
  OPEN_REPOSITORY_COMMAND,
  REPORT_ISSUE_COMMAND,
  REQUEST_FEATURE_COMMAND,
  openIssue,
  openRepository,
} from './feedback';
import { chooseDisplayFormat, setDisplayFormat, setWarningBackground } from './display-picker';
import {
  CHOOSE_DISPLAY_FORMAT_COMMAND,
  REFRESH_COMMAND,
  REFRESH_FROM_STATUS_BAR,
  SET_DISPLAY_FORMAT_COMMAND,
  SET_WARNING_BACKGROUND_COMMAND,
  UsageMeter,
} from './meter';

export function activate(context: vscode.ExtensionContext): void {
  const log = vscode.window.createOutputChannel(vscode.l10n.t('Usage Meter for Claude Code'), { log: true });
  const meter = new UsageMeter(log);
  const version = (context.extension.packageJSON as { version: string }).version;

  context.subscriptions.push(
    log,
    meter,
    vscode.commands.registerCommand(REFRESH_COMMAND, (source?: unknown) =>
      source === REFRESH_FROM_STATUS_BAR ? meter.refreshFromClick() : meter.refresh(),
    ),
    vscode.commands.registerCommand(CHOOSE_DISPLAY_FORMAT_COMMAND, () => chooseDisplayFormat(meter)),
    vscode.commands.registerCommand(SET_DISPLAY_FORMAT_COMMAND, (format?: unknown) => setDisplayFormat(format)),
    vscode.commands.registerCommand(SET_WARNING_BACKGROUND_COMMAND, (on?: unknown) => setWarningBackground(on)),
    vscode.commands.registerCommand(REPORT_ISSUE_COMMAND, () => openIssue('issue', version)),
    vscode.commands.registerCommand(REQUEST_FEATURE_COMMAND, () => openIssue('feature', version)),
    vscode.commands.registerCommand(OPEN_REPOSITORY_COMMAND, () => openRepository()),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('claudeCodeUsageMeter')) {
        meter.schedule();
      }
    }),
  );

  void meter.start();
}

export function deactivate(): void {}
