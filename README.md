# Nebbia e Benvenuto

Webapp Vue 3 + Vite + Three.js. All'apertura lo schermo e' coperto da una fitta nebbia su sfondo chiaro: **soffiando nel microfono** la nebbia si dirada e, superata circa meta' dello sforzo, si dissolve da sola (in ~1,5 s) e non torna piu'. Si passa poi alla schermata "Benvenuto", segnaposto per un futuro minigame.

## Flusso

1. Schermata iniziale: solo nebbia e il suggerimento "Tocca e poi soffia per entrare".
2. Il primo tocco avvia il microfono (serve un gesto dell'utente, soprattutto su iOS Safari). Il testo diventa "Soffia per entrare".
3. Il soffio sopra la soglia spinge via la nebbia; l'avanzamento e' cumulativo. Oltre il ~50% la dissoluzione e' irreversibile.
4. A nebbia dissolta: microfono fermato, renderer Three.js eliminato, dissolvenza verso "Benvenuto". Accade una sola volta per caricamento pagina.
5. Se il microfono e' negato/non disponibile (o manca HTTPS) compare un piccolo messaggio con il pulsante **Entra comunque**, che avvia la stessa dissolvenza.

Il microfono funziona solo su **HTTPS** o su `localhost`.

## Parametro `?debug`

Aggiungendo `?debug` all'URL (es. `http://localhost:5173/?debug`) compare un pannello Tweakpane con soglia, forza, velocita' di ritorno, densita'/opacita' della nebbia, un indicatore del livello del microfono e il pulsante **Simula soffio**. Senza `?debug` il pannello non viene creato.

## Struttura

- `src/App.vue`: alterna `IntroNebbia` e `Benvenuto`.
- `src/components/IntroNebbia.vue`: intro (emette `done`), microfono, pannello debug.
- `src/components/Benvenuto.vue`: schermata finale (placeholder minigame).
- `src/fogIntro.js`: scena Three.js (camera fissa, solo nebbia) e avanzamento del soffio.
- `src/fog.js`: sprite di nebbia. `src/mic.js`: rilevamento del soffio.

## Sviluppo

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # build in dist/
```

## Deploy su Cloudflare

```bash
npx wrangler login   # solo la prima volta
npm run deploy       # vite build && wrangler deploy
```

La configurazione e' in `wrangler.jsonc` (cartella `dist`).
