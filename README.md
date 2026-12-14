# Mini Bot

**By Sunkovv**

<p align="center">
  <a href="https://chat.whatsapp.com/DlkiS0Xmqby3Rc8EBlL7k7">
    <img src="https://img.shields.io/badge/Comunidad-WhatsApp-25D366?style=for-the-badge&logo=whatsapp&logoColor=white" alt="Comunidad de WhatsApp">
  </a>
  <a href="https://clientes.nexcodea.com/">
    <img src="https://img.shields.io/badge/Hosting%20para%20bot-barato-111827?style=for-the-badge&logo=icloud&logoColor=white" alt="Hosting para bot barato">
  </a>
</p>

- **Comunidad de WhatsApp:** [unirse al grupo](https://chat.whatsapp.com/DlkiS0Xmqby3Rc8EBlL7k7)
- **Hosting para bot barato:** [clientes.nexcodea.com](https://clientes.nexcodea.com/)

Bot de WhatsApp multi-dispositivo (Baileys). Descargas, IA, administración de grupos, RPG, stickers y más.

Las dependencias deben instalarse en la plataforma donde se ejecutará el bot.
No copies `node_modules` de Windows a Linux: algunos paquetes incluyen binarios nativos.

```
git clone https://github.com/nexusday/pain-bot.git
cd pain-bot
npm install
npm start
```

| | |
|---|---|
| **Repositorio** | [github.com/nexusday/pain-bot](https://github.com/nexusday/pain-bot) |
| **Comunidad** | [Grupo de WhatsApp](https://chat.whatsapp.com/DlkiS0Xmqby3Rc8EBlL7k7) |
| **Hosting** | [NexCodea — hosting para bot barato](https://clientes.nexcodea.com/) |
| **Runtime** | Node.js 20+ |
| **Dependencias** | Instalar con npm en el equipo de destino |
| **Licencia** | GPL-3.0-or-later |

---

## Índice

1. [Requisitos](#requisitos)
2. [Inicio rápido](#inicio-rápido)
3. [Termux](#termux)
4. [Vincular cuenta](#vincular-cuenta)
5. [PM2 en Termux](#pm2-en-termux)
6. [Configuración](#configuración)
7. [Uso](#uso)
8. [Estructura](#estructura)
9. [Actualizar](#actualizar)
10. [Problemas frecuentes](#problemas-frecuentes)
11. [Aviso y créditos](#aviso-y-créditos)

---

## Requisitos

| Componente | Detalle |
|------------|---------|
| Node.js | 20 LTS o superior |
| Git | versión reciente |
| FFmpeg y ffprobe | necesarios para stickers de video con audio |
| Espacio | el clone es pesado por `node_modules` (~cientos de MB) |

Se necesita npm para instalar las dependencias en el sistema de destino.

---

## Inicio rápido

Windows, Linux o macOS:

```bash
git clone https://github.com/nexusday/pain-bot.git
cd pain-bot
npm install
npm start
```

Instala las dependencias en el propio servidor, especialmente si tiene un sistema
operativo o arquitectura diferentes a los del equipo de origen.

En Windows, instala FFmpeg si falta:

```powershell
winget install --id Gyan.FFmpeg --exact --scope user
```

Reinicia la terminal o VS Code después de instalarlo y verifica con
`ffmpeg -version` y `ffprobe -version` antes de iniciar el bot.

En Debian/Ubuntu, si te falta FFmpeg:

```bash
sudo apt update
sudo apt install -y ffmpeg git
```

Solo si algo falla al arrancar (módulos rotos o incompletos):

```bash
npm install
# o: npm install --legacy-peer-deps
```

---

## Termux

### Preparar el entorno

Termux desde [F-Droid](https://f-droid.org/packages/com.termux/). Luego:

```bash
termux-setup-storage
pkg update -y && pkg upgrade -y
pkg install -y nodejs-lts git ffmpeg
```

Verifica:

```bash
node -v && git --version
```

### Clonar y arrancar

Instala las dependencias en Termux:

```bash
cd ~
git clone https://github.com/nexusday/pain-bot.git
cd pain-bot
npm install --no-bin-links
npm start
```

Si por algún error de módulos necesitas reinstalar (opcional):

```bash
npm install --no-bin-links
```

---

## Traslado a un servidor

1. Detén el bot y guarda una copia privada del proyecto antes de trasladarlo.
   Conserva `sessions/`, `Serbot/`, `storage/`, `scrim-data/`,
   `scrim-data-team2/`, `cuadri-data-corp/`, `LIBROS/`, las imágenes y
   `config.js`. Hay archivos ignorados o no incluidos en Git: clonar el
   repositorio por sí solo no recupera todos los datos ni recursos locales.
2. Transfiere los archivos de forma segura, sin publicar credenciales ni
   sesiones. No hace falta copiar `node_modules/` ni `tmp/`; instala las
   dependencias en el servidor con `npm install`. Usa almacenamiento persistente
   y mantén una copia de seguridad independiente.
3. Instala FFmpeg y ffprobe y arranca el bot desde la raíz del proyecto. No
   ejecutes simultáneamente la misma sesión en ambos equipos.

La IA de `.gpt`, `.chatgpt`, `.ia` y las menciones a Mini usa Obscurify
(ver [IA con Obscurify](#ia-con-obscurify)).
`.play`, `.spotify` y `.music` necesitan FFmpeg y una clave propia de Naufra
configurada en la variable `NAUFRA_API_KEY`; no guardes la clave en el código.
Naufra es un servicio externo de pago y recibe el enlace de YouTube. La duración
máxima es de 15 minutos y el archivo descargado no debe superar 60 MB.
Otras funciones también dependen de servicios externos y acceso a Internet.

## Vincular cuenta

El método principal de vinculación es por **código de 8 dígitos** (pairing code). No hace falta escanear QR.

### Arranque

```bash
cd pain-bot   # o: cd ~/pain-bot en Termux
npm start
```

### Pasos en la terminal

1. Cuando pregunte el método de sesión, escribe:

```text
code
```

2. Ingresa el número del WhatsApp que usará el bot, **con código de país y sin símbolos**:

```text
51999999999
```

3. La terminal mostrará un código de **8 caracteres** (ej. `ABCD-EFGH`).

### Pasos en WhatsApp (teléfono)

1. Abre WhatsApp en el dispositivo del número indicado  
2. **Ajustes → Dispositivos vinculados → Vincular un dispositivo**  
3. Elige **Vincular con número de teléfono**  
4. Escribe el código de 8 dígitos que salió en la terminal  

La sesión se guarda en `sessions/`. Conserva esa carpeta si no quieres volver a vincular.

> Tip: la primera vinculación hazla con `npm start` en primer plano para copiar el código con calma. Después puedes pasar a PM2.

Detener el proceso: `Ctrl + C`.

---

## PM2 en Termux

Para mantener el bot en segundo plano sin dejar la terminal abierta:

```bash
npm install -g pm2
cd ~/pain-bot
```

**Importante:** vincula primero con `npm start` y el código. Cuando la sesión ya esté en `sessions/`:

```bash
pm2 start index.js --name painbot
pm2 save
```

| Comando | Acción |
|---------|--------|
| `pm2 status` | Estado del proceso |
| `pm2 logs painbot` | Logs en vivo |
| `pm2 restart painbot` | Reiniciar |
| `pm2 stop painbot` | Detener |
| `pm2 delete painbot` | Eliminar de PM2 |

Recuperar PM2 al reabrir Termux:

```bash
pm2 startup
pm2 save
```

Desactiva la optimización de batería para Termux en Android; si no, el sistema puede matar el proceso.

---

## Configuración

Edita `config.js` (mejor con el bot detenido al cambiar owners):

| Variable | Descripción |
|----------|-------------|
| `global.owner` | Owners: `['codigoPaisNumero', 'Nombre', true]` |
| `global.namebot` | Nombre del bot |
| `global.packname` | Nombre en stickers |
| `global.author` | Autor |
| `global.moneda` | Moneda del RPG |
| `global.APIs` | APIs externas |

```js
global.owner = [
  ['51999999999', 'TuNombre', true],
]
```

Sin `+`, espacios ni guiones en el número.

---

## Uso

Prefijo por defecto: `.`

```text
.menu
.menu2
.play nombre de canción
.video búsqueda o enlace
.ia mensaje
.s
```

Más comandos en `.menu` / `.menu2` dentro del chat.

Con `.s`, responde a una imagen o video de hasta 7 segundos. Si el video tiene
audio, se envía en el formato experimental de stickers con sonido; solo sonará
en clientes de WhatsApp compatibles. Requiere `ffmpeg` y `ffprobe` en el PATH,
con los codificadores `libwebp` y `libopus`. `.wm` conserva el audio de los
stickers que el bot haya recibido o creado desde que se habilitó esta función.
La caché local contiene claves de acceso a medios y no debe compartirse.

Para jugar `.adivinanza`, responde citando el mensaje de la pregunta. Tienes
60 segundos: una respuesta incorrecta recibe ❌ y la primera respuesta correcta
gana entre 250 y 500 monedas. El creador debe esperar tres minutos para iniciar
otra adivinanza.

Los comandos requieren un prefijo, también para los owners. Un administrador
puede habilitar comandos sin prefijo en su grupo con `.antiprefijo on` y volver
a exigirlo con `.antiprefijo off`. Los comandos con prefijos especiales
conservan su configuración.

### Biblioteca

Coloca los archivos PDF, EPUB, DOCX, DOC, TXT, PPTX, XLSX o ZIP en `LIBROS` o en
una de sus carpetas de categoría:

- `.biblioteca` muestra las categorías disponibles.
- `.biblioteca <categoría>` lista los títulos y sus números; por ejemplo,
  `.biblioteca Infantil y cuentos`.
- `.libro <número>` o `.libro <nombre>` envía el archivo en el mismo chat. La búsqueda
  por nombre admite fragmentos y no distingue mayúsculas ni tildes; si hay varias
  coincidencias, muestra sus números. Para buscar por título un nombre compuesto
  solo de dígitos, incluye `.pdf` (por ejemplo, `.libro 1.pdf`).
  Si un título existe en varios formatos, aparecerán los números y formatos de
  cada uno; también puedes especificar la extensión, por ejemplo `.libro historia.epub`.
- `.buscalibro ¿está Harry Potter?` busca títulos del catálogo local. Si encuentra
  un solo archivo lo envía; si encuentra varios, muestra sus números para elegir.
  No lee el contenido de los archivos ni
  envía preguntas o títulos a servicios externos; usa coincidencias de texto.

Los números y categorías se guardan en `storage/databases/biblioteca-catalogo.json`.
Haz una copia de ese archivo junto con los documentos: los números no se reutilizan cuando
se retira un libro. Los archivos nuevos reciben un número y la categoría de su carpeta;
los que se añaden directamente en `LIBROS` aparecen en «Sin clasificar». Se lee
un nivel de carpetas y los cambios se detectan en la siguiente consulta, sin
reiniciar. Si hay archivos idénticos con el mismo nombre en varias carpetas,
el bot los muestra una sola vez. Si tienen el mismo nombre pero contenido
diferente, avisa del conflicto: renómbralos para distinguirlos.
Para cambiar la categoría de un libro existente, mueve su archivo a la carpeta deseada
y edita su campo `category` en el catálogo sin cambiar su `id`. Si
renombras un archivo, actualiza también su campo `filename` para conservar su número.
No borres el catálogo ni cambies sus números. Si tras una interrupción queda el archivo
`biblioteca-catalogo.json.lock`, elimina solo ese bloqueo después de detener todas
las instancias del bot. Se aplican las restricciones generales del bot: en chats
privados estos comandos están disponibles para el owner.

### Liga de eliminatorias

| Comando | Función |
|---------|---------|
| `.ligaabrir` | Inicia las eliminatorias. |
| `.ligaequipo <nombre>` | Inscribe o actualiza un equipo enviando su logo. |
| `.ligaquitar <nombre>` | Retira un equipo antes de iniciar las rondas. |
| `.ligafotos` | Envía las imágenes de participantes y Mach Day. |
| `.ligasorteo` | Vuelve a sortear los cruces antes de registrar resultados. |
| `.ligacruces` | Anuncia los enfrentamientos y la sala de la ronda actual. |
| `.ligapregunta` | Reanuda las preguntas privadas al creador. |
| `.ligaganadores` | Recuerda que los resultados se registran por privado. |
| `.ligacuadro` | Envía la imagen del cuadro actual. |
| `.ligacampeona` | Envía las imágenes de la campeona y el cuadro final. |
| `.ligareglas` | Envía las reglas. |
| `.ligadeshacer` | El creador deshace los resultados de la última ronda y recibe de nuevo las preguntas. |
| `.ligacerrar` | Finaliza las eliminatorias activas. |
| `.ligainfo` | Muestra la versión y el estado de las plantillas. |

Al inscribirse los ocho equipos, el bot envía al creador de la liga preguntas
por privado con botones para elegir a la ganadora de cada enfrentamiento. Solo
el creador puede responder; el bot pregunta de nuevo en cada ronda y anuncia los
resultados en el grupo. El registro por nombres o números en el grupo ya no está
disponible, incluidos los alias antiguos. Si no llegan las preguntas, el creador
puede usar `.ligapregunta` en el grupo para reintentarlo.

---

## IA con Obscurify

Los comandos `.ia`, `.gpt` y `.chatgpt`, y las menciones a “Mini” usan la API
de Obscurify en modo invitado, sin clave. Las preguntas y hasta diez mensajes
anteriores se envían al proveedor externo; evita compartir información sensible.
El historial se separa por chat y solo se conserva en memoria hasta reiniciar el
bot. La disponibilidad y los límites por dirección IP dependen de Obscurify.
Las consultas generales de `.bot` usan por separado la API de Delirius.

---

## Estructura

```text
pain-bot/
├── config.js         Configuración global
├── index.js          Entrada
├── main.js           Conexión y ciclo
├── handler.js        Mensajes y comandos
├── plugins/          Comandos (hot reload)
├── lib/              Utilidades y modos
├── node_modules/     Dependencias instaladas localmente
├── storage/          Datos persistentes
├── sessions/         Sesión de WhatsApp (no versionar)
└── package.json
```

Los plugins suelen recargarse al guardar. Si no aparece uno nuevo, reinicia con `npm start` o `pm2 restart painbot`.

---

## Actualizar

```bash
cd pain-bot
git pull origin main
npm start
# o: pm2 restart painbot
```

Ejecuta `npm install` después de actualizar si cambiaron las dependencias.

Haz una copia de seguridad de la sesión, los datos y `config.js` antes de actualizar.

---

## Problemas frecuentes

**No sale el código de vinculación**  
Escribe `code` (no `qr`) cuando pregunte el método. Cierra otras instancias del bot y vuelve a `npm start`.

**El código expira o no se acepta**  
Pide uno nuevo reiniciando. En WhatsApp usa *Vincular con número de teléfono*, no el escáner de cámara.

**Error de módulos / “Cannot find module”**  
Si faltan módulos o están dañados, instálalos en el equipo actual:

```bash
# PC
npm install

# Termux
npm install --no-bin-links
```
**Sesión cerrada / logged out**

Guarda primero una copia privada de `sessions/`. Si WhatsApp cerró la sesión,
será necesario volver a vincular con el código de 8 dígitos.

**El bot no responde en un grupo**  
Revisa si está desactivado, silenciado o si faltan permisos de admin para comandos de grupo.

**Termux se cierra solo**  
Ajustes de Android → sin optimización de batería para Termux.

---

## Aviso y créditos

Uso personal o educativo. Respeta las [políticas de WhatsApp](https://www.whatsapp.com/legal) y la ley de tu país. El uso indebido de automatización puede banear la cuenta vinculada; conviene un número secundario.

| | |
|---|---|
| **Proyecto** | Mini Bot |
| **By** | Sunkovv |
| **Núcleo** | [Baileys](https://github.com/WhiskeySockets/Baileys) (WhiskeySockets) |
| **Repositorio** | https://github.com/nexusday/pain-bot.git |

---

*Mini Bot — By Sunkovv*
