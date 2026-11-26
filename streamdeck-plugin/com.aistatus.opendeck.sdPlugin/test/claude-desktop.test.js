"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { DesktopState, desktopLogPath, watchClaudeDesktop } = require("../claude-desktop");

const record = message => `2026-11-26 12:00:00 [info] ${message}\n`;
const request = (id, session = "local_a") => record(`Emitted tool permission request ${id} for browser:javascript_tool in session ${session}`);
const response = (id, decision = "once") => record(`Received permission response for ${id}: ${decision} (tool: browser:javascript_tool)`);
const complete = (session = "local_a") => record(`[Stop hook] Query completed for session ${session}`);

async function eventually(predicate) {
  const end = Date.now() + 3000;
  while (Date.now() < end) {
    if (await predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.fail("Desktop state did not update");
}

test("Desktop browser permissions stay red until every request is resolved", () => {
  const states = [];
  const state = new DesktopState(value => states.push(value));
  const feed = text => text.trimEnd().split("\n").forEach(line => state.line(line));
  feed(record("Sending message to session local_a"));
  assert.equal(states.at(-1), 1);
  feed(request("req_1"));
  feed(request("req_2"));
  feed(request("req_3", "local_b"));
  feed(response("req_1", "deny"));
  assert.equal(states.at(-1), 2);
  feed(complete("local_b"));
  assert.equal(states.at(-1), 2);
  feed(response("req_2"));
  assert.equal(states.at(-1), 1);
  feed(complete());
  assert.equal(states.at(-1), 0);
  const count = states.length;
  feed(response("req_3")); // A late duplicate must not re-activate a session.
  assert.equal(states.length, count);
});

test("interrupts, aborted dialogs, app restart and manual reset release pending requests", () => {
  const states = [];
  const state = new DesktopState(value => states.push(value));
  const feed = text => state.line(text.trimEnd());
  feed(request("req_1"));
  feed(record("Permission request req_1 for browser:javascript_tool aborted"));
  assert.equal(states.at(-1), 1);
  feed(request("req_2"));
  feed(record("LocalSessions.interrupt: sessionId=local_a"));
  assert.equal(states.at(-1), 0);
  feed(request("req_3"));
  feed(record("Starting app {"));
  assert.equal(states.at(-1), 0);
  feed(request("req_4"));
  state.reset();
  const count = states.length;
  feed(response("req_4"));
  assert.equal(states.length, count);
  feed(record("Sending message to session local_b"));
  assert.equal(states.at(-1), 1);
});

test("unrelated log contents cannot look like lifecycle records", () => {
  const states = [];
  const state = new DesktopState(value => states.push(value));
  state.line('  "input": "Emitted tool permission request req_1 for browser:javascript_tool in session local_a"');
  state.line(request("req_1").trimEnd().replace("[info]", "[debug]"));
  state.line(record("Some other event").trimEnd());
  assert.deepEqual(states, []);
});

test("log locations and opt-out", () => {
  assert.equal(desktopLogPath({}, "linux", "/home/test"), "/home/test/.config/Claude/logs/main.log");
  assert.equal(desktopLogPath({ XDG_CONFIG_HOME: "/custom" }, "linux", "/home/test"), "/custom/Claude/logs/main.log");
  assert.equal(desktopLogPath({}, "darwin", "/Users/test"), "/Users/test/Library/Logs/Claude/main.log");
  assert.equal(desktopLogPath({ APPDATA: "/appdata" }, "win32", "/home/test"), "/appdata/Claude/logs/main.log");
  assert.equal(desktopLogPath({ AI_SEMAPHORE_CLAUDE_DESKTOP_LOG: "/custom.log" }), "/custom.log");
  assert.equal(desktopLogPath({ AI_SEMAPHORE_CLAUDE_DESKTOP_LOG: "0" }), null);
});

test("tailing handles partial writes, rotation, truncation and manual reset", async t => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "semaphore-desktop-"));
  const log = path.join(temp, "main.log");
  await fs.writeFile(log, request("old_unanswered") + "unfinished old record");
  const states = [];
  const watcher = watchClaudeDesktop(value => states.push(value), {
    env: { AI_SEMAPHORE_CLAUDE_DESKTOP_LOG: log }, interval: 10,
  });
  t.after(async () => { watcher.stop(); await fs.rm(temp, { recursive: true, force: true }); });
  await watcher.ready;
  assert.deepEqual(states, []); // Do not replay stale history on plugin startup.
  await fs.appendFile(log, " continued\n" + request("req_1").slice(0, 55));
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.deepEqual(states, []);
  await fs.appendFile(log, request("req_1").slice(55));
  await eventually(() => states.at(-1) === 2);
  await fs.rename(log, path.join(temp, "main1.log"));
  await fs.writeFile(log, response("req_1", "deny"));
  await eventually(() => states.at(-1) === 1);
  await fs.appendFile(log, request("req_2"));
  await eventually(() => states.at(-1) === 2);
  // In-place truncation with an application restart clears old dialogs.
  await fs.writeFile(log, record("Starting app {"));
  await eventually(() => states.at(-1) === 0);
  await fs.appendFile(log, request("req_3"));
  await eventually(() => states.at(-1) === 2);
  watcher.reset();
  const count = states.length;
  await fs.appendFile(log, response("req_3") + complete());
  await eventually(() => states.length > count);
  assert.equal(states.at(-1), 0);
});

test("a log created after OpenDeck starts is watched from its first record", async t => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "semaphore-desktop-new-"));
  const log = path.join(temp, "main.log");
  const states = [];
  const watcher = watchClaudeDesktop(value => states.push(value), {
    env: { AI_SEMAPHORE_CLAUDE_DESKTOP_LOG: log }, interval: 10,
  });
  t.after(async () => { watcher.stop(); await fs.rm(temp, { recursive: true, force: true }); });
  await watcher.ready;
  await fs.writeFile(log, request("req_new"));
  await eventually(() => states.at(-1) === 2);
  // Large tool payloads must not hide subsequent lifecycle records.
  await fs.appendFile(log, "x".repeat(300000));
  await new Promise(resolve => setTimeout(resolve, 80));
  await fs.appendFile(log, "\n" + response("req_new") + complete());
  await eventually(() => states.at(-1) === 0);
});
