import * as assert from 'node:assert/strict';
import * as vscode from 'vscode';

const EXTENSION_ID = 'moriyama-dev.vscode-claude-code-usage-meter';

const setting = <T>(key: string) => vscode.workspace.getConfiguration('claudeCodeUsageMeter').get<T>(key);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Opens the display format list, moves down `steps` entries from the current form, and accepts. */
async function pickFromDisplayList(steps: number): Promise<void> {
  const closed = vscode.commands.executeCommand('claudeCodeUsageMeter.chooseDisplayFormat');
  await sleep(500);
  for (let step = 0; step < steps; step++) {
    await vscode.commands.executeCommand('workbench.action.quickOpenSelectNext');
  }
  await vscode.commands.executeCommand('workbench.action.acceptSelectedQuickOpenItem');
  await closed;
}

async function resetSettings(): Promise<void> {
  const config = vscode.workspace.getConfiguration('claudeCodeUsageMeter');
  await config.update('displayFormat', undefined, vscode.ConfigurationTarget.Global);
  await config.update('warningBackground', undefined, vscode.ConfigurationTarget.Global);
}

describe('Usage Meter for Claude Code', () => {
  it('activates and registers its commands', async () => {
    const extension = vscode.extensions.getExtension(EXTENSION_ID);
    assert.ok(extension, 'extension is installed');
    await extension.activate();
    assert.equal(extension.isActive, true);

    const commands = await vscode.commands.getCommands(true);
    for (const command of ['refresh', 'chooseDisplayFormat', 'reportIssue', 'requestFeature', 'openRepository']) {
      assert.ok(commands.includes(`claudeCodeUsageMeter.${command}`), `${command} is registered`);
    }
  });

  it('refreshes automatically every 5 minutes by default', () => {
    const config = vscode.workspace.getConfiguration('claudeCodeUsageMeter');
    assert.equal(config.get('refreshOnClickOnly'), false);
    assert.equal(config.get('refreshIntervalMinutes'), 5);
  });

  it('draws a bar with a pace mark by default and offers the other formats', () => {
    const config = vscode.workspace.getConfiguration('claudeCodeUsageMeter');
    assert.equal(config.get('displayFormat'), 'bar');

    const packageJson = vscode.extensions.getExtension(EXTENSION_ID)?.packageJSON as {
      contributes: { configuration: { properties: Record<string, { enum?: string[] }> } };
    };
    assert.deepEqual(packageJson.contributes.configuration.properties['claudeCodeUsageMeter.displayFormat'].enum, [
      'bar',
      'labels',
      'verdict',
      'numbers',
    ]);
  });

  it('colors a limit that is on course to run out by default', () => {
    assert.equal(setting('warningBackground'), true);
  });

  describe('Choose Display Format', () => {
    afterEach(resetSettings);

    it('saves the form picked from the list', async () => {
      // The list opens on the current form, `bar`; `numbers` is three entries down.
      await pickFromDisplayList(3);
      assert.equal(setting('displayFormat'), 'numbers');
    });

    it('opens on the form in use', async () => {
      await vscode.workspace
        .getConfiguration('claudeCodeUsageMeter')
        .update('displayFormat', 'labels', vscode.ConfigurationTarget.Global);
      await pickFromDisplayList(1);
      assert.equal(setting('displayFormat'), 'verdict');
    });

    it('turns the warning background off and on again, keeping the list open for a form', async () => {
      const closed = vscode.commands.executeCommand('claudeCodeUsageMeter.chooseDisplayFormat');
      await sleep(500);
      // The entry for the background is below the four forms.
      for (let step = 0; step < 4; step++) {
        await vscode.commands.executeCommand('workbench.action.quickOpenSelectNext');
      }
      await vscode.commands.executeCommand('workbench.action.acceptSelectedQuickOpenItem');
      await sleep(500);
      assert.equal(setting('warningBackground'), false);

      await vscode.commands.executeCommand('workbench.action.acceptSelectedQuickOpenItem');
      await sleep(500);
      assert.equal(setting('warningBackground'), true);

      await vscode.commands.executeCommand('workbench.action.acceptSelectedQuickOpenItem');
      await sleep(500);
      assert.equal(setting('warningBackground'), false);

      // Still open: one entry up is `numbers`.
      await vscode.commands.executeCommand('workbench.action.quickOpenSelectPrevious');
      await vscode.commands.executeCommand('workbench.action.acceptSelectedQuickOpenItem');
      await closed;
      assert.equal(setting('displayFormat'), 'numbers');
      assert.equal(setting('warningBackground'), false);
    });

    it('leaves the settings alone when the list is dismissed', async () => {
      const closed = vscode.commands.executeCommand('claudeCodeUsageMeter.chooseDisplayFormat');
      await sleep(500);
      await vscode.commands.executeCommand('workbench.action.quickOpenSelectNext');
      await vscode.commands.executeCommand('workbench.action.closeQuickOpen');
      await closed;
      assert.equal(setting('displayFormat'), 'bar');
      assert.equal(setting('warningBackground'), true);
    });
  });

  describe('Choices in the tooltip', () => {
    afterEach(resetSettings);

    it('registers the commands its links run', async () => {
      const commands = await vscode.commands.getCommands(true);
      for (const command of ['setDisplayFormat', 'setWarningBackground']) {
        assert.ok(commands.includes(`claudeCodeUsageMeter.${command}`), command);
      }
    });

    it('switches to each form with one command', async () => {
      for (const format of ['numbers', 'labels', 'verdict', 'bar']) {
        await vscode.commands.executeCommand('claudeCodeUsageMeter.setDisplayFormat', format);
        assert.equal(setting('displayFormat'), format);
      }
    });

    it('ignores a form it does not know', async () => {
      await vscode.commands.executeCommand('claudeCodeUsageMeter.setDisplayFormat', 'numbers');
      for (const unknown of ['pie', '', 3, undefined]) {
        await vscode.commands.executeCommand('claudeCodeUsageMeter.setDisplayFormat', unknown);
        assert.equal(setting('displayFormat'), 'numbers');
      }
    });

    it('turns the warning background off and on', async () => {
      await vscode.commands.executeCommand('claudeCodeUsageMeter.setWarningBackground', false);
      assert.equal(setting('warningBackground'), false);
      await vscode.commands.executeCommand('claudeCodeUsageMeter.setWarningBackground', true);
      assert.equal(setting('warningBackground'), true);
    });

    it('ignores anything but true or false for the warning background', async () => {
      for (const unknown of ['false', 0, undefined]) {
        await vscode.commands.executeCommand('claudeCodeUsageMeter.setWarningBackground', unknown);
        assert.equal(setting('warningBackground'), true);
      }
    });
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

  it('runs the refresh the way a click on the meter does', async () => {
    await vscode.commands.executeCommand('claudeCodeUsageMeter.refresh', 'statusBar');
  });
});
