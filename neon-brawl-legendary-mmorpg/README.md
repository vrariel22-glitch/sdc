# Neon Brawl Legendary MMORPG Online

Proyecto web listo para Chrome con servidor Node.js + Socket.IO. Es una base jugable tipo MMORPG 2D online: registro/login, amigos, lobby, ranking, clases, razas, personalización, regiones, mapas, enemigos, jefes, pase de temporada, tienda, misiones, combate en tiempo real y gráficos configurables.

## Lo que trae

- **Cuentas reales:** registro, login, token local y guardado en `db/users.json`.
- **Multijugador real:** todos los jugadores que entren a la misma URL, región y mapa se ven juntos.
- **Lobby profesional:** pantalla de inicio, selector de región, mapas, modo, ranking, tienda, pase y amigos.
- **Sistema de amigos:** enviar solicitud, aceptar, ver online/offline.
- **Creación de personaje:** raza, clase, pelo, color, piel, armadura, aura, capa, arma, voz y postura con preview animado.
- **Razas:** Humano, Elfo, Orco, Enano, Kitsune y Autómata.
- **Clases:** Ronin, Guardián, Místico, Ranger, Sombra e Ingeniero.
- **Mapas ambientados:** bosque, volcán, nieve, ciudad neon, desierto, pantano, templo, abismo, mercado y arrecife.
- **Combate online:** WASD, click para atacar, Q/E/R habilidades, espacio dash, 1 poción.
- **Enemigos y jefes:** IA básica, persecución, ataques, élites, jefes con nova, fases y summons.
- **Progresión:** oro, XP, nivel, poder, misiones, pase de temporada de 60 niveles.
- **Gráficos:** calidad ultra/alta/media/baja, escala de render, follaje, partículas, sombras, clima, suavizado online y sonido.
- **Render listo:** incluye `render.yaml`, `.env.example` y usa `PORT` + `DATA_DIR`.

## Probar en PC

Instalá Node.js 18 o superior. Luego abrí terminal dentro de la carpeta del proyecto:

```bash
npm install
npm start
```

Entrá en Chrome:

```text
http://localhost:3000
```

Para probar multijugador en la misma PC, abrí dos pestañas o dos navegadores, creá dos cuentas y entrá al mismo mapa.

## Controles

- **WASD:** moverse.
- **Mouse:** apuntar.
- **Click izquierdo:** ataque básico.
- **Q / E / R:** habilidades de clase.
- **Espacio:** dash.
- **1:** usar poción pequeña.
- **Enter:** chat.
- **ESC:** volver al lobby.

## Subir a GitHub

1. Creá un repositorio nuevo en GitHub.
2. Subí todos los archivos de esta carpeta excepto `node_modules`.
3. Confirmá que estén estos archivos:
   - `server.js`
   - `package.json`
   - `package-lock.json`
   - `render.yaml`
   - `public/index.html`
   - `public/styles.css`
   - `public/client.js`
   - `db/users.example.json`

Comandos típicos:

```bash
git init
git add .
git commit -m "Neon Brawl Legendary MMORPG"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/TU_REPO.git
git push -u origin main
```

## Subir a Render

1. Entrá a Render y creá un **New Web Service**.
2. Conectá tu repo de GitHub.
3. Build command:

```bash
npm install
```

4. Start command:

```bash
npm start
```

5. Variables recomendadas:

```text
NODE_ENV=production
DATA_DIR=/var/data
SAVE_INTERVAL_MS=12000
TICK_RATE=30
SNAPSHOT_RATE=20
```

6. Activá un **Persistent Disk** montado en `/var/data` para que las cuentas, ranking y amigos no se borren cuando Render reinicie el servicio.

## Importante sobre regiones

El selector de región dentro del juego separa salas lógicas: LATAM, US, EU y Global. La región física real depende de dónde despliegues el servicio en Render. Si querés ping bajo para Argentina, elegí una región de deploy lo más cercana posible y usá la sala `LATAM Sur`.

## Cómo hacerlo todavía más profesional después

Esta versión usa sprites dibujados por código en Canvas para que el proyecto sea liviano y editable. Para llevarlo a nivel comercial, el siguiente paso sería reemplazar los personajes procedurales por spritesheets profesionales hechos por un artista 2D, agregar PostgreSQL para producción, sistema anti-cheat, matchmaking, inventario avanzado, guilds, trading y servidor autoritativo más estricto.
