# Conectar OpenCode a AI Semaphore

[English](opencode.md) · [README principal](../../README_ES.md)

Antes de empezar, [instala el plugin de OpenDeck](../../README_ES.md#1-instalar-o-actualizar-el-plugin-de-opendeck)
y consulta cómo [copiar el token](../../README_ES.md#2-copiar-el-token-de-autenticación)
y [configurar el puerto](../../README_ES.md#3-opcional-cambiar-el-puerto).
Ejecuta los comandos de copia desde la raíz de este repositorio.

## Instalación

Copia `opencode-plugin/ai-semaphore.ts` a:

- `~/.config/opencode/plugins/ai-semaphore.ts` para que aplique a todas tus
  sesiones, o
- `.opencode/plugins/ai-semaphore.ts` dentro de un proyecto concreto.

Dentro del archivo, sustituye `<YOUR_TOKEN>` por el mismo token, o —más cómodo
si lo regeneras a menudo— deja esa línea tal cual y exporta
`AI_SEMAPHORE_TOKEN` en el entorno desde el que lanzas OpenCode; el plugin lo
usa automáticamente si está presente.

OpenCode carga automáticamente los `.ts`/`.js` de esas carpetas al arrancar,
no hace falta registrarlo en `opencode.json`.

## Comprobar la conexión

Arranca OpenCode y consulta el estado del semáforo mientras lo utilizas:

```bash
curl "http://127.0.0.1:${AI_SEMAPHORE_PORT:-47663}/status"
```

El campo `opencode` muestra `2` al solicitar permiso, `1` antes de ejecutar una
herramienta y `0` cuando la sesión queda inactiva. Si no cambia, comprueba que
el plugin esté instalado en una de las carpetas anteriores y que su token y
puerto coincidan con OpenDeck. Consulta el [diagnóstico general](../../README_ES.md#actualización-manual-y-diagnóstico)
si el servidor local no responde.
