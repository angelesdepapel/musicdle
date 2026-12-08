# musicdle — adivina el disco del día

Juego web tipo Loldle/Pokedle (basado en Wordle), pero con discos. Cada día hay un disco
secreto; el jugador propone discos y recibe pistas por categoría.

## Uso

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # lógica pura (node:test, sin dependencias extra)
npm run build      # typecheck + dist/ estático
npm run catalog    # genera public/catalog.json (~4 h la primera vez; con caché, segundos)
npm run catalog -- --target 50 --out /tmp/prueba.json   # prueba chica
```

`public/catalog.json` es por ahora un **catálogo inventado** (`"sample": true`) para desarrollar
la UI; la página muestra un aviso mientras sea así.

## Decisiones

### Fuentes de datos (2026-12-08)

- **RYM no tiene API pública** (Sonemic la tiene anunciada, sin fecha). Scrapear va contra sus
  términos. **Revisar de nuevo cuando salga la API** → volver a evaluar nota RYM, cantidad de
  ratings y puesto en el top del año.
- Spotify descartado: desde feb. 2026 las apps nuevas tienen máx. 5 usuarios, requieren Premium
  y perdieron `popularity`.
- Last.fm descartado: pedía cuenta Pro.
- Se usan: **MusicBrainz** (abierta, sin clave, ≤ 1 req/s, User-Agent identificable sin datos
  personales) y **Discogs** (clave + secreto de app en `.env`, header
  `Authorization: Discogs key=…, secret=…`, 60 req/min).
- Carátulas: Cover Art Archive (vía MBID de MusicBrainz).

### Categorías

| # | Categoría | Fuente | Comparación |
| --- | --- | --- | --- |
| 1 | Año | MusicBrainz (primer lanzamiento) | verde exacto, amarillo ±5, flecha |
| 2 | Idioma | MusicBrainz | exacto |
| 3 | Género | Discogs (géneros/estilos) | verde mismos estilos, amarillo si comparten estilo o género |
| 4 | País | MusicBrainz (área del artista) | exacto (¿amarillo por continente?) |
| 5 | Reediciones | Discogs (versiones del master − 1) | ninguna, 1, pocas (2–9), muchas (10+) |
| 6 | Canciones | MusicBrainz (edición original) | rango; amarillo rango vecino; flecha |
| 7 | Duración | MusicBrainz (edición original) | rango; amarillo rango vecino; flecha |
| 8 | Nota | Discogs (promedio comunidad, 1–5) | rango; amarillo rango vecino; flecha |
| 9 | Votos | Discogs (cantidad de ratings) | rango; amarillo rango vecino; flecha |
| 10 | Color | Color predominante de la carátula | familia (negro, gris, blanco, rojo, naranja, marrón, amarillo, verde, cian, azul, morado, rosa); amarillo si es vecina. Se muestra la muestra del hex |

Fuera por ahora: puesto en el top de su año (esperar API de RYM).
Los límites de los rangos (`src/logic/buckets.ts`) son provisorios: ajustarlos con la
distribución real del catálogo (cuantiles).

### Pistas

- 3 pistas, se desbloquean a los 3, 6 y 9 intentos fallidos (`src/logic/hints.ts`).
- Cada una regala el valor de una categoría del disco secreto, **a elección del jugador**.
- Intentos ilimitados.

### Catálogo

- ~3000 discos, generado una vez a un JSON estático. Se quiere que **salgan discos de nicho**.
- Semilla: top de **Discogs** + **Pitchfork Best New Music** (datasets públicos en
  GitHub/Zenodo) + listas de fin de año de AOTY pasadas a mano si se quiere.
- De Pitchfork y AOTY se usa **solo artista y título** para elegir discos; nunca sus notas ni
  reseñas.
- Disco del día: catálogo ordenado por id, barajado con semilla fija, día N desde 2027-01-01
  → posición N mod tamaño. Si cambia el catálogo cambia el orden: cuando sea definitivo, guardar
  un calendario fijo y agregar discos solo al final.

### Stack

- Sitio **estático, sin backend**: HTML + TypeScript 7 + Vite 8, sin framework.
- Dependencias (todas de desarrollo): `vite` (servidor y build), `typescript` (chequeo de
  tipos), `@types/node` (tipos para tests y script), `jpeg-js` (decodificar carátulas para
  sacar el color; JS puro, sin dependencias, solo lo usa el script). Tests con `node:test`, que viene con Node.
- La lógica (`src/logic`) se importa con extensión `.ts` y sin sintaxis no borrable, para que
  corra igual en Vite y directo en Node 26.
- Estética: paleta monocromo gótica del `CLAUDE.md` raíz. Celdas: blanco = igual,
  gris punteado = cerca, borde `#FF0033` = lejos.

