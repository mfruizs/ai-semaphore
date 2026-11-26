# Conectar Copilot CLI a AI Semaphore

[English](copilot-cli.md) · [README principal](../../README_ES.md)

Antes de empezar, [instala el plugin de OpenDeck](../../README_ES.md#1-instalar-o-actualizar-el-plugin-de-opendeck)
y consulta cómo [copiar el token](../../README_ES.md#2-copiar-el-token-de-autenticación)
y [configurar el puerto](../../README_ES.md#3-opcional-cambiar-el-puerto).
Ejecuta los comandos de copia desde la raíz de este repositorio.

## Instalación

Esta integración usa Bash y curl (Linux/macOS). Instala el script y la
configuración global:

```bash
mkdir -p ~/.copilot/hooks
cp copilot-cli-hooks/ai-semaphore-hook.sh ~/.copilot/ai-semaphore-hook.sh
chmod +x ~/.copilot/ai-semaphore-hook.sh
cp copilot-cli-hooks/ai-semaphore.json ~/.copilot/hooks/ai-semaphore.json
```

Abre el script instalado y sustituye `<YOUR_TOKEN>` **solo en la línea
`TOKEN='<YOUR_TOKEN>'`** por el mismo token de OpenDeck. `AI_SEMAPHORE_TOKEN`
no lo sobrescribe. Si usas un puerto distinto, ajusta `PORT` o exporta
`AI_SEMAPHORE_PORT` antes de lanzar Copilot.

Para limitar los hooks a un proyecto, copia el JSON a
`.github/hooks/ai-semaphore.json` en lugar de la carpeta global; los comandos
siguen usando el script de `$HOME/.copilot/`. Copilot CLI carga los JSON al
arrancar. Conserva los hooks existentes y reinicia Copilot tras instalarlos.
El JSON incluido define comandos `bash`; Windows nativo requiere una
implementación PowerShell y entradas `powershell`.

## Eventos y estados

| Evento | Estado |
| --- | --- |
| `sessionStart` | Verde |
| `userPromptSubmitted`, `preToolUse` | Amarillo |
| `permissionRequest` | Rojo |
| `postToolUse`, `postToolUseFailure` | Amarillo, al retomar tras la herramienta |
| `agentStop`, `errorOccurred`, `sessionEnd` | Verde |

En Copilot, `permissionRequest` se ejecuta antes de evaluar los permisos,
incluso los automáticos: puede aparecer un breve rojo sin pedir confirmación.
Estos hooks no devuelven decisiones de permiso. Esta integración es para el
CLI local; el agente en la nube no puede acceder al OpenDeck de tu máquina.
Referencia: [hooks de Copilot](https://docs.github.com/en/copilot/reference/hooks-reference).

## Prueba de conexión y diagnóstico

Prueba el script instalado desde el entorno en el que ejecutas Copilot CLI:

```bash
~/.copilot/ai-semaphore-hook.sh yellow
curl "http://127.0.0.1:${AI_SEMAPHORE_PORT:-47663}/status"
~/.copilot/ai-semaphore-hook.sh red
~/.copilot/ai-semaphore-hook.sh green
```

El campo `copilot` debe pasar por `1`, `2` y `0`. Las peticiones
usan el token manual, conexión directa a `127.0.0.1` y timeout de dos segundos.
Los scripts terminan con código `0` y salida vacía incluso si falla el
semáforo. Consulta `${XDG_CACHE_HOME:-$HOME/.cache}/ai-semaphore/copilot-hook.log`:
`401` indica token incorrecto; `204`, estado aplicado.
El log no incluye tokens. Al regenerar el token, actualiza la línea `TOKEN`
de cada script instalado. Varias sesiones de la misma IA comparten un estado.

Si `/status` no incluye `copilot` y `codex`, actualiza el plugin de OpenDeck con
la carpeta de este repositorio y reinicia OpenDeck para cargar esa versión.
