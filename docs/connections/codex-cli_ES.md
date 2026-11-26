# Conectar Codex CLI a AI Semaphore

[English](codex-cli.md) · [README principal](../../README_ES.md)

Antes de empezar, [instala el plugin de OpenDeck](../../README_ES.md#1-instalar-o-actualizar-el-plugin-de-opendeck)
y consulta cómo [copiar el token](../../README_ES.md#2-copiar-el-token-de-autenticación)
y [configurar el puerto](../../README_ES.md#3-opcional-cambiar-el-puerto).
Ejecuta los comandos de copia desde la raíz de este repositorio.

## Instalación

Esta integración requiere Python 3.9+, Bash y curl (Linux/macOS o un entorno que tenga
ambos). Consulta la [documentación oficial de hooks de Codex](https://learn.chatgpt.com/docs/hooks)
para la disponibilidad según versión. Las versiones recientes activan los hooks
por defecto; si hace falta, actívalos en el bloque `[features]` existente de
`~/.codex/config.toml`:

```toml
[features]
hooks = true
```

Instala los tres archivos:

```bash
mkdir -p ~/.codex
cp codex-cli-hooks/ai-semaphore-hook.sh ~/.codex/ai-semaphore-hook.sh
cp codex-cli-hooks/ai-semaphore-event.py ~/.codex/ai-semaphore-event.py
chmod +x ~/.codex/ai-semaphore-hook.sh
cp codex-cli-hooks/hooks.json ~/.codex/hooks.json
```

Si ya tienes hooks, integra las entradas de los eventos en el objeto `hooks`
existente en lugar de sobrescribir el archivo. Para usarlos solo en un proyecto,
pon `hooks.json` en `<tu_repo>/.codex/`; el proyecto debe ser de confianza.
Los comandos incluidos siguen usando el script de `$HOME/.codex/`, sin depender
del directorio de trabajo de la sesión. Si usas un `CODEX_HOME` personalizado,
ajusta las rutas de instalación y los comandos de los hooks.

Configura el token **manualmente una sola vez**: sustituye `<YOUR_TOKEN>` en
la asignación `TOKEN` del `ai-semaphore-hook.sh` instalado por el token del
panel de OpenDeck. `hooks.json` no contiene ningún token. Ajusta `PORT` si has
cambiado el puerto del panel. Este script también admite `AI_SEMAPHORE_TOKEN`
y `AI_SEMAPHORE_PORT`; si están exportadas, tienen prioridad sobre los valores
manuales del script.

Arranca Codex y abre `/hooks` para revisar y confiar en las definiciones nuevas
o modificadas. Codex omite los hooks sin confianza. Cambiar el token en el script
o en el entorno mantiene los comandos; editar `hooks.json` requiere otra revisión.

## Eventos y estados

| Evento | Estado |
| --- | --- |
| `SessionStart` (startup/resume/clear) | Verde |
| `UserPromptSubmit` | Amarillo |
| `PreToolUse` (`request_user_input` / `request_user_input_async`) | Rojo mientras haya una pregunta pendiente |
| `PermissionRequest` | Rojo |
| `PostToolUse` | Amarillo tras un permiso o pregunta bloqueante; mantiene rojo con una pregunta pendiente |
| `Stop` | Verde salvo que haya una pregunta pendiente |
| `Interrupt`, `SessionEnd` | Verde; borra las preguntas pendientes |

Elegir una opción usa una herramienta de entrada del usuario, por lo que
`PermissionRequest` por sí solo no lo cubre. El matcher de `PreToolUse` contempla
ambas herramientas, también con el prefijo `functions.`. El nuevo script guarda
los identificadores de llamadas pendientes por sesión en
`${XDG_CACHE_HOME:-$HOME/.cache}/ai-semaphore/codex-pending/`.
El resultado inmediato `{accepted: true}` de la herramienta asíncrona solo
confirma que se mostró la pregunta: no debe recuperar el amarillo. Las demás
herramientas y `Stop` conservan el rojo hasta el siguiente `UserPromptSubmit`,
interrupción, cierre o inicio de sesión. Una pregunta bloqueante se limpia con
su propio `PostToolUse`. Solo se guardan identificadores y nombres de herramientas;
no se guarda el texto de preguntas ni respuestas.

Para actualizar, copia `ai-semaphore-event.py` e integra las nuevas entradas en
los hooks instalados. Retira los handlers anteriores del semáforo para esos
eventos: un handler antiguo amarillo/verde podría sobrescribir el rojo pendiente.
Conserva los hooks ajenos al semáforo y revisa las nuevas definiciones con `/hooks`.
Esta corrección no requiere actualizar el plugin de OpenDeck ni cambiar el token.

La compactación no reinicia el semáforo. `PermissionRequest` marca rojo cuando
Codex solicita aprobación; con `approval_policy = "never"` no esperes ese flujo.
Las aprobaciones automáticas pueden producir un breve parpadeo rojo. Cada fuente
guarda un solo estado, por lo que varias sesiones de la misma herramienta se
sobrescriben entre sí.

## Prueba de conexión y diagnóstico

Prueba la conexión sin Codex, desde el mismo entorno:

```bash
~/.codex/ai-semaphore-hook.sh yellow
curl "http://127.0.0.1:${AI_SEMAPHORE_PORT:-47663}/status"
~/.codex/ai-semaphore-hook.sh red
~/.codex/ai-semaphore-hook.sh green
```

El valor `codex` debe pasar a `1`, `2` y `0`. El script termina con código `0`
y stdout vacío incluso si falla, para que el semáforo no bloquee Codex.
Consulta `${XDG_CACHE_HOME:-$HOME/.cache}/ai-semaphore/codex-hook.log` para detectar
tokens sin configurar, configuración inválida, fallos de curl o respuestas HTTP
inesperadas. `401` indica token ausente/incorrecto; `400`, JSON/estado inválido;
`204`, estado aplicado. Las peticiones tienen un timeout de dos segundos.
El log nunca incluye el token ni el cuerpo de respuesta del servidor.
