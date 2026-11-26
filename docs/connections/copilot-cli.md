# Connect Copilot CLI to AI Semaphore

[Español](copilot-cli_ES.md) · [Main README](../../README.md)

Before you start, [install the OpenDeck plugin](../../README.md#1-install-or-update-the-opendeck-plugin)
and see how to [copy the token](../../README.md#2-copy-the-authentication-token)
and [configure the port](../../README.md#3-optional-change-the-port).
Run copy commands from the root of this repository.

## Installation

This integration uses Bash and curl (Linux/macOS). Install the script and
global configuration:

```bash
mkdir -p ~/.copilot/hooks
cp copilot-cli-hooks/ai-semaphore-hook.sh ~/.copilot/ai-semaphore-hook.sh
chmod +x ~/.copilot/ai-semaphore-hook.sh
cp copilot-cli-hooks/ai-semaphore.json ~/.copilot/hooks/ai-semaphore.json
```

Open the installed script and replace `<YOUR_TOKEN>` **only in the assignment
`TOKEN='<YOUR_TOKEN>'`** with the same OpenDeck token. `AI_SEMAPHORE_TOKEN` does
not override it. For another port, edit `PORT` or export `AI_SEMAPHORE_PORT`
before launching Copilot.

For project-only hooks, copy the JSON to `.github/hooks/ai-semaphore.json`
instead of the global folder; commands still use `$HOME/.copilot/` for the
script. Copilot CLI loads the JSON files at startup. Keep existing hooks and
restart Copilot after installation. The included JSON defines `bash` commands;
native Windows needs a PowerShell implementation and `powershell` entries.

## Events and states

| Event | State |
| --- | --- |
| `sessionStart` | Green |
| `userPromptSubmitted`, `preToolUse` | Yellow |
| `permissionRequest` | Red |
| `postToolUse`, `postToolUseFailure` | Yellow when resuming after a tool |
| `agentStop`, `errorOccurred`, `sessionEnd` | Green |

Copilot's `permissionRequest` fires before permission evaluation, including
automatic approvals: a brief red flash can occur without asking the user.
These hooks return no permission decisions. This integration is for the local
CLI; the cloud agent cannot reach OpenDeck on your machine.
Reference: [Copilot hooks](https://docs.github.com/en/copilot/reference/hooks-reference).

## Connection test and troubleshooting

Test the installed script from the environment where you run Copilot CLI:

```bash
~/.copilot/ai-semaphore-hook.sh yellow
curl "http://127.0.0.1:${AI_SEMAPHORE_PORT:-47663}/status"
~/.copilot/ai-semaphore-hook.sh red
~/.copilot/ai-semaphore-hook.sh green
```

The `copilot` field should change to `1`, `2`, then `0`. Requests
use the manual token, a direct connection to `127.0.0.1`, and a two-second
timeout. Scripts exit with code `0` and empty output even if the semaphore
fails. Check `${XDG_CACHE_HOME:-$HOME/.cache}/ai-semaphore/copilot-hook.log`:
`401` means wrong token; `204` means the state was applied.
Logs contain no tokens. After regenerating the token, update the `TOKEN`
assignment in every installed script. Sessions of the same AI share one state.

If `/status` does not include `copilot` and `codex`, update the OpenDeck plugin
from this repository's folder and restart OpenDeck to load that version.
