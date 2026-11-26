# Conectar Claude Code / Claude Desktop a AI Semaphore

[English](claude.md) · [README principal](../../README_ES.md)

Antes de empezar, [instala el plugin de OpenDeck](../../README_ES.md#1-instalar-o-actualizar-el-plugin-de-opendeck)
y consulta cómo [copiar el token](../../README_ES.md#2-copiar-el-token-de-autenticación)
y [configurar el puerto](../../README_ES.md#3-opcional-cambiar-el-puerto).
Ejecuta los comandos de copia desde la raíz de este repositorio.

Claude Code y Claude Desktop comparten la fuente `claude` del semáforo.
Elige los apartados que correspondan a tu uso: hooks de Claude Code y/o
permisos del navegador integrado de Desktop.

## Permisos del navegador de Claude Desktop

El plugin de OpenDeck también observa los **nuevos** eventos de permiso del
registro local `main.log` de Claude Desktop. Así detecta las tarjetas de permiso
para sitios/JavaScript del navegador integrado, que pueden aparecer fuera de
los hooks de permisos de Claude Code. Esta detección no necesita otro hook ni
token. Pone el indicador rojo en aproximadamente medio segundo, mantiene el rojo
mientras quede alguna petición observada pendiente, vuelve a amarillo al
responder y a verde cuando termina el turno. Los hooks no pueden quitar el rojo
de una petición pendiente de Desktop; se conserva la prioridad conjunta habitual
de las cuatro herramientas.

El registro se localiza automáticamente en
`${XDG_CONFIG_HOME:-~/.config}/Claude/logs/main.log` en Linux,
`~/Library/Logs/Claude/main.log` en macOS o `%APPDATA%/Claude/logs/main.log` en
Windows. OpenDeck necesita acceso de lectura (también desde su aislamiento si
usas Flatpak). Para otra ubicación, configura `AI_SEMAPHORE_CLAUDE_DESKTOP_LOG`
en el entorno de OpenDeck; el valor `0` desactiva el lector. Si el archivo no
existe o no se puede leer, los hooks de CLI siguen funcionando.

El lector empieza al final de un registro existente para no recuperar avisos
antiguos. Tras actualizar/reiniciar OpenDeck, detecta los **nuevos** diálogos;
uno que ya estuviera abierto debe cerrarse y solicitarse otra vez. Solo se
interpretan los eventos de actividad: no se ejecutan ni guardan los datos de
las herramientas. Este mecanismo depende del formato interno del registro de
Desktop y podría necesitar ajustes si Claude lo cambia. No cubre la web de
Claude ni sesiones independientes de la extensión de Chrome.

## Hooks de Claude Code

Instala además estos hooks para seguir el resto de la actividad de Claude Code.

Esta integración usa Bash y curl (Linux/macOS). Instala el script:

```bash
mkdir -p ~/.claude
cp claude-code-hooks/ai-semaphore-hook.sh ~/.claude/ai-semaphore-hook.sh
chmod +x ~/.claude/ai-semaphore-hook.sh
```

Abre el script instalado y sustituye `<YOUR_TOKEN>` **solo en la línea
`TOKEN='<YOUR_TOKEN>'`** por el token copiado del panel de OpenDeck. Este token
se configura manualmente; `AI_SEMAPHORE_TOKEN` no lo sobrescribe. Comprueba que
`PORT` coincide con el puerto del panel (por defecto `47663`).

Integra el objeto `hooks` de `claude-code-hooks/settings.snippet.json` en
`~/.claude/settings.json` (o `.claude/settings.json` del proyecto). El snippet ya
contiene el objeto raíz `hooks`: no lo anides dentro de otro `hooks`. Conserva
los ajustes y hooks existentes; si un evento ya existe, añade nuestras entradas
a su array. Los comandos usan el script de `$HOME/.claude/` aunque la
configuración sea de un proyecto. Reinicia la sesión de Claude para cargarlo.
Al actualizar una integración de AI Semaphore existente, sustituye sus entradas
anteriores para este script en vez de añadir duplicados. En particular, elimina
la antigua entrada amarilla de `PreToolUse` sin filtro antes de añadir los dos
filtros indicados abajo. Conserva los hooks de otras herramientas o plugins.

### Eventos y estados

| Evento | Estado |
| --- | --- |
| `SessionStart` (startup/resume/clear/fork) | Verde |
| `UserPromptSubmit`, `PreToolUse` (excepto `AskUserQuestion`) | Amarillo |
| `PreToolUse` (solo `AskUserQuestion`) | Rojo mientras espera una respuesta |
| `PermissionRequest` | Rojo, al solicitar permiso |
| `Notification` (solo `permission_prompt`) | Rojo; cubre también avisos de permisos de red |
| `Elicitation` / `ElicitationResult` | Rojo al pedir datos desde MCP / amarillo tras responder |
| `PostToolUse`, `PostToolUseFailure` | Amarillo, al retomar tras la herramienta |
| `Stop`, `StopFailure`, `SessionEnd` | Verde |

`PermissionRequest` evita esperar a la notificación de permiso. La
compactación y las notificaciones de inactividad no reinician el semáforo.
Los dos filtros de `PreToolUse` son excluyentes: una pregunta no puede lanzar
hooks rojos y amarillos a la vez. Estos hooks nunca aprueban herramientas ni
responden preguntas.

### Comprobar los hooks

Usa `/hooks` en Claude Code para comprobar las entradas cargadas. Si no aparecen,
revisa `disableAllHooks`, la política administrada `allowManagedHooksOnly` y si
Claude se inició con `--bare` o `--safe-mode`, que omiten los hooks del usuario. Con
un `CLAUDE_CONFIG_DIR` personalizado, integra allí los ajustes; los comandos de
este snippet siguen esperando el script en `$HOME/.claude/ai-semaphore-hook.sh`.

Claude no ejecuta `Stop` al interrumpir con Esc/Ctrl+C y no ofrece un hook
`Interrupt`. El color anterior puede permanecer hasta el siguiente mensaje o
fin de sesión; puedes restablecerlo con `~/.claude/ai-semaphore-hook.sh green`.
Varias sesiones de Claude comparten la misma fuente: prevalece el último aviso.
Referencia: [hooks de Claude Code](https://code.claude.com/docs/en/hooks).

## Prueba de conexión y diagnóstico

Prueba el script instalado desde el entorno en el que ejecutas Claude Code:

```bash
~/.claude/ai-semaphore-hook.sh yellow
curl "http://127.0.0.1:${AI_SEMAPHORE_PORT:-47663}/status"
~/.claude/ai-semaphore-hook.sh red
~/.claude/ai-semaphore-hook.sh green
```

El campo `claude` debe pasar por `1`, `2` y `0`. Las peticiones
usan el token manual, conexión directa a `127.0.0.1` y timeout de dos segundos.
Los scripts terminan con código `0` y salida vacía incluso si falla el
semáforo. Consulta `${XDG_CACHE_HOME:-$HOME/.cache}/ai-semaphore/claude-hook.log`:
`401` indica token incorrecto; `204`, estado aplicado.
El log no incluye tokens. Al regenerar el token, actualiza la línea `TOKEN`
de cada script instalado. Varias sesiones de la misma IA comparten un estado.

Si `/status` no incluye `copilot` y `codex`, actualiza el plugin de OpenDeck con
la carpeta de este repositorio y reinicia OpenDeck para cargar esa versión.

Si hay una petición pendiente detectada en Claude Desktop, el indicador seguirá
rojo aunque pruebes el hook con amarillo o verde. Responde primero al diálogo.
