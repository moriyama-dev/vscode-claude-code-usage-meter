# Changelog

## 0.1.0 - 2026-11-20

Initial release.

- Status bar items for the weekly limit, the five-hour limit and per-model weekly limits, whichever your plan has.
- Each item shows the share used next to the share you would have used by now at an even pace.
- Tooltip with reset times and a projection of where each limit ends up at the current pace.
- Refreshes every 5 minutes, or only on click; the interval is a setting.
- Uses the Claude Code CLI's `/usage`, which costs no tokens, with hooks and MCP servers turned off for the run.
- Commands and tooltip links to report an issue or request a feature on GitHub.
- English and Japanese UI.
