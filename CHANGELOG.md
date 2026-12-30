# Changelog

## 0.2.0 - Unreleased

- The status bar draws each limit as a bar with a mark for an even pace, `Week ■■□□□□□│□□□ 23%`, so there are no longer two numbers to tell apart.
- New setting `claudeCodeUsageMeter.displayFormat` to choose the form: `bar` (the default), `labels`, `verdict`, or `numbers` for the earlier `Week 23% (71%)`.
- The tooltip shows usage and the even pace as two bars for each limit.
- Clicking the meter refreshes and opens the tooltip again with the new numbers.
- A limit on course to run out before it resets takes the status bar's warning color, and a used-up limit the error color.
- The tooltip says a limit is used up instead of giving the time it ran out.
- Screen readers get the numbers in words instead of the bar characters.

## 0.1.0 - 2026-11-20

Initial release.

- Status bar items for the weekly limit, the five-hour limit and per-model weekly limits, whichever your plan has.
- Each item shows the share used next to the share you would have used by now at an even pace.
- Tooltip with reset times and a projection of where each limit ends up at the current pace.
- Refreshes every 5 minutes, or only on click; the interval is a setting.
- Uses the Claude Code CLI's `/usage`, which costs no tokens, with hooks and MCP servers turned off for the run.
- Commands and tooltip links to report an issue or request a feature on GitHub.
- English and Japanese UI.
