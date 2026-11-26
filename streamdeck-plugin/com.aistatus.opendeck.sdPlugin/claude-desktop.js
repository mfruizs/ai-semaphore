"use strict";

// Desktop's built-in browser can ask for permission outside Claude Code hooks.
// Observe lifecycle records only; never execute or retain logged tool inputs.
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

class DesktopState {
  constructor(onState) {
    this.onState = onState;
    this.reset();
  }

  reset() {
    this.pending = new Map(); // request ID -> session ID
    this.active = new Set();
  }

  emit() {
    this.onState(this.pending.size ? 2 : this.active.size ? 1 : 0);
  }

  finish(session) {
    this.active.delete(session);
    for (const [request, owner] of this.pending) {
      if (owner === session) this.pending.delete(request);
    }
    this.emit();
  }

  line(line) {
    const record = /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d \[info\] (.*)$/.exec(line);
    if (!record) return;
    const message = record[1];
    let match;
    if ((match = /^Emitted tool permission request ([\w-]+) for \S+ in session ([\w-]+)$/.exec(message))) {
      this.pending.set(match[1], match[2]);
      this.active.add(match[2]);
      this.emit();
    } else if ((match = /^Received permission response for ([\w-]+): \S+ \(tool: .+\)$/.exec(message)) ||
               (match = /^Permission request ([\w-]+) for \S+ aborted$/.exec(message))) {
      if (this.pending.delete(match[1])) this.emit();
    } else if ((match = /^\[Stop hook\] Query completed for session ([\w-]+)$/.exec(message)) ||
               (match = /^LocalSessions\.interrupt: sessionId=([\w-]+)$/.exec(message))) {
      this.finish(match[1]);
    } else if ((match = /^Sending message to session ([\w-]+)$/.exec(message))) {
      this.active.add(match[1]);
      this.emit();
    } else if (message === "Starting app {") {
      this.reset();
      // A restart also dismisses any unanswered dialogs from the previous app.
      this.emit();
    }
  }
}

function desktopLogPath(env, platform = process.platform, home = os.homedir()) {
  if (env.AI_SEMAPHORE_CLAUDE_DESKTOP_LOG === "0") return null;
  if (env.AI_SEMAPHORE_CLAUDE_DESKTOP_LOG) return env.AI_SEMAPHORE_CLAUDE_DESKTOP_LOG;
  if (platform === "darwin") return path.join(home, "Library/Logs/Claude/main.log");
  const config = platform === "win32" ? env.APPDATA : env.XDG_CONFIG_HOME;
  return path.join(config || path.join(home, ".config"), "Claude/logs/main.log");
}

function watchClaudeDesktop(onState, { env = process.env, interval = 500 } = {}) {
  const filename = desktopLogPath(env);
  const state = new DesktopState(onState);
  let stopped = false;
  let timer;
  let initial = true;
  let identity;
  let offset = 0;
  let partial = "";
  let discardLine = false;

  async function poll() {
    let file;
    try {
      file = await fs.open(filename, "r");
      const stat = await file.stat();
      if (!stat.isFile()) return;
      const nextIdentity = `${stat.dev}:${stat.ino}`;
      if (initial) {
        // Do not resurrect answered/stale requests from past Desktop runs.
        offset = stat.size;
        identity = nextIdentity;
        initial = false;
        if (offset) {
          const last = Buffer.alloc(1);
          await file.read(last, 0, 1, offset - 1);
          discardLine = last[0] !== 10;
        }
      } else if (identity !== nextIdentity || stat.size < offset) {
        // Read a replacement log from the beginning, retaining live requests
        // across rotation until their response, stop or app restart is logged.
        identity = nextIdentity;
        offset = 0;
        partial = "";
        discardLine = false;
      }
      const length = Math.min(stat.size - offset, 256 * 1024);
      if (length <= 0 || stopped) return;
      const buffer = Buffer.alloc(length);
      const { bytesRead } = await file.read(buffer, 0, length, offset);
      offset += bytesRead;
      const lines = (partial + buffer.toString("utf8", 0, bytesRead)).split("\n");
      partial = lines.pop();
      for (const line of lines) {
        if (discardLine) discardLine = false;
        else if (!stopped) state.line(line.replace(/\r$/, ""));
      }
      // Bound memory even for unexpectedly large, multi-line tool payloads.
      if (partial.length > 64 * 1024) {
        partial = "";
        discardLine = true;
      }
    } catch {
      // Missing logs, sandbox restrictions and Desktop upgrades must not
      // interrupt the HTTP hooks or the OpenDeck connection.
      if (initial) initial = false;
    } finally {
      if (file) await file.close().catch(() => {});
      if (!stopped) {
        timer = setTimeout(poll, interval);
        timer.unref();
      }
    }
  }

  const ready = filename ? poll() : Promise.resolve();
  return {
    ready,
    reset() { state.reset(); },
    stop() { stopped = true; clearTimeout(timer); },
  };
}

module.exports = { DesktopState, desktopLogPath, watchClaudeDesktop };