### Modos (2026-12-08)

- **Diario**: base curada (`public/catalog.json`), 10 categorías, un disco por día.
- **Aleatorio** (provisorio; el objetivo es la base curada): género al azar de
  `public/pool.json` (los 20 discos con más "want" en Discogs de cada género de `seeds.ts`,
  precalculado con `npm run pool` porque la búsqueda de Discogs exige clave; reusa la caché del
  catálogo) → uno de los 20 al azar → datos en vivo: MusicBrainz por el enlace al master y Discogs
  **sin clave** (masters, releases y versiones permiten CORS; 25 consultas/min por IP). Si le falta
  algún dato, otro (hasta 8). Las 10 categorías, igual que el diario. Los intentos se buscan en
  MusicBrainz (autocompletado, 400 ms) y se completan con Discogs si tienen enlace; si no, género,
  reediciones, nota y votos salen "—". Botones "Otro disco" y "Rendirse".
- Probado: el filtro "≥ 4 ediciones" de MusicBrainz daba discos demasiado oscuros, y de 4 discos
  al azar de MusicBrainz sin filtro ninguno tenía enlace a Discogs. Por eso se parte de Discogs.
- Si algún día se quiere la búsqueda de Discogs en vivo: un intermediario en Cloudflare Workers
  que guarde la clave.

### Repo y hosting

- Por ahora el código vive solo en esta carpeta.
- Después: repo en GitHub y hosting en GitHub Pages (`base: "./"` en `vite.config.ts`).

### Script del catálogo (`scripts/build-catalog.ts`)

- Semilla: búsquedas de Discogs por estilo, `type=master&format=Album&sort=want` (orden no
  documentado pero funciona; "want" saca más discos de culto que "have"). Se excluyen
  recopilaciones y "Various".
- Estilos en `scripts/catalog/seeds.ts`: peso 3 para los de RYM (post-hardcore, midwest emo,
  screamo, black metal y variantes, shoegaze, slowcore, post-punk, IDM, free jazz, MPB, nueva
  canción...), peso 1 para anclas reconocibles. Se mezclan por rondas sin repetir.
- Cruce exacto Discogs → MusicBrainz por el enlace al master que guarda MusicBrainz; sin enlace
  el disco se descarta.
- Edición original: ediciones oficiales del primer año, la cantidad de canciones más común, la
  más antigua. Duración: MusicBrainz; respaldo, tracklist del master de Discogs.
- Nota y votos: del `main_release` del master en Discogs (los ratings de Discogs son por
  edición, por eso los votos son bajos: decenas a cientos).
- Color: carátula de 250 px de Cover Art Archive (respaldo: imagen de Discogs), familia con más
  píxeles y, dentro de ella, el tono más frecuente.
- Caché en `scripts/.cache` (no se sube); al final imprime cuantiles para recalibrar los rangos.

## Pendiente

- Recalibrar `src/logic/buckets.ts` con los cuantiles de la corrida completa.
- Pitchfork BNM como semilla extra (decidir si vale la pena).
- Casos raros: pistas ocultas alargan la duración (Deftones – Around the Fur sale 74 min).
