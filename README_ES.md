# AI Semaphore — semáforo de estado para Claude Code, Copilot CLI, Codex CLI y OpenCode en OpenDeck

[English](README.md)

<p align="center">
  <img src="docs/pluginIcon.png" alt="AI Semaphore appearance in the OpenDeck interface" style="width:200px; height:200px">
  <br>
{  <img src="docs/state-red.png" alt="AI Semaphore appearance in the OpenDeck interface" style="width:50px; height:50px">
   <img src="docs/state-yellow.png" alt="AI Semaphore appearance in the OpenDeck interface" style="width:50px; height:50px">
   <img src="docs/state-green.png" alt="AI Semaphore appearance in the OpenDeck interface" style="width:50px; height:50px">
   <img src="docs/state-blue.png" alt="Inicio o reinicio manual" style="width:50px; height:50px">}
  <br>
</p>

- 🔵 **Azul** — inicio o reinicio manual; las cuatro fuentes están en `OK` hasta el siguiente evento.
- 🔴 **Rojo** — alguno de los cuatro está esperando tu confirmación/permiso.
- 🟡 **Amarillo** — alguno está trabajando (y ninguno en rojo).
- 🟢 **Verde** — los cuatro están listos para una tarea nueva.

Prioridad al combinar: **rojo > amarillo > verde** (si uno pide confirmación,
manda el rojo aunque otro esté trabajando).

Pulsar la tecla muestra 3 segundos el detalle por herramienta (`C:` Claude,
`O:` OpenCode, `G:` GitHub Copilot, `X:` Codex) por si quieres saber cuál de
las cuatro está en ese estado.

Mantén la tecla pulsada **10 segundos** para reiniciar el semáforo: verás
una cuenta atrás `RESET`, y al completarse, `RESET OK`. Se limpian C, O, G y X
a `OK` y vuelve el icono azul. Si sueltas antes, se cancela el reset y se muestra
el detalle durante 3 segundos. El siguiente evento válido de cualquier IA
recupera los colores habituales, con prioridad rojo > amarillo > verde.

Úsalo si te quedas sin tokens y dejas la sesión, o si una interrupción deja
un `RUN`/`ESPERA` atascado. Al arrancar OpenDeck o reiniciar el PC, el semáforo
también empieza en azul. Este reset solo limpia el indicador; las tareas de
las IAs siguen su curso y pueden volver a enviar eventos.

## Piezas

```
streamdeck-plugin/    -> el plugin de OpenDeck (la tecla + el servidor de estado local)
claude-code-hooks/    -> hooks para que Claude Code avise al semáforo
copilot-cli-hooks/    -> hooks para que Copilot CLI avise al semáforo
codex-cli-hooks/      -> hooks para que Codex CLI avise al semáforo
opencode-plugin/      -> plugin de OpenCode que avise al semáforo
docs/connections/    -> guías de conexión por cliente en inglés y español
```

Todo se comunica por HTTP en `127.0.0.1:47663` (configurable). El propio
plugin de OpenDeck es el que levanta ese servidor — no hace falta ningún
proceso adicional corriendo.

## 1. Instalar o actualizar el plugin de OpenDeck

### Instalación/actualización automática en Linux

Desde la raíz del repositorio, tras descargar la versión que quieras instalar:

```bash
python3 scripts/update-opendeck-plugin.py --dry-run  # solo muestra los pasos
python3 scripts/update-opendeck-plugin.py            # instala y reinicia
```

Ejecútalo con tu usuario normal, **sin sudo**. Requiere Python 3.8+, Node.js 20+
y el ejecutable `opendeck` en el PATH. Para la instalación Flatpak:

```bash
python3 scripts/update-opendeck-plugin.py --flatpak
```

Si usas otra ubicación, añade `--plugins-dir /ruta/a/opendeck/plugins`.
El script localiza el código a partir de su propia ubicación, por lo que también
puedes ejecutarlo desde otra carpeta indicando su ruta completa.

El actualizador:

1. Valida los archivos y `node_modules` antes de detener nada.
2. Cierra OpenDeck completamente y detiene los procesos de AI Semaphore que
   sigan vivos, incluidas copias antiguas movidas a la papelera. Solo identifica
   este plugin por su UUID exacto; no detiene otros procesos Node ni fuerza
   la terminación.
3. Guarda el plugin anterior fuera de `plugins/` e instala la carpeta nueva
   completa. Si falla el intercambio de carpetas, restaura la anterior.
   Añade el cuarto estado azul a las teclas guardadas del semáforo, con copia
   de los perfiles afectados y conservando las otras teclas y personalizaciones.
4. Reinicia OpenDeck y comprueba que el proceso nuevo es quien escucha en el
   puerto configurado, se ejecuta desde la carpeta instalada y reconoce
   las cuatro herramientas.

