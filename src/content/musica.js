// MUSICA DI SOTTOFONDO: sezioni e punti di taglio. Tutto quello che serve per "montare" la colonna sonora sta qui.
//
// Due brani d'origine (NON nel progetto: pesano 10 e 70 MB, Cloudflare accetta file statici fino a 25 MB):
//   spiegel    Arvo Part, "Spiegel im Spiegel" (violoncello), 10 min 27 s
//   hildegard  Hildegard von Bingen, "Canticles", 72 min 55 s
// Ognuna delle 4 FASI suona una SEZIONE: un tratto di un brano, tagliato in un suo file in public/audio/musica/.
// `da` e `a` sono i secondi del brano d'origine da cui si taglia (modificali e rilancia
//   node scripts/dividi-musica.mjs <spiegel.m4a> <hildegard.m4a>
// per rigenerare i file delle sezioni: copia i frame AAC senza ricodificare, non serve ffmpeg).
// Perche' file separati e non un solo file con "posizioni": i server che non supportano le richieste a intervalli (Range) non
// permettono di saltare a meta' file, quindi il tratto deve partire dall'inizio del suo file.
// Alla fine del suo file la sezione ricomincia dall'inizio con una dissolvenza incrociata di `loopFade` secondi (nessuno stacco).
// Passando da una fase all'altra le due sezioni si dissolvono l'una nell'altra in `crossfade` secondi.
export const musica = {
  sections: {
    // introduzione + stadio 1 (nebbia): dalle prime note, la parte piu' quieta
    A: { file: '/audio/musica/A-intro-stadio1.m4a', sorgente: 'spiegel', da: 4, a: 184, nome: 'Introduzione + Stadio 1' },
    // stadio 2 (la ruota): piu' avanti, dove il pezzo si fa piu' pieno
    B: { file: '/audio/musica/B-stadio2.m4a', sorgente: 'spiegel', da: 300, a: 520, nome: 'Stadio 2' },
    // stadio 3 (notte, suore): primo canto di Hildegard (finisce con un silenzio a ~7'50")
    C: { file: '/audio/musica/C-stadio3.m4a', sorgente: 'hildegard', da: 0, a: 466, nome: 'Stadio 3' },
    // Santa Chiara + finale: secondo canto (parte piano e cresce), fino al bianco
    D: { file: '/audio/musica/D-santa-chiara-finale.m4a', sorgente: 'hildegard', da: 486, a: 590, nome: 'Santa Chiara e finale' },
  },
  volume: 0.12, // volume normale (molto basso)
  duckVolume: 0.06, // volume mentre parla una voce
  crossfade: 4, // s tra una fase e l'altra (e per l'entrata)
  loopFade: 4, // s di dissolvenza al ritorno all'inizio del ciclo
  fadeOutSeconds: 5, // s per spegnere la musica al bianco finale
  duckSeconds: 0.6, // s per abbassare / rialzare il volume intorno alle voci
}
