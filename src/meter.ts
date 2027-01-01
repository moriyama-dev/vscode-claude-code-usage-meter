import { unwatchFile, watchFile, type Stats } from 'node:fs';
import * as vscode from 'vscode';
import { claudeConfigPath, findClaudeBinary, readClaudeConfig, runUsageCommand } from './claude-cli';
import { paceBar, splitCells } from './core/bars';
import { computePace, type Pace } from './core/pace';
import { OPEN_REPOSITORY_COMMAND, REPORT_ISSUE_COMMAND, REQUEST_FEATURE_COMMAND } from './feedback';
import { parseUsageCache, parseUsageText, type UsageSnapshot, type UsageWindow } from './core/usage-data';

export const REFRESH_COMMAND = 'claudeCodeUsageMeter.refresh';
/** Argument the status bar items pass to the refresh command, to tell a click from the other ways to run it. */
export const REFRESH_FROM_STATUS_BAR = 'statusBar';
export const CHOOSE_DISPLAY_FORMAT_COMMAND = 'claudeCodeUsageMeter.chooseDisplayFormat';
/** Takes one of the forms as its argument; the links in the tooltip run it. */
export const SET_DISPLAY_FORMAT_COMMAND = 'claudeCodeUsageMeter.setDisplayFormat';
/** Takes `true` or `false` as its argument; the links in the tooltip run it. */
export const SET_WARNING_BACKGROUND_COMMAND = 'claudeCodeUsageMeter.setWarningBackground';
export const CONFIG_SECTION = 'claudeCodeUsageMeter';

const MIN_INTERVAL_MINUTES = 3;
const REPAINT_MS = 60_000;
const WATCH_INTERVAL_MS = 5_000;
/** Numbers older than this get a marker in the status bar. */
const STALE_MS = 60 * 60 * 1000;
const BASE_PRIORITY = 100;
const TOOLTIP_BAR_CELLS = 20;

/** How a limit is written in the status bar; the `displayFormat` setting. */
export type DisplayFormat = 'bar' | 'labels' | 'verdict' | 'numbers';
export const DISPLAY_FORMATS: readonly DisplayFormat[] = ['bar', 'labels', 'verdict', 'numbers'];

// Tooltip colors. Theme variables keep them readable in light and dark themes.
const COLOR_UNDER = 'var(--vscode-charts-green)';
const COLOR_OVER = 'var(--vscode-charts-yellow)';
const COLOR_USED_UP = 'var(--vscode-charts-red)';
const COLOR_PACE = '#888888';
const COLOR_TRACK = '#88888844';

type Problem = 'noClaudeCode' | 'noData' | 'cliFailed';

const TOOLTIP_COMMANDS = [
  REFRESH_COMMAND,
  SET_DISPLAY_FORMAT_COMMAND,
  SET_WARNING_BACKGROUND_COMMAND,
  REPORT_ISSUE_COMMAND,
  REQUEST_FEATURE_COMMAND,
  OPEN_REPOSITORY_COMMAND,
];

export class UsageMeter implements vscode.Disposable {
  private snapshot: UsageSnapshot | undefined;
  private problem: Problem | undefined;
  private refreshing: Promise<void> | undefined;
  private refreshTimer: NodeJS.Timeout | undefined;
  private previewedFormat: DisplayFormat | undefined;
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

  /**
   * Refreshes after a click on the meter and opens the tooltip again with the
   * new numbers. A click closes the tooltip, and VS Code keeps it closed for
   * as long as the pointer stays on that item; a new item under the pointer
   * counts as newly hovered, so the items are created afresh.
   */
  async refreshFromClick(): Promise<void> {
    await this.refresh();
    for (const item of this.items.values()) {
      item.dispose();
    }
    this.items.clear();
    this.render();
  }

  /**
   * Draws the status bar in `format` without changing the setting, so a form
   * can be seen in place before it is chosen. Pass nothing to go back to the
   * setting.
   */
  preview(format?: DisplayFormat): void {
    if (format !== this.previewedFormat) {
      this.previewedFormat = format;
      this.render();
    }
  }