**Este reinicio afecta a OpenDeck y al plugin.** Conserva los perfiles, las
teclas asignadas, el token y el puerto guardados, y los hooks instalados.
La tecla empieza en azul y las cuatro fuentes en `OK` hasta que lleguen nuevos eventos.
No hace falta regenerar el token, restablecer el dispositivo ni volver a
agregar la acción. En la primera instalación, añade la acción AI Semaphore
a una tecla después del reinicio.

El script muestra la ruta de la copia de respaldo dentro de `plugin-backups/`
de OpenDeck; también guarda allí los perfiles modificados por la migración
del estado azul. Deja las copias fuera de `plugins/` para que no se cargue una vieja.
El log del reinicio queda en
`${XDG_CACHE_HOME:-$HOME/.cache}/ai-semaphore/opendeck-update.log`.
Si falla la comprobación, el comando termina con error: revisa ese log, los logs
del plugin en OpenDeck y el puerto del panel de propiedades.
Se ha probado la instalación nativa de Linux; usa `--dry-run` para revisar
una instalación Flatpak o personalizada antes de actualizarla.

### Instalación manual (incluidos Windows/macOS)

Antes de sustituir una instalación existente, sigue los pasos de actualización
que aparecen más abajo.

1. Copia la carpeta `streamdeck-plugin/com.aistatus.opendeck.sdPlugin/`
   (tal cual, con `node_modules/` incluido) a la carpeta de plugins de OpenDeck:

   ```bash
   cp -r streamdeck-plugin/com.aistatus.opendeck.sdPlugin \
     ~/.config/opendeck/plugins/
   ```

   (En Flatpak sería `~/.var/app/me.amankhanna.opendeck/config/opendeck/plugins/`.)

   **En Windows**, copia la carpeta a `%AppData%\opendeck\plugins\` en su
   lugar. El manifest ya incluye `CodePathWin` apuntando a `launch.bat`
   (incluido en la carpeta), que es lo que OpenDeck ejecuta en esa
   plataforma — solo necesitas tener [Node.js 20+](https://nodejs.org)
   instalado y que `node --version` funcione desde una consola cualquiera.
   En Linux y macOS se usa `plugin.js` directamente (vía `CodePath` /
   `CodePathMac`, con su shebang `#!/usr/bin/env node`), no necesitas nada
   adicional ahí.

<p align="center">
  <img src="docs/ia-semaphore-icon.png" alt="Aspecto del Semáforo IA en la interfaz de OpenDeck">
  <br>
  <em>Así se ve el semáforo en estado verde (listo para nuevas tareas) una vez asignado a una tecla de tu Stream Deck Mini.</em>
</p>

2. Sal de OpenDeck por completo, incluido su proceso en segundo plano o bandeja,
   y ábrelo de nuevo. Restablecer la tecla o sustituir los archivos no recarga
   un plugin que sigue ejecutándose.

3. En la app añade la acción **"Semáforo IA"** a una tecla de tu Stream Deck Mini.

<p align="center">
  <img src="docs/ia-semaphore-config.png" alt="Panel de configuración del Property Inspector">
  <br>
  <em>Desde el panel de propiedades puedes copiar tu token de seguridad único o modificar el puerto por defecto si tienes algún conflicto.</em>
</p>

4. Comprueba que el servidor de estado responde:

   ```bash
   curl http://127.0.0.1:47663/status
   # {"claude":0,"opencode":0,"copilot":0,"codex":0,"port":47663}  -> 0=verde, 1=amarillo, 2=rojo
   ```

   En Windows (PowerShell): `Invoke-RestMethod http://127.0.0.1:47663/status`

### Actualización manual y diagnóstico

1. Sal de OpenDeck completamente antes de copiar el plugin nuevo. Cerrar la
   ventana puede dejar la aplicación en segundo plano.
2. Comprueba si quedan procesos de AI Semaphore y detén solo los identificados
   por `-pluginUUID com.aistatus.opendeck.sdPlugin`. Mover la carpeta vieja a la
   papelera no detiene su proceso. En Linux, el script anterior se encarga de ello.
3. Guarda una copia del plugin anterior fuera de la carpeta de plugins y
   sustituye la carpeta instalada por la nueva, incluido `node_modules`.
   Conserva las carpetas separadas `settings/` y `profiles/` de OpenDeck.
