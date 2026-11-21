import * as os from 'node:os';
import * as vscode from 'vscode';
import { CLAUDE_CODE_EXTENSION_ID } from './claude-cli';
import {
  REPOSITORY_URL,
  buildIssueUrl,
  type FeedbackEnvironment,
  type FeedbackHeadings,
  type FeedbackKind,
} from './core/feedback';

export const REPORT_ISSUE_COMMAND = 'claudeCodeUsageMeter.reportIssue';
export const REQUEST_FEATURE_COMMAND = 'claudeCodeUsageMeter.requestFeature';
export const OPEN_REPOSITORY_COMMAND = 'claudeCodeUsageMeter.openRepository';

function environment(extensionVersion: string): FeedbackEnvironment {
  const claudeCode = vscode.extensions.getExtension(CLAUDE_CODE_EXTENSION_ID);
  return {
    extensionVersion,
    claudeCodeVersion: (claudeCode?.packageJSON as { version?: string } | undefined)?.version,
    editor: `${vscode.env.appName} ${vscode.version}`,
    os: `${os.type()} ${os.release()} (${process.arch})`,
    remote: vscode.env.remoteName,
    language: vscode.env.language,
  };
}

function headings(kind: FeedbackKind): FeedbackHeadings {
  return kind === 'feature'
    ? { first: vscode.l10n.t('What I would like'), second: vscode.l10n.t('What it would make easier') }
    : { first: vscode.l10n.t('What happened'), second: vscode.l10n.t('What I expected') };
}

/** Opens a new GitHub issue with the versions and platform already filled in. */
export function openIssue(kind: FeedbackKind, extensionVersion: string): Thenable<boolean> {
  const url = buildIssueUrl(kind, headings(kind), environment(extensionVersion), new Date());
  // `true` keeps the already encoded query as it is.
  return vscode.env.openExternal(vscode.Uri.parse(url, true));
}

export function openRepository(): Thenable<boolean> {
  return vscode.env.openExternal(vscode.Uri.parse(REPOSITORY_URL));
}