  /** How the first limit reads in `format`; made-up numbers when there is nothing to show yet. */
  example(format: DisplayFormat): string {
    const window = this.snapshot?.windows[0];
    return window
      ? statusText(format, window, computePace(window, Date.now()))
      : writeLimit(format, vscode.l10n.t('Week'), 23, 71, '$(check)');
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
    const format = this.previewedFormat ?? currentDisplayFormat();
    const highlight = warningBackgroundEnabled();
    const tooltip = this.tooltip(windows, this.snapshot.fetchedAt, now);
    windows.forEach((window, index) => {
      const item = this.itemFor(window.id, index);
      const pace = computePace(window, now);
      const prefix = index === 0 && stale ? '$(history) ' : '';
      item.text = prefix + statusText(format, window, pace);
      item.backgroundColor = highlight ? statusBackground(window, pace) : undefined;
      item.accessibilityInformation = { label: spokenLabel(window, pace) };
      item.tooltip = tooltip;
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
      `**${vscode.l10n.t('Usage Meter for Claude Code')}**\n\n${message}\n\n${tooltipLinks(false)}`,
    );
    tooltip.isTrusted = { enabledCommands: TOOLTIP_COMMANDS };
    this.placeholder.tooltip = tooltip;
    this.placeholder.show();
  }

  /** One tooltip for every item: each limit as a usage bar above an even-pace bar. */
  private tooltip(windows: UsageWindow[], fetchedAt: number, now: number): vscode.MarkdownString {
    const lines = [`**${vscode.l10n.t('Usage Meter for Claude Code')}**`, ''];
    for (const window of windows) {
      const pace = computePace(window, now);
      const color = verdictColor(window, pace);
      // Two trailing spaces keep the lines of one limit together as a single block.
      lines.push(
        `**${escapeMarkdown(windowName(window))}** · ${vscode.l10n.t('resets {0}', formatTime(window.resetsAt))}  `,
        `${tooltipBar(window.percent, color ?? COLOR_PACE)} ${vscode.l10n.t('{0}% used', Math.round(window.percent))}  `,
      );
      if (pace.state !== 'expired') {
        lines.push(
          `${tooltipBar(pace.elapsed * 100, COLOR_PACE)} ` +
            `${vscode.l10n.t('{0}% at an even pace', Math.round(pace.elapsed * 100))}  `,
        );
      }
      const summary = `${verdictIcon(window, pace)} ${paceSummary(window, pace)}`.trim();
      lines.push(color ? `<span style="color:${color};">${summary}</span>` : summary, '');
    }
    lines.push(vscode.l10n.t('Updated {0}', formatAge(now - fetchedAt)));
    lines.push('', tooltipLinks(true));
    const markdown = new vscode.MarkdownString(lines.join('\n'), true);
    markdown.supportHtml = true;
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
    item.command = { command: REFRESH_COMMAND, title: item.name, arguments: [REFRESH_FROM_STATUS_BAR] };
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

/** The `displayFormat` setting; anything it does not know counts as the default. */
export function currentDisplayFormat(): DisplayFormat {
  const value = vscode.workspace.getConfiguration(CONFIG_SECTION).get<string>('displayFormat', 'bar');
  return DISPLAY_FORMATS.find((format) => format === value) ?? 'bar';
}

/** The `warningBackground` setting. */
export function warningBackgroundEnabled(): boolean {
  return vscode.workspace.getConfiguration(CONFIG_SECTION).get<boolean>('warningBackground', true);
}

/**
 * The links at the bottom of every tooltip: refresh, then the display choices
 * when there is a meter to apply them to, then the ways to send feedback.
 */
function tooltipLinks(withDisplayChoices: boolean): string {
  const blocks = [`[${vscode.l10n.t('Refresh now')}](command:${REFRESH_COMMAND})`];
  if (withDisplayChoices) {
    blocks.push(displayChoices());
  }
  blocks.push(
    [
      `[${vscode.l10n.t('Report an Issue')}](command:${REPORT_ISSUE_COMMAND})`,
      `[${vscode.l10n.t('Request a Feature')}](command:${REQUEST_FEATURE_COMMAND})`,
      `[GitHub](command:${OPEN_REPOSITORY_COMMAND})`,
    ].join(' · '),
  );
  return blocks.join('\n\n');
}

/** Two lines that switch the form and the warning background with one click each. */
function displayChoices(): string {
  const current = currentDisplayFormat();
  const highlighted = warningBackgroundEnabled();
  const forms = DISPLAY_FORMATS.map((format) =>
    choice(shortFormatName(format), format === current, SET_DISPLAY_FORMAT_COMMAND, format),
  );
  const background = [true, false].map((on) =>
    choice(on ? vscode.l10n.t('On') : vscode.l10n.t('Off'), on === highlighted, SET_WARNING_BACKGROUND_COMMAND, on),
  );
  // Two trailing spaces keep both lines in one block.
  return (
    `${vscode.l10n.t('Display')}: ${forms.join(' · ')}  \n` +
    `${vscode.l10n.t('Warning background')}: ${background.join(' · ')}`
  );
}

/** One of the choices on a line: the one in use in bold, the others as links that switch to them. */
function choice(label: string, inUse: boolean, command: string, argument: string | boolean): string {
  return inUse ? `**${label}**` : `[${label}](command:${command}?${encodeURIComponent(JSON.stringify([argument]))})`;
}

function shortFormatName(format: DisplayFormat): string {
  switch (format) {
    case 'bar':
      return vscode.l10n.t('Bar');
    case 'labels':
      return vscode.l10n.t('Labels');
    case 'verdict':
      return vscode.l10n.t('Verdict');
    case 'numbers':
      return vscode.l10n.t('Numbers');
  }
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

/** The status bar text for one limit, without the stale marker. */
function statusText(format: DisplayFormat, window: UsageWindow, pace: Pace): string {
  // Where usage would be now at an even pace through the window; unknown once the window has reset.
  const evenPace = pace.state === 'expired' ? undefined : Math.round(pace.elapsed * 100);
  return writeLimit(format, windowName(window), window.percent, evenPace, verdictIcon(window, pace));
}

/** Writes one limit in `format`. `icon` is the verdict, used by the form that shows one. */
function writeLimit(
  format: DisplayFormat,
  name: string,
  percent: number,
  evenPace: number | undefined,
  icon: string,
): string {
  const used = Math.round(percent);
  switch (format) {
    case 'bar':
      return `${name} ${paceBar(percent, evenPace)} ${used}%`;
    case 'labels':
      return evenPace === undefined
        ? vscode.l10n.t('{0} {1}% used', name, used)
        : vscode.l10n.t('{0} {1}% used · pace {2}%', name, used, evenPace);
    case 'verdict':
      return `${icon} ${name} ${used}%`.trim();
    case 'numbers':
      return evenPace === undefined ? `${name} ${used}%` : `${name} ${used}% (${evenPace}%)`;
  }
}

/** Highlights a limit that is used up or on course to run out, in the theme's own warning colors. */
function statusBackground(window: UsageWindow, pace: Pace): vscode.ThemeColor | undefined {
  if (pace.state === 'expired') {
    return undefined;
  }
  if (window.percent >= 100) {
    return new vscode.ThemeColor('statusBarItem.errorBackground');
  }
  return pace.state === 'over' ? new vscode.ThemeColor('statusBarItem.warningBackground') : undefined;
}

/** What a screen reader says instead of the bar glyphs. */
function spokenLabel(window: UsageWindow, pace: Pace): string {
  const parts = [windowName(window), vscode.l10n.t('{0}% used', Math.round(window.percent))];
  if (pace.state !== 'expired') {
    parts.push(vscode.l10n.t('{0}% at an even pace', Math.round(pace.elapsed * 100)));
  }
  return parts.join(', ');
}

function verdictIcon(window: UsageWindow, pace: Pace): string {
  switch (pace.state) {
    case 'under':
      return '$(check)';
    case 'over':
      return window.percent >= 100 ? '$(error)' : '$(warning)';
    case 'early':
    case 'expired':
      return '';
  }
}

function verdictColor(window: UsageWindow, pace: Pace): string | undefined {
  switch (pace.state) {
    case 'under':
      return COLOR_UNDER;
    case 'over':
      return window.percent >= 100 ? COLOR_USED_UP : COLOR_OVER;
    case 'early':
    case 'expired':
      return undefined;
  }
}

/** A bar for the tooltip, drawn with colored block characters because tooltips cannot size an element. */
function tooltipBar(percent: number, color: string): string {
  const { filled, rest } = splitCells(percent, TOOLTIP_BAR_CELLS);
  const part = (count: number, partColor: string) =>
    count === 0 ? '' : `<span style="color:${partColor};">${'█'.repeat(count)}</span>`;
  return part(filled, color) + part(rest, COLOR_TRACK);
}

/** Model names come from Claude Code's config file; keep them from being read as Markdown or HTML. */
function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_{}[\]()#+\-.!|<>&~$]/g, '\\$&');
}

function paceSummary(window: UsageWindow, pace: Pace): string {
  if (pace.state === 'over' && window.percent >= 100) {
    return vscode.l10n.t('Used up until it resets.');
  }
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
