# Connect Claude Code / Claude Desktop to AI Semaphore

[Español](claude_ES.md) · [Main README](../../README.md)

Before you start, [install the OpenDeck plugin](../../README.md#1-install-or-update-the-opendeck-plugin)
and see how to [copy the token](../../README.md#2-copy-the-authentication-token)
and [configure the port](../../README.md#3-optional-change-the-port).
Run copy commands from the root of this repository.

Claude Code and Claude Desktop share the semaphore's `claude` source.
Use the sections that apply to your setup: Claude Code hooks and/or
Desktop's built-in browser permissions.

## Claude Desktop browser permissions

The OpenDeck plugin also watches **new** permission events in Claude Desktop's
local `main.log`. This covers the built-in browser's site/JavaScript permission
cards, which can appear outside Claude Code's permission hooks. No additional
hook or token is needed for this detection. The indicator turns red within about
half a second, stays red while any observed Desktop request is pending, returns
to yellow after the response, and green when the turn completes. Hook events
cannot clear a pending Desktop request; the four AI tools retain their usual
combined priority.

The log is found automatically at `${XDG_CONFIG_HOME:-~/.config}/Claude/logs/main.log`
on Linux, `~/Library/Logs/Claude/main.log` on macOS, or
`%APPDATA%/Claude/logs/main.log` on Windows. OpenDeck needs read access to it
(including through its sandbox if using Flatpak). For a different location, set
`AI_SEMAPHORE_CLAUDE_DESKTOP_LOG` in OpenDeck's environment; set it to `0` to disable
this reader. Missing/inaccessible logs do not interfere with CLI hooks.

The reader starts at the end of an existing log to avoid reviving stale prompts.
After updating/restarting OpenDeck, detection therefore applies to **new** dialogs;
an already open dialog must be dismissed and requested again. Only lifecycle
records are used; tool inputs are neither executed nor saved. This fallback
depends on Desktop's internal log format and may need updating if Claude changes
it. It does not cover Claude's web app or unrelated Chrome-extension sessions.

## Claude Code hooks

Install these hooks as well to track the rest of Claude Code's activity.

This integration uses Bash and curl (Linux/macOS). Install the script:

```bash
mkdir -p ~/.claude
cp claude-code-hooks/ai-semaphore-hook.sh ~/.claude/ai-semaphore-hook.sh
chmod +x ~/.claude/ai-semaphore-hook.sh
```

Open the installed script and replace `<YOUR_TOKEN>` **only in the assignment
`TOKEN='<YOUR_TOKEN>'`** with the token copied from OpenDeck's panel. The token
is configured manually; `AI_SEMAPHORE_TOKEN` does not override it. Make sure
`PORT` matches the panel's port (default `47663`).

Merge the `hooks` object from `claude-code-hooks/settings.snippet.json` into
`~/.claude/settings.json` (or the project's `.claude/settings.json`). The snippet
already contains the root `hooks` object: do not nest it inside another `hooks`.
Keep existing settings and hooks; append our entries to the event array when
an event already exists. Commands use the script in `$HOME/.claude/` even for
project configuration. Restart the Claude session to load the hooks.
When upgrading an existing AI Semaphore integration, replace its previous entries
for this script instead of appending duplicates. In particular, remove the old
catch-all yellow `PreToolUse` entry before adding the two matchers below. Keep
hooks belonging to other tools or plugins.

### Events and states

| Event | State |
| --- | --- |
| `SessionStart` (startup/resume/clear/fork) | Green |
| `UserPromptSubmit`, `PreToolUse` (except `AskUserQuestion`) | Yellow |
| `PreToolUse` (`AskUserQuestion` only) | Red while waiting for an answer |
| `PermissionRequest` | Red immediately when requesting permission |
| `Notification` (`permission_prompt` only) | Red; also covers network permission notifications |
| `Elicitation` / `ElicitationResult` | Red for an MCP input request / yellow after the response |
| `PostToolUse`, `PostToolUseFailure` | Yellow when resuming after a tool |
| `Stop`, `StopFailure`, `SessionEnd` | Green |

`PermissionRequest` avoids waiting for the permission notification. Compaction
and idle notifications do not reset the semaphore.
The two `PreToolUse` matchers are mutually exclusive so a question cannot trigger
both red and yellow hooks. These hooks never approve tools or answer questions.

### Check the hooks

Use `/hooks` in Claude Code to inspect the loaded entries. If they are missing,
check `disableAllHooks`, managed `allowManagedHooksOnly`, and whether Claude was
started with `--bare` or `--safe-mode`, which skip user hooks. With a custom
`CLAUDE_CONFIG_DIR`, merge the settings there; the commands in this snippet still
expect the script at `$HOME/.claude/ai-semaphore-hook.sh`.

Claude does not run `Stop` for a user interrupt (Esc/Ctrl+C) and has no `Interrupt`
hook. The previous color can remain until the next prompt or session end; to
reset it manually, run `~/.claude/ai-semaphore-hook.sh green`. Multiple Claude
sessions share the same source, so their most recent notification wins.
Reference: [Claude Code hooks](https://code.claude.com/docs/en/hooks).

## Connection test and troubleshooting

Test the installed script from the environment where you run Claude Code:

```bash
~/.claude/ai-semaphore-hook.sh yellow
curl "http://127.0.0.1:${AI_SEMAPHORE_PORT:-47663}/status"
~/.claude/ai-semaphore-hook.sh red
~/.claude/ai-semaphore-hook.sh green
```

The `claude` field should change to `1`, `2`, then `0`. Requests
use the manual token, a direct connection to `127.0.0.1`, and a two-second
timeout. Scripts exit with code `0` and empty output even if the semaphore
fails. Check `${XDG_CACHE_HOME:-$HOME/.cache}/ai-semaphore/claude-hook.log`:
`401` means wrong token; `204` means the state was applied.
Logs contain no tokens. After regenerating the token, update the `TOKEN`
assignment in every installed script. Sessions of the same AI share one state.

If `/status` does not include `copilot` and `codex`, update the OpenDeck plugin
from this repository's folder and restart OpenDeck to load that version.

If an observed Claude Desktop request is still pending, the indicator stays red
even when you test the hook with yellow or green. Answer that dialog first.
