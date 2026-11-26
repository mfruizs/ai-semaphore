#!/usr/bin/env node
"use strict";

/**
 * AI Semaphore - plugin de OpenDeck / Stream Deck
 *
 * - Se conecta al WebSocket de OpenDeck (protocolo estándar del Stream Deck SDK).
 * - Levanta un pequeño servidor HTTP local (por defecto en el puerto 47663,
 *   configurable desde el Property Inspector) que recibe el estado de
 *   Claude Code, Copilot CLI, Codex CLI y OpenCode vía POST.
 * - Combina los estados con prioridad rojo > amarillo > verde y actualiza
 *   la tecla mediante "setState".
 * - Protege las peticiones que cambian estado con un token compartido.
 * - Token y puerto se generan/guardan como "global settings" del plugin
 *   (el mismo mecanismo que usa el Property Inspector para mostrarlos y
 *   editarlos).
 */

const WebSocket = require("ws");
const http = require("http");
const crypto = require("crypto");
const { watchClaudeDesktop } = require("./claude-desktop");

// --- Argumentos que pasa OpenDeck al lanzar el plugin ---
const args = process.argv.slice(2);
function getArg(flag) {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
}

const odPort = getArg("-port"); // puerto del WebSocket de OpenDeck (no confundir con el nuestro)
const pluginUUID = getArg("-pluginUUID");
const registerEvent = getArg("-registerEvent");

const DEFAULT_PORT = 47663;

