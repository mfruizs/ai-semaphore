# Connect OpenCode to AI Semaphore

[Español](opencode_ES.md) · [Main README](../../README.md)

Before you start, [install the OpenDeck plugin](../../README.md#1-install-or-update-the-opendeck-plugin)
and see how to [copy the token](../../README.md#2-copy-the-authentication-token)
and [configure the port](../../README.md#3-optional-change-the-port).
Run copy commands from the root of this repository.

## Installation

Copy `opencode-plugin/ai-semaphore.ts` to:

- `~/.config/opencode/plugins/ai-semaphore.ts` so it applies to all your sessions, or
- `.opencode/plugins/ai-semaphore.ts` inside a specific project.

Inside the file, replace `<YOUR_TOKEN>` with the same token, or — more conveniently if you regenerate it often — leave that line as is and export `AI_SEMAPHORE_TOKEN` in the environment from which you launch OpenCode; the plugin uses it automatically if it is present.

OpenCode automatically loads `.ts`/`.js` files from those folders at startup, so there is no need to register it in `opencode.json`.

## Check the connection

Start OpenCode and check the semaphore's status while using it:

```bash
curl "http://127.0.0.1:${AI_SEMAPHORE_PORT:-47663}/status"
```

The `opencode` field shows `2` when permission is requested, `1` before tool
execution and `0` when the session is idle. If it does not update, check that
the plugin is installed in one of the folders above and that its token and port
match OpenDeck. See the [general troubleshooting steps](../../README.md#manual-update-and-troubleshooting)
if the local server is not responding.