4. Abre OpenDeck. Si actualizas manualmente desde una versión de tres estados,
   elimina y vuelve a añadir la acción del semáforo en cada tecla que la use para
   cargar el cuarto estado azul. El actualizador automático hace esta migración
   conservando las asignaciones. Comprueba el servidor con el puerto configurado:

   ```bash
   curl "http://127.0.0.1:${AI_SEMAPHORE_PORT:-47663}/status"
   ```

   Deben aparecer **`claude`, `opencode`, `copilot` y `codex`**. Si solo aparecen
   Claude/OpenCode, el puerto sigue atendido por una versión antigua.
   Un `HTTP 404` para `/status/codex` en el log del hook puede indicar lo mismo.
   Un `401` apunta a un problema con el token de autenticación.
5. En Linux, identifica quién ocupa el puerto si aún hay un conflicto:

   ```bash
   ss -ltnp 'sport = :47663'
   ```

   Con el PID mostrado, revisa `/proc/<PID>/cwd`: debe apuntar a la carpeta
   instalada `com.aistatus.opendeck.sdPlugin`, nunca a una copia en la papelera.
   Ajusta `47663` si cambiaste el puerto. Si lo ocupa otro servicio, cambia el
   puerto en OpenDeck y en las integraciones en lugar de detener ese servicio.

## 2. Copiar el token de autenticación

El servidor local del plugin solo escucha en `127.0.0.1`, pero eso no basta:
cualquier otro proceso de tu máquina (o una pestaña del navegador, que puede
mandar peticiones POST "simples" a `localhost` sin que salte el CORS) podría
mandarle un POST y falsear el semáforo. Por eso las peticiones que cambian
estado exigen un token.

La primera vez que arranca el plugin genera un token aleatorio y lo guarda.
Para verlo:

1. En OpenDeck, haz clic sobre la tecla "Semáforo IA" para abrir su panel de
   configuración (el Property Inspector).
2. Verás el campo **"Token de autenticación del semáforo"** con dos botones:
   **Copiar** y **Regenerar**.
3. Cópialo — lo necesitas en las guías de conexión de cada cliente.

Si alguna vez sospechas que se ha filtrado, pulsa **Regenerar** y actualízalo
en cada cliente configurado (el anterior deja de funcionar al instante).

## 3. (Opcional) Cambiar el puerto

Por defecto todo usa el `47663`. Si choca con otra cosa en tu máquina, en el
mismo panel del Property Inspector verás el campo **"Puerto del servidor
local"** con su botón **Guardar puerto** — al guardar, el plugin reinicia su
servidor ahí mismo, sin tener que reiniciar OpenDeck.

Eso sí: los demás consumidores (los hooks de Claude, Copilot, Codex y el
plugin de OpenCode) no se enteran solos del cambio. Tienes dos formas de
mantenerlos sincronizados:

- **Manual**: edita el número `47663` en los hooks de Claude/Copilot, en
  `ai-semaphore-hook.sh` para Codex y en `ai-semaphore.ts`.
- **Con variable de entorno**: exporta `AI_SEMAPHORE_PORT=<nuevo_puerto>` en
  el shell desde el que arrancas cada herramienta (por ejemplo en tu
  `~/.bashrc`/`~/.zshrc`). Todos los archivos ya la leen si está presente,
  así que no hace falta tocar nada más.

## 4. Conectar tus clientes de IA

Con el plugin instalado, elige la guía de cada cliente que utilices.
Cada guía incluye su configuración y las comprobaciones correspondientes.

| Cliente | Guía de conexión |
| --- | --- |
| Claude Code / Claude Desktop | [Configuración en español](docs/connections/claude_ES.md) |
| Copilot CLI | [Configuración en español](docs/connections/copilot-cli_ES.md) |
| Codex CLI | [Configuración en español](docs/connections/codex-cli_ES.md) |
| OpenCode | [Configuración en español](docs/connections/opencode_ES.md) |

Las guías también están disponibles en inglés desde el enlace de idioma de cada una.

## Notas

- El endpoint `GET /status` (solo lectura, útil para depurar con `curl`) no
  pide token a propósito: lo único que expone es qué color hay en cada
  fuente y el puerto activo, no permite cambiar nada.
- Si quieres saltarte el flujo del Property Inspector (por ejemplo, para
  arrancar OpenDeck desde un script), puedes fijar el token y/o el puerto tú
  mismo con las variables de entorno `AI_SEMAPHORE_TOKEN` y
  `AI_SEMAPHORE_PORT` antes de lanzarlo; el plugin las usa en vez de lo
  guardado en el Property Inspector. Mientras estén fijadas estas variables,
  los cambios guardados desde el panel no cambian el token/puerto activo;
  actualiza el entorno y reinicia OpenDeck, o elimina las variables para
  usar los ajustes guardados.
- El `Stop`/`agentStop` de cada herramienta se dispara cada vez que termina
  de responder, no solo al completar una tarea larga con varias vueltas;
  para tu caso de uso (saber cuándo puedes mandarle algo nuevo) es
  exactamente lo que hace falta.