// Si se fija por entorno, gana siempre sobre lo guardado en el Property
// Inspector (útil para pruebas o arranques scripteados).
function isValidPort(port) {
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

const configuredPort = Number(process.env.AI_SEMAPHORE_PORT);
const ENV_PORT = isValidPort(configuredPort) ? configuredPort : null;

let currentPort = ENV_PORT || DEFAULT_PORT;

// Índices de estado, deben coincidir con el orden del array "States" del manifest.json
const STATE = { GREEN: 0, YELLOW: 1, RED: 2, BLUE: 3 };
const STATE_NAMES = { red: STATE.RED, yellow: STATE.YELLOW, green: STATE.GREEN };
const LABELS = { [STATE.RED]: "ESPERA", [STATE.YELLOW]: "RUN", [STATE.GREEN]: "OK" };

// Las fuentes empiezan en OK; la tecla muestra azul hasta el primer evento.
const sources = {
  claude: STATE.GREEN,
  opencode: STATE.GREEN,
  copilot: STATE.GREEN,
  codex: STATE.GREEN,
};

const contexts = new Set(); // instancias de la tecla actualmente visibles
let hasActivity = false;
let claudeHookState = STATE.GREEN;
let claudeDesktopState = STATE.GREEN;
const RESET_HOLD_MS = 10000;
const presses = new Map();
const titleTimers = new Map();

// Token compartido para autenticar los POST /status/*. Puede fijarse por
// entorno (útil para pruebas); si no, se carga/genera vía global settings.
function isValidToken(value) {
  return typeof value === "string" && value.length > 0 && !/[^\x21-\x7e]/.test(value) &&
    value !== "<YOUR_TOKEN>";
}

const ENV_TOKEN = process.env.AI_SEMAPHORE_TOKEN || null;
let token = ENV_TOKEN;

function combinedState() {
  if (!hasActivity) return STATE.BLUE;
  const values = Object.values(sources);
  if (values.includes(STATE.RED)) return STATE.RED;
  if (values.includes(STATE.YELLOW)) return STATE.YELLOW;
  return STATE.GREEN;
}

let ws;

function connectToOpenDeck() {
  ws = new WebSocket(`ws://127.0.0.1:${odPort}`);

  ws.on("open", () => {
    ws.send(JSON.stringify({ event: registerEvent, uuid: pluginUUID }));
    // Pedimos el token/puerto guardados (si los hay) en cuanto nos registramos.
    ws.send(JSON.stringify({ event: "getGlobalSettings", context: pluginUUID }));
  });

  ws.on("message", (data) => {
    let msg;
    try {
      msg = JSON.parse(data.toString());
    } catch {
      return;
    }

    if (msg.event === "willAppear") {
      contexts.add(msg.context);
      setTitle(msg.context, "");
      pushState();
    } else if (msg.event === "willDisappear") {
      cancelPress(msg.context);
      clearTimeout(titleTimers.get(msg.context));
      titleTimers.delete(msg.context);
      contexts.delete(msg.context);
    } else if (msg.event === "keyDown") {
      startPress(msg.context);
    } else if (msg.event === "keyUp") {
      finishPress(msg.context);
    } else if (msg.event === "didReceiveGlobalSettings") {
      handleGlobalSettings((msg.payload && msg.payload.settings) || {});
    }
  });

  ws.on("close", () => {
    for (const context of presses.keys()) cancelPress(context);
    for (const timer of titleTimers.values()) clearTimeout(timer);
    titleTimers.clear();
    contexts.clear();
    setTimeout(connectToOpenDeck, 2000);
  });
  ws.on("error", () => {});
}

function handleGlobalSettings(settings) {
  let mustPersist = false;

  if (ENV_TOKEN) {
    token = ENV_TOKEN;
  } else if (isValidToken(settings.token)) {
    // Toma el valor guardado (incluye regeneraciones hechas desde el
    // Property Inspector, que también llegan por este mismo evento).
    token = settings.token;
  } else if (!isValidToken(token)) {
    // Primer arranque: no hay token guardado ni fijado por entorno.
    token = crypto.randomUUID();
    mustPersist = true;
  }

  if (ENV_PORT) {
    // La variable de entorno manda; ignoramos lo que diga el PI para el
    // puerto. El token también respeta ENV_TOKEN cuando está definido.
  } else if (isValidPort(settings.port) && settings.port !== currentPort) {
    restartServer(settings.port);
  } else if (!isValidPort(settings.port)) {
    // Todavía no se ha guardado ningún puerto: publicamos el actual para
    // que el Property Inspector tenga algo que mostrar y editar.
    mustPersist = true;
  }

  if (mustPersist) {
    ws.send(JSON.stringify({
      event: "setGlobalSettings",
      context: pluginUUID,
      payload: { token, port: currentPort },
    }));
  }
}

function pushState() {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  const state = combinedState();
  for (const context of contexts) {
    ws.send(JSON.stringify({ event: "setState", context, payload: { state } }));
  }
}

function setTitle(context, title, duration = 0) {
  clearTimeout(titleTimers.get(context));
  titleTimers.delete(context);
  if (!ws || ws.readyState !== WebSocket.OPEN || !contexts.has(context)) return;
  ws.send(JSON.stringify({ event: "setTitle", context, payload: { title } }));
  if (duration) {
    titleTimers.set(context, setTimeout(() => setTitle(context, ""), duration));
  }
}

// Una pulsación corta muestra 3s el detalle; una larga reinicia el indicador.
function showDetail(context) {
  const title =
    `C:${LABELS[sources.claude]}\n` +
    `O:${LABELS[sources.opencode]}\n` +
    `G:${LABELS[sources.copilot]}\n` +
    `X:${LABELS[sources.codex]}`;
  setTitle(context, title, 3000);
}

function cancelPress(context) {
  const press = presses.get(context);
  if (!press) return;
  clearTimeout(press.resetTimer);
  clearTimeout(press.countdownTimer);
  presses.delete(context);
}

function resetSemaphore() {
  claudeHookState = STATE.GREEN;
  claudeDesktopState = STATE.GREEN;
  desktopWatcher.reset();
  for (const source of Object.keys(sources)) sources[source] = STATE.GREEN;
  hasActivity = false;
  // Un segundo botón que siguiera pulsado no debe disparar otro reset.
  for (const press of presses.values()) {
    clearTimeout(press.resetTimer);
    clearTimeout(press.countdownTimer);
    press.completed = true;
  }
  pushState();
  for (const context of contexts) setTitle(context, "RESET\nOK", 3000);
}

function startPress(context) {
  if (!contexts.has(context) || presses.has(context)) return;
  const press = { deadline: Date.now() + RESET_HOLD_MS, completed: false };
  presses.set(context, press);
  showDetail(context);
  const countdown = () => {
    const remaining = Math.ceil((press.deadline - Date.now()) / 1000);
    if (remaining <= 0) return;
    setTitle(context, `RESET\n${remaining}s`);
    press.countdownTimer = setTimeout(countdown, 1000);
  };
  press.countdownTimer = setTimeout(countdown, 1000);
  press.resetTimer = setTimeout(resetSemaphore, RESET_HOLD_MS);
}

function finishPress(context) {
  const press = presses.get(context);
  if (!press) return;
  if (!press.completed && Date.now() >= press.deadline) resetSemaphore();
  cancelPress(context);
  if (!press.completed) showDetail(context);
}

function isAuthorized(req) {
  // Mientras el token todavía no se ha cargado/generado, denegamos por
  // defecto en vez de aceptar peticiones sin comprobar nada.
  if (!isValidToken(token)) return false;
  return req.headers["authorization"] === `Bearer ${token}`;
}

// --- Servidor HTTP local: aquí escriben los hooks de Claude Code, Copilot CLI, Codex CLI y el plugin de OpenCode ---
function requestHandler(req, res) {
  const match = req.url.match(/^\/status\/(claude|opencode|copilot|codex)$/);

  if (req.method === "POST" && match) {
    if (!isAuthorized(req)) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "token inválido o ausente" }));
      return;
    }
    const chunks = [];
    let bodyBytes = 0;
    const MAX_BODY_BYTES = 4096;
    req.on("data", (chunk) => {
      bodyBytes += chunk.length;
      if (bodyBytes > MAX_BODY_BYTES) {
        if (!res.writableEnded) sendError(res, 413, "payload_too_large");
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (res.writableEnded) return;
      let payload;
      try {
        payload = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        sendError(res, 400, "invalid_json");
        return;
      }
      if (!payload || typeof payload !== "object" || Array.isArray(payload) ||
          typeof payload.state !== "string" ||
          !Object.prototype.hasOwnProperty.call(STATE_NAMES, payload.state)) {
        sendError(res, 400, "invalid_state");
        return;
      }
      if (match[1] === "claude") {
        claudeHookState = STATE_NAMES[payload.state];
        sources.claude = Math.max(claudeHookState, claudeDesktopState);
      } else {
        sources[match[1]] = STATE_NAMES[payload.state];
      }
      hasActivity = true;
      pushState();
      res.writeHead(204);
      res.end();
    });
  } else if (req.method === "GET" && req.url === "/status") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ...sources, port: currentPort }));
  } else {
    res.writeHead(404);
    res.end();
  }
}

function sendError(res, status, error) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error }));
}

let server = http.createServer(requestHandler);

function restartServer(newPort) {
  if (
    !isValidPort(newPort) ||
    newPort === currentPort
  ) {
    return;
  }
  server.close();
  server = http.createServer(requestHandler);
  server.listen(newPort, "127.0.0.1");
  currentPort = newPort;
}

server.listen(currentPort, "127.0.0.1");

connectToOpenDeck();

const desktopWatcher = watchClaudeDesktop((state) => {
  claudeDesktopState = state;
  sources.claude = Math.max(claudeHookState, claudeDesktopState);
  hasActivity = true;
  pushState();
}, { env: process.env });
