import * as assert from 'node:assert/strict';
import * as vscode from 'vscode';

const EXTENSION_ID = 'moriyama-dev.vscode-claude-code-usage-meter';

describe('Usage Meter for Claude Code', () => {
  it('activates and registers its command', async () => {
    const extension = vscode.extensions.getExtension(EXTENSION_ID);
    assert.ok(extension, 'extension is installed');
    await extension.activate();
    assert.equal(extension.isActive, true);

    const commands = await vscode.commands.getCommands(true);
    assert.ok(commands.includes('claudeCodeUsageMeter.refresh'));
  });

  it('refreshes automatically every 5 minutes by default', () => {
    const config = vscode.workspace.getConfiguration('claudeCodeUsageMeter');
    assert.equal(config.get('refreshOnClickOnly'), false);
    assert.equal(config.get('refreshIntervalMinutes'), 5);
  });

  it('does not allow an interval shorter than 3 minutes', () => {
    const packageJson = vscode.extensions.getExtension(EXTENSION_ID)?.packageJSON as {
      contributes: { configuration: { properties: Record<string, { minimum?: number }> } };
    };
    assert.equal(
      packageJson.contributes.configuration.properties['claudeCodeUsageMeter.refreshIntervalMinutes'].minimum,
      3,
    );
  });

  it('runs the refresh command without Claude Code installed', async () => {
    // The test instance runs with other extensions disabled, so this covers the "not installed" path.
    await vscode.commands.executeCommand('claudeCodeUsageMeter.refresh');
  });
});
