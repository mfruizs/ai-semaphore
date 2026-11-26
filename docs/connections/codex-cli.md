# Connect Codex CLI to AI Semaphore

[Español](codex-cli_ES.md) · [Main README](../../README.md)

Before you start, [install the OpenDeck plugin](../../README.md#1-install-or-update-the-opendeck-plugin)
and see how to [copy the token](../../README.md#2-copy-the-authentication-token)
and [configure the port](../../README.md#3-optional-change-the-port).
Run copy commands from the root of this repository.

## Installation

The supplied integration needs Python 3.9+, Bash and curl (Linux/macOS, or an environment
with both tools installed). See the [official Codex hooks documentation](https://learn.chatgpt.com/docs/hooks)
for version-specific availability. Recent Codex versions enable hooks by default;
if needed, enable them in the existing `[features]` section of `~/.codex/config.toml`:

```toml
[features]
hooks = true
```

Install the three files:

```bash
mkdir -p ~/.codex
cp codex-cli-hooks/ai-semaphore-hook.sh ~/.codex/ai-semaphore-hook.sh
cp codex-cli-hooks/ai-semaphore-event.py ~/.codex/ai-semaphore-event.py
chmod +x ~/.codex/ai-semaphore-hook.sh
cp codex-cli-hooks/hooks.json ~/.codex/hooks.json
```

If you already have hooks, merge the event entries into the existing `hooks`
object instead of overwriting the file. For project-only use, put `hooks.json`
in `<your_repo>/.codex/` instead; the project must be trusted. The supplied
commands still use the script in `$HOME/.codex/`, independently of the session's
working directory. If you use a custom `CODEX_HOME`, adjust the installation
paths and hook commands accordingly.

Configure the token **manually once**: replace `<YOUR_TOKEN>` in the installed
`ai-semaphore-hook.sh` token assignment with the token from OpenDeck's panel.
`hooks.json` contains no token. Edit `PORT` if you changed the panel's port.
This script also supports `AI_SEMAPHORE_TOKEN` and `AI_SEMAPHORE_PORT`; exported
values take priority over the script's manual values.

Start Codex and open `/hooks` to review and trust the new or changed definitions.
Codex skips untrusted hooks. Changing the token in the script or environment
keeps the hook commands unchanged; editing `hooks.json` requires review again.

## Events and states

| Event | State |
| --- | --- |
| `SessionStart` (startup/resume/clear) | Green |
| `UserPromptSubmit` | Yellow |
| `PreToolUse` (`request_user_input` / `request_user_input_async`) | Red while a question is pending |
| `PermissionRequest` | Red |
| `PostToolUse` | Yellow after a permission or blocking question; stays red with a pending question |
| `Stop` | Green unless a question is still pending |
| `Interrupt`, `SessionEnd` | Green; clears pending questions |

Choosing an option is a user-input tool call, so `PermissionRequest` alone
does not cover it. The `PreToolUse` matcher covers both question tools, including
their `functions.` prefix. The event helper remembers pending tool-call ids per
session under `${XDG_CACHE_HOME:-$HOME/.cache}/ai-semaphore/codex-pending/`.
An async tool's immediate `{accepted: true}` result only acknowledges that the
question was shown: it must not restore yellow. Other tool completions and
`Stop` preserve red until the next `UserPromptSubmit`, interruption, session end,
or session start. A blocking question clears on its own `PostToolUse`.
Only ids and tool names are stored; question and answer text are not stored.

When upgrading, copy `ai-semaphore-event.py` and merge the updated event entries
into your installed hooks. Remove the previous semaphore handlers for those
events: otherwise an old yellow/green handler can overwrite the pending red
state. Keep unrelated hooks. Review the updated definitions with `/hooks`.
No OpenDeck plugin update or token change is needed for this fix.

Compaction does not reset the semaphore. `PermissionRequest` only marks red
when Codex requests approval; with `approval_policy = "never"`, do not expect
that flow. Automatic approvals may produce a brief red flash. Each source
stores one state, so concurrent sessions of the same tool overwrite each other.

## Connection test and troubleshooting

Test the connection without Codex, from the same environment:

```bash
~/.codex/ai-semaphore-hook.sh yellow
curl "http://127.0.0.1:${AI_SEMAPHORE_PORT:-47663}/status"
~/.codex/ai-semaphore-hook.sh red
~/.codex/ai-semaphore-hook.sh green
```

The `codex` value should change to `1`, `2`, then `0`. The script deliberately
exits with code `0` and empty stdout, even on failure, so a semaphore failure
does not block Codex. Check `${XDG_CACHE_HOME:-$HOME/.cache}/ai-semaphore/codex-hook.log`
for missing tokens, invalid configuration, curl failures, or unexpected HTTP
responses. `401` means a missing/wrong token; `400` means invalid JSON/state;
`204` means the server applied the state. Requests time out after two seconds.
The log never includes the token or server response body.
