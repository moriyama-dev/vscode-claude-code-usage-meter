import * as vscode from 'vscode';
import { REPORT_ISSUE_COMMAND } from './feedback';
import {
  CONFIG_SECTION,
  DISPLAY_FORMATS,
  currentDisplayFormat,
  warningBackgroundEnabled,
  type DisplayFormat,
  type UsageMeter,
} from './meter';

interface Choice extends vscode.QuickPickItem {
  /** Set on the entries that pick a form. */
  format?: DisplayFormat;
  /** Set on the entry that turns the warning background on or off. */
  warningBackground?: boolean;
}

function formatLabel(format: DisplayFormat): string {
  switch (format) {
    case 'bar':
      return vscode.l10n.t('Bar with a pace mark');
    case 'labels':
      return vscode.l10n.t('Labeled numbers');
    case 'verdict':
      return vscode.l10n.t('Verdict icon');
    case 'numbers':
      return vscode.l10n.t('Numbers only');
  }
}

/**
 * Saves a setting where its current value comes from, so that a value set for
 * the workspace does not go on hiding the new one.
 */
async function saveSetting(key: string, value: string | boolean): Promise<void> {
  const config = vscode.workspace.getConfiguration(CONFIG_SECTION);
  const target =
    config.inspect(key)?.workspaceValue === undefined
      ? vscode.ConfigurationTarget.Global
      : vscode.ConfigurationTarget.Workspace;
  try {
    await config.update(key, value, target);
  } catch (error) {
    const report = vscode.l10n.t('Report an Issue');
    const message = error instanceof Error ? error.message : String(error);
    void vscode.window
      .showErrorMessage(vscode.l10n.t('Could not save the setting: {0}', message), report)
      .then((picked) => (picked === report ? vscode.commands.executeCommand(REPORT_ISSUE_COMMAND) : undefined));
  }
}

/** Switches to `format`. Anything that is not one of the forms is ignored. */
export async function setDisplayFormat(format: unknown): Promise<void> {
  const known = DISPLAY_FORMATS.find((candidate) => candidate === format);
  if (known) {
    await saveSetting('displayFormat', known);
  }
}

/** Turns the warning background on or off. Anything that is not a boolean is ignored. */
export async function setWarningBackground(on: unknown): Promise<void> {
  if (typeof on === 'boolean') {
    await saveSetting('warningBackground', on);
  }
}

/**
 * Lets the user pick how limits are written in the status bar. Moving through
 * the list redraws the meter in that form, so each one can be seen in place;
 * leaving without a choice puts the meter back as it was. The entry for the
 * warning background switches it at once and keeps the list open, so a form
 * can be picked in the same visit.
 */
export function chooseDisplayFormat(meter: UsageMeter): Promise<void> {
  const formats: Choice[] = DISPLAY_FORMATS.map((format) => ({
    label: formatLabel(format),
    description: meter.example(format),
    format,
  }));
  const backgroundChoice = (): Choice => {
    const highlighted = warningBackgroundEnabled();
    return {
      label: highlighted
        ? vscode.l10n.t('Turn off the warning background')
        : vscode.l10n.t('Turn on the warning background'),
      description: vscode.l10n.t('the color an item takes when its limit is on course to run out'),
      warningBackground: !highlighted,
    };
  };

  const picker = vscode.window.createQuickPick<Choice>();
  picker.title = vscode.l10n.t('Usage Meter for Claude Code');
  picker.placeholder = vscode.l10n.t('Choose how each limit is written in the status bar');
  picker.matchOnDescription = true;
  /** Fills the list and puts the cursor on the entry `active` picks out. */
  const fill = (active: (choice: Choice) => boolean) => {
    const background = backgroundChoice();
    picker.items = [...formats, { label: '', kind: vscode.QuickPickItemKind.Separator }, background];
    picker.activeItems = [...formats, background].filter(active);
  };
  const current = currentDisplayFormat();
  fill((choice) => choice.format === current);

  return new Promise((resolve) => {
    picker.onDidChangeActive(([active]) => meter.preview(active?.format));
    picker.onDidAccept(async () => {
      const choice = picker.selectedItems[0] ?? picker.activeItems[0];
      if (choice?.warningBackground !== undefined) {
        await saveSetting('warningBackground', choice.warningBackground);
        fill((shown) => shown.warningBackground !== undefined);
        return;
      }
      if (choice?.format) {
        await saveSetting('displayFormat', choice.format);
      }
      picker.hide();
    });
    picker.onDidHide(() => {
      meter.preview();
      picker.dispose();
      resolve();
    });
    picker.show();
  });
}
