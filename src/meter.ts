import { unwatchFile, watchFile, type Stats } from 'node:fs';
import * as vscode from 'vscode';
import { claudeConfigPath, findClaudeBinary, readClaudeConfig, runUsageCommand } from './claude-cli';
import { computePace, type Pace } from './core/pace';
import { OPEN_REPOSITORY_COMMAND, REPORT_ISSUE_COMMAND, REQUEST_FEATURE_COMMAND } from './feedback';
import { parseUsageCache, parseUsageText, type UsageSnapshot, type UsageWindow } from './core/usage-data';

export const REFRESH_COMMAND = 'claudeCodeUsageMeter.refresh';
const CONFIG_SECTION = 'claudeCodeUsageMeter';

const MIN_INTERVAL_MINUTES = 3;
const REPAINT_MS = 60_000;
const WATCH_INTERVAL_MS = 5_000;
/** Numbers older than this get a marker in the status bar. */
const STALE_MS = 60 * 60 * 1000;
const BASE_PRIORITY = 100;

type Problem = 'noClaudeCode' | 'noData' | 'cliFailed';

const TOOLTIP_COMMANDS = [REFRESH_COMMAND, REPORT_ISSUE_COMMAND, REQUEST_FEATURE_COMMAND, OPEN_REPOSITORY_COMMAND];

export class UsageMeter implements vscode.Disposable {
  private snapshot: UsageSnapshot | undefined;
  private problem: Problem | undefined;
  private refreshing: Promise<void> | undefined;
  private refreshTimer: NodeJS.Timeout | undefined;
  private readonly repaintTimer: NodeJS.Timeout;
  private readonly items = new Map<string, vscode.StatusBarItem>();
  private readonly placeholder: vscode.StatusBarItem;
  private readonly watchedPath = claudeConfigPath();
  private readonly onConfigFileChange = (current: Stats, previous: Stats) => {
    if (current.mtimeMs !== previous.mtimeMs) {
      void this.reloadCache();
    }
  };

  constructor(private readonly log: vscode.LogOutputChannel) {
    this.placeholder = this.createItem('placeholder', BASE_PRIORITY);
    this.repaintTimer = setInterval(() => this.render(), REPAINT_MS);
    // Picks up numbers Claude Code fetches on its own, for example when /usage is opened in the panel.
    watchFile(this.watchedPath, { interval: WATCH_INTERVAL_MS, persistent: false }, this.onConfigFileChange);
  }

  async start(): Promise<void> {
    await this.reloadCache();
    this.schedule();
    if (!this.refreshOnClickOnly()) {
      await this.refresh();
    }
  }

