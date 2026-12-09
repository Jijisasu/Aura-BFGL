# Titano nella nebbia

Piccolo sito 3D: il Monte Titano (San Marino) con le tre torri (Guaita, Cesta e Montale), costruito in modo procedurale con Three.js e avvolto da una fitta nebbia. **Soffia nel microfono** per diradarla: quando smetti, la nebbia torna lentamente al suo posto.

## Tecnologie

Vue 3, Vite, Three.js, Tweakpane 4. Deploy su Cloudflare Workers (static assets).

## Sviluppo

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # build in dist/
```

## Uso

- Tocca **"Tocca per attivare il microfono"** (serve un gesto dell'utente, soprattutto su iOS Safari) e consenti l'accesso.
- Il microfono funziona solo su **HTTPS** o su `localhost`.
- Trascina per ruotare la vista, pizzica/scorri per lo zoom.
- Senza microfono: pulsante **Tieni premuto per soffiare**, "Simula soffio" nel pannello, oppure la barra spaziatrice (tienila premuta).
- Il pannello **Impostazioni** (chiuso di default su mobile) regola soglia e forza del soffio, densità e opacità della nebbia, velocità di ritorno e di rotazione.

## Deploy su Cloudflare

```bash
npx wrangler login   # solo la prima volta
npm run deploy       # vite build && wrangler deploy
```

La configurazione è in `wrangler.jsonc` (worker `titano-nebbia`, cartella `dist`).
