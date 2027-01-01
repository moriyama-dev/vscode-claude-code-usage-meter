# Changelog

## 0.3.1 - 2026-12-31

- The meter's tooltip lists the four forms on a **Display** line and has a **Warning background** line with On and Off. One click switches, and the tooltip stays open, so there is no list to go through.
- **Choose Display Format**, the list with a live preview, is still in the Command Palette.

## 0.3.0 - 2026-12-31

- New command **Choose Display Format**, also a link in the meter's tooltip: it lists the four forms with your current numbers and redraws the status bar as you move through the list, so you can see each form in place before picking one.
- New setting `claudeCodeUsageMeter.warningBackground`. Turn it off to keep the items plain instead of taking the warning and error colors. It can be switched from the same list.
- With `numbers` and the warning background off, the status bar looks the way it did in 0.1.0.

## 0.2.0 - 2026-12-30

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