  /** Re-reads the settings and restarts the automatic refresh. */
  schedule(): void {
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = undefined;
    }
    if (this.refreshOnClickOnly()) {
      this.log.info('Automatic refresh is off; refreshing on click only.');
    } else {
      const minutes = this.intervalMinutes();
      this.refreshTimer = setInterval(() => void this.refresh(), minutes * 60_000);
      this.log.info(`Refreshing every ${minutes} minutes.`);
    }
    this.render();
  }

  refresh(): Promise<void> {
    this.refreshing ??= this.doRefresh().finally(() => {
      this.refreshing = undefined;
    });
    return this.refreshing;
  }

  private async doRefresh(): Promise<void> {
    const binary = findClaudeBinary();
    if (!binary) {
      this.log.warn('The Claude Code extension was not found; showing cached numbers only.');
      await this.reloadCache();
      if (!this.snapshot) {
        this.problem = 'noClaudeCode';
      }
      this.render();
      return;
    }

    const result = await runUsageCommand(binary);
    if (result.error) {
      this.log.warn(`/usage failed: ${result.error}`);
    }
    await this.reloadCache();

    const fromText = result.text ? parseUsageText(result.text, Date.now()) : undefined;
    if (fromText && (!this.snapshot || this.snapshot.fetchedAt < fromText.fetchedAt - 10 * 60_000)) {
      // The cached JSON was unreadable or was not updated; use what /usage printed instead.
      this.log.info('Using the numbers printed by /usage.');
      this.snapshot = fromText;
    }
    this.problem = this.snapshot ? undefined : result.error ? 'cliFailed' : 'noData';
    this.render();
  }

  private async reloadCache(): Promise<void> {
    try {
      const snapshot = parseUsageCache(await readClaudeConfig());
      if (snapshot && (!this.snapshot || snapshot.fetchedAt >= this.snapshot.fetchedAt)) {
        if (snapshot.fetchedAt !== this.snapshot?.fetchedAt) {
          this.log.info(
            `Read usage fetched at ${new Date(snapshot.fetchedAt).toISOString()}: ` +
              snapshot.windows.map((w) => `${w.id} ${w.percent}%`).join(', '),
          );
        }
        this.snapshot = snapshot;
        this.problem = undefined;
      } else if (!snapshot && !this.snapshot) {
        this.problem = 'noData';
      }
    } catch (error) {
      if (!this.snapshot) {
        this.problem = 'noData';
      }
      this.log.debug(`Could not read ${this.watchedPath}: ${String(error)}`);
    }
    this.render();
  }

  private render(): void {
    const now = Date.now();
    const windows = this.snapshot?.windows ?? [];

    for (const [id, item] of this.items) {
      if (!windows.some((w) => w.id === id)) {
        item.dispose();
        this.items.delete(id);
      }
    }

    if (windows.length === 0 || !this.snapshot) {
      this.renderPlaceholder();
      return;
    }
    this.placeholder.hide();

    const stale = now - this.snapshot.fetchedAt > STALE_MS;
    windows.forEach((window, index) => {
      const item = this.itemFor(window.id, index);
      const pace = computePace(window, now);
      const prefix = index === 0 && stale ? '$(history) ' : '';
      // The number in parentheses is where usage would be now at an even pace through the window.
      const evenPace = pace.state === 'expired' ? '' : ` (${Math.round(pace.elapsed * 100)}%)`;
      item.text = `${prefix}${windowName(window)} ${Math.round(window.percent)}%${evenPace}`;
      item.tooltip = this.tooltip(window, pace, this.snapshot!.fetchedAt, now);
      item.show();
    });
  }

  private renderPlaceholder(): void {
    this.placeholder.text = '$(pulse) Claude —';
    const message =
      this.problem === 'noClaudeCode'
        ? vscode.l10n.t('The Claude Code extension is not installed.')
        : this.problem === 'cliFailed'
          ? vscode.l10n.t('Claude Code could not report its usage. See the output channel for details.')
          : vscode.l10n.t('No usage numbers yet. Usage limits are shown for Claude subscriptions only.');
    const tooltip = new vscode.MarkdownString(
      `**${vscode.l10n.t('Usage Meter for Claude Code')}**\n\n${message}\n\n${tooltipLinks()}`,
    );
    tooltip.isTrusted = { enabledCommands: TOOLTIP_COMMANDS };
    this.placeholder.tooltip = tooltip;
    this.placeholder.show();
  }

  private tooltip(window: UsageWindow, pace: Pace, fetchedAt: number, now: number): vscode.MarkdownString {
    const lines = [`**${vscode.l10n.t('Usage Meter for Claude Code')}**`, ''];
    for (const other of this.snapshot?.windows ?? [window]) {
      const otherPace = other.id === window.id ? pace : computePace(other, now);
      const name = windowName(other);
      lines.push(
        `**${name}**: ${vscode.l10n.t('{0}% used', Math.round(other.percent))} · ` +
          vscode.l10n.t('resets {0}', formatTime(other.resetsAt)),
      );
      if (otherPace.state !== 'expired') {
        lines.push(`- ${vscode.l10n.t('At an even pace: {0}% by now', Math.round(otherPace.elapsed * 100))}`);
      }
      lines.push(`- ${paceSummary(otherPace)}`, '');
    }
    lines.push(vscode.l10n.t('Updated {0}', formatAge(now - fetchedAt)));
    lines.push('', tooltipLinks());
    const markdown = new vscode.MarkdownString(lines.join('\n'));
    markdown.isTrusted = { enabledCommands: TOOLTIP_COMMANDS };
    return markdown;
  }

  private itemFor(id: string, index: number): vscode.StatusBarItem {
    let item = this.items.get(id);
    if (!item) {
      // Right-aligned items with higher priority sit further left; fractional
      // steps keep the windows next to each other.
      item = this.createItem(id, BASE_PRIORITY - index * 0.1);
      this.items.set(id, item);
    }
    return item;
  }

  private createItem(id: string, priority: number): vscode.StatusBarItem {
    const item = vscode.window.createStatusBarItem(
      `claudeCodeUsageMeter.${id}`,
      vscode.StatusBarAlignment.Right,
      priority,
    );
    item.name = vscode.l10n.t('Usage Meter for Claude Code');
    item.command = REFRESH_COMMAND;
    return item;
  }

  private refreshOnClickOnly(): boolean {
    return vscode.workspace.getConfiguration(CONFIG_SECTION).get<boolean>('refreshOnClickOnly', false);
  }

  private intervalMinutes(): number {
    const value = vscode.workspace.getConfiguration(CONFIG_SECTION).get<number>('refreshIntervalMinutes', 5);
    return Number.isFinite(value) ? Math.max(MIN_INTERVAL_MINUTES, value) : 5;
  }

  dispose(): void {
    unwatchFile(this.watchedPath, this.onConfigFileChange);
    clearInterval(this.repaintTimer);
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
    }
    this.placeholder.dispose();
    for (const item of this.items.values()) {
      item.dispose();
    }
    this.items.clear();
  }
}

/** The links at the bottom of every tooltip: refresh first, then the ways to send feedback. */
function tooltipLinks(): string {
  const feedback = [
    `[${vscode.l10n.t('Report an Issue')}](command:${REPORT_ISSUE_COMMAND})`,
    `[${vscode.l10n.t('Request a Feature')}](command:${REQUEST_FEATURE_COMMAND})`,
    `[GitHub](command:${OPEN_REPOSITORY_COMMAND})`,
  ].join(' · ');
  return `[${vscode.l10n.t('Refresh now')}](command:${REFRESH_COMMAND})\n\n${feedback}`;
}

function windowName(window: UsageWindow): string {
  switch (window.kind) {
    case 'session':
      return vscode.l10n.t('5h');
    case 'weekly':
      return vscode.l10n.t('Week');
    case 'model':
      return window.model;
  }
}

function paceSummary(pace: Pace): string {
  switch (pace.state) {
    case 'early':
      return vscode.l10n.t('Too early in this window to project.');
    case 'expired':
      return vscode.l10n.t('This window has reset; waiting for new numbers.');
    case 'under':
      return vscode.l10n.t('On track: about {0}% used when it resets.', Math.round(pace.projected));
    case 'over':
      return vscode.l10n.t('Ahead of pace: runs out around {0}.', formatTime(pace.runsOutAt ?? Date.now()));
  }
}

function formatTime(epochMs: number): string {
  return new Intl.DateTimeFormat(vscode.env.language, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(epochMs));
}

function formatAge(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) {
    return vscode.l10n.t('just now');
  }
  if (minutes < 60) {
    return vscode.l10n.t('{0} min ago', minutes);
  }
  return vscode.l10n.t('{0} h ago', Math.floor(minutes / 60));
}
