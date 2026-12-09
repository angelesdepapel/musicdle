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
| 5 | Reediciones | Discogs: ediciones especiales (deluxe, expandida, aniversario, remaster) contadas por año; no cuentan formatos ni países | ninguna, 1, 2–4, 5 + |
| 6 | Canciones | MusicBrainz (edición original) | rango; amarillo rango vecino; flecha |
| 7 | Duración | MusicBrainz (edición original) | rango; amarillo rango vecino; flecha |
| 8 | Nota | Discogs (edición más coleccionada, 1–5) | rango; amarillo rango vecino; flecha |
| 9 | Coleccionistas | Discogs (gente que lo tiene, sumando ediciones) | rango; amarillo rango vecino; flecha |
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

### Modo aleatorio: descartado (2026-12-08)

- Se probó un modo con un disco al azar en vivo. Con MusicBrainz solo, los discos salían
  demasiado oscuros (y casi ninguno tenía enlace a Discogs). Con Discogs no se puede: **toda su API
  exige clave** (incluso masters y releases; responde 401), y un sitio estático no la puede
  esconder. Se quitó para concentrarse en la base curada. Si vuelve: intermediario en Cloudflare
  Workers con la clave, o un modo "infinito" sobre la misma base.

### Repo y hosting

- Por ahora el código vive solo en esta carpeta.
- Después: repo en GitHub y hosting en GitHub Pages (`base: "./"` en `vite.config.ts`).

### Script del catálogo (`scripts/build-catalog.ts`)

- Semilla: búsquedas de Discogs por estilo, `type=master&format=Album&sort=want` (orden no
  documentado pero funciona; "want" saca más discos de culto que "have"). Se excluyen
  recopilaciones y "Various".
- Semillas en `scripts/catalog/seeds.ts`, por **familias** según el cuestionario de Gabriel
  (2026-12-08): cuota por ronda poco = 2, normal = 5, mucho = 10; destacados x3; en "poco" solo
  destacados. Incluye Chile (rock, pop, electrónica, hip hop, folclor, 2014–2025), Latinoamérica
  por país y emo/screamo latino. Pesos fraccionarios, mezcla por rondas sin repetir.
- Búsquedas por país: Discogs filtra por país de la edición, así que se exige además que el
  artista sea de ese país (MusicBrainz).
- `npm run catalog -- --dry-run`: solo arma la lista de candidatos y muestra la variedad.
- Cruce Discogs → MusicBrainz por el enlace al master que guarda MusicBrainz. Sin enlace (le
  pasaba a 3 de cada 4 candidatos chilenos), se busca en MusicBrainz por título y artista y solo
  se acepta si ambos coinciden exactamente (sin tildes ni mayúsculas); si no, se descarta.
- Edición original: ediciones oficiales del primer año, la cantidad de canciones más común, la
  más antigua. Duración: MusicBrainz; respaldo, tracklist del master de Discogs.
- Nota: de la edición más coleccionada del master (respaldo: la principal); sin nota, fuera.
  Coleccionistas: `community.have` del resultado de búsqueda (suma de todas las ediciones).
- Color: carátula de 250 px de Cover Art Archive (respaldo: imagen de Discogs), familia con más
  píxeles y, dentro de ella, el tono más frecuente.
- Caché en `scripts/.cache` (no se sube); al final imprime cuantiles para recalibrar los rangos.

## Pendiente

- Recalibrar `src/logic/buckets.ts` con los cuantiles de la corrida completa.
- Pitchfork BNM como semilla extra (decidir si vale la pena).
- Casos raros: pistas ocultas alargan la duración (Deftones – Around the Fur sale 74 min).

## Modos (2026-12-09)

Pantalla de inicio con tres modos; cada uno en su `#hash` y con su progreso del día en
localStorage (`musicdle:<fecha>`, `musicdle:caratula:<fecha>`, `musicdle:cadena:<fecha>`).
Cada modo recorre el catálogo con su propia semilla (`MODE_SEEDS` en `daily.ts`).

- **Clásico**: el de categorías.
- **Carátula**: un cuadrado de la carátula (Cover Art Archive en 500 px) alrededor de un punto
  del día. El lado parte en 10 % y crece geométrico: con 10 fallos se ve la mitad del área, con
  14 entera (`src/logic/zoom.ts`). Solo se aleja el zoom; no muestra categorías.
- **Cadena**: disco base del día y preguntas sobre la base (mismo año, N años más antiguo/nuevo,
  misma década, mismo artista, otro artista del mismo país, mismo idioma, comparte género, mismo
  color). La respuesta correcta pasa a ser la base. 3 vidas; fallar o saltar cuesta una. Solo
  salen preguntas con respuestas en el catálogo sin usar (`src/logic/chain.ts`); "mismo idioma"
  con inglés y "mismo país" con EE. UU./Reino Unido salen menos porque son muy fáciles.
