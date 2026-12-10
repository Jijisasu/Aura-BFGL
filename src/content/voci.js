// Voci e sottotitoli. File GENERATO da scripts/allinea-sottotitoli.mjs (node scripts/allinea-sottotitoli.mjs).
// I tempi sono numeri semplici in secondi dall'inizio della clip: si possono ritoccare a mano (ma rilanciare lo
// script sovrascrive il file). Gli audio stanno in public/audio/ (serviti come /audio/<file>).
//
//  - subtitleOffset: anticipo/ritardo globale dei sottotitoli (s). Positivo = i sottotitoli compaiono PIU' TARDI.
//    Modificabile dal pannello debug (Tweakpane).
//  - subtitleHold: quanto resta visibile una riga dopo la sua fine (s), prima che sfumi.
//  - speaker: nome mostrato sopra la riga (null = narratore, nessun nome).

export const subtitleOffset = 0
export const subtitleHold = 0.25

export const voci = [
  {
    id: "intro",
    file: "intro.mp3",
    speaker: null,
    duration: 12.04,
    lines: [
      { t0: 0.22, t1: 5.82, text: "Sotto i tuoi piedi… la pietra custodisce un silenzio lungo tre secoli." },
      { t0: 6.4, t1: 9.34, text: "Il Monastero di Santa Chiara… ti aspetta." },
    ],
  },
  {
    id: "livello1-a",
    file: "livello1-a.mp3",
    speaker: null,
    duration: 27.72,
    lines: [
      { t0: 0.14, t1: 3.02, text: "Qui, dove oggi si insegna e si discute…" },
      { t0: 3.5, t1: 5.52, text: "la luce entra libera dalle finestre." },
      { t0: 6.1, t1: 8.46, text: "Ma ogni luce… poggia su qualcosa." },
      { t0: 8.96, t1: 10.44, text: "Sotto questo pavimento," },
      { t0: 10.76, t1: 13.78, text: "la nebbia trattiene un tempo che non è mai passato." },
      { t0: 14.26, t1: 17.98, text: "Preghiere sussurrate. Passi lenti." },
      { t0: 18.32, t1: 19.48, text: "Porte… che non si aprivano mai." },
      { t0: 20.02, t1: 22.06, text: "Il passato non è sepolto." },
      { t0: 22.56, t1: 25.04, text: "Aspetta soltanto… un respiro." },
    ],
  },
  {
    id: "livello1-b",
    file: "livello1-b.mp3",
    speaker: null,
    duration: 11.15,
    lines: [
      { t0: 0.06, t1: 3, text: "Era il 1565." },
      { t0: 3.58, t1: 8.6, text: "Su questa rupe, alcune donne scelsero di non uscire… mai più." },
    ],
  },
  {
    id: "livello2",
    file: "livello2.mp3",
    speaker: null,
    duration: 20.92,
    lines: [
      { t0: 0.08, t1: 1.72, text: "Tre secoli di clausura." },
      { t0: 2.26, t1: 4.9, text: "Nessuno entrava. Nessuna usciva." },
      { t0: 5.52, t1: 8.74, text: "Tra il mondo e il monastero c’era soltanto lei… la ruota." },
      { t0: 9.3, t1: 15.28, text: "Da fuori si posava un dono, si girava… e dall’altra parte arrivava." },
      { t0: 15.62, t1: 18.24, text: "Senza vedersi. Senza parlarsi." },
    ],
  },
  {
    id: "suora-1",
    file: "suora-1.mp3",
    speaker: "Suor Angela",
    duration: 29.31,
    lines: [
      { t0: 0.14, t1: 2.04, text: "Questo è il ferro per le ostie." },
      { t0: 2.94, t1: 8.36, text: "Due piastre bollenti, un po’ di farina e acqua… e tanta pazienza." },
      { t0: 8.76, t1: 11.64, text: "Le facevamo noi, per tutte le chiese qui intorno." },
      { t0: 12.04, t1: 15.16, text: "Io, lo confesso… le bruciavo spesso." },
      { t0: 15.7, t1: 19.12, text: "La Madre mi guardava storto, e io le dicevo:" },
      { t0: 19.48, t1: 23.6, text: "«Vuol dire che il Signore quest’anno le vuole croccanti!»" },
      { t0: 24.2, t1: 25.02, text: "Non rideva." },
      { t0: 25.02, t1: 29.3, text: "Però, girata la ruota, qualche volta la sentivo ridere." },
    ],
  },
  {
    id: "suora-2",
    file: "suora-2.mp3",
    speaker: "Suor Lucia",
    duration: 27.01,
    lines: [
      { t0: 0.08, t1: 4.82, text: "Con quest’ago ho ricamato più tovaglie d’altare che giorni di vita." },
      { t0: 5.58, t1: 8.96, text: "Le nostre mani lavoravano per le chiese di tutto il Titano." },
      { t0: 9.68, t1: 12.54, text: "Non potevamo firmare niente, si capisce." },
      { t0: 13.26, t1: 14.52, text: "Ma vi dico un segreto…" },
      { t0: 15.1, t1: 19.6, text: "in un angolo di ogni tovaglia io cucivo una piccola «L»." },
      { t0: 19.94, t1: 23.4, text: "Minuscola. Dello stesso colore del filo." },
      { t0: 24.06, t1: 27, text: "Se un giorno ne trovate una… salutatemi." },
    ],
  },
  {
    id: "suora-3",
    file: "suora-3.mp3",
    speaker: "Suor Chiara Maria",
    duration: 31.09,
    lines: [
      { t0: 0.06, t1: 2.74, text: "Salvia, malva, camomilla… l’orto era la nostra farmacia." },
      { t0: 3.5, t1: 7.48, text: "Una notte d’inverno qualcuno bussò alla ruota." },
      { t0: 7.94, t1: 12.57, text: "Una mamma, con un bambino che tossiva da giorni." },
      { t0: 12.57, t1: 13.78, text: "Non l’ho mai vista in faccia." },
      { t0: 14.46, t1: 19.14, text: "Le ho mandato un sacchetto di malva e un biglietto:" },
      { t0: 19.7, t1: 22.06, text: "«Tre tazze al giorno… e una preghiera.»" },
      { t0: 22.74, t1: 26.26, text: "Una settimana dopo, dalla ruota è tornato indietro un uovo." },
      { t0: 26.76, t1: 31.08, text: "Uno solo. Il regalo più bello che abbia mai ricevuto." },
    ],
  },
  {
    id: "livello3",
    file: "livello3.mp3",
    speaker: null,
    duration: 16.77,
    lines: [
      { t0: 0.12, t1: 3.2, text: "Più in basso, la roccia diventa memoria." },
      { t0: 3.84, t1: 5.46, text: "Qui riposavano le sorelle." },
      { t0: 6.04, t1: 8.74, text: "Neppure la morte le portò fuori dalla clausura." },
      { t0: 9.26, t1: 14.16, text: "Per questo, in città, si dice… che non se ne siano mai andate." },
    ],
  },
  {
    id: "santa-chiara",
    file: "santa-chiara.mp3",
    speaker: "Santa Chiara",
    duration: 66.85,
    lines: [
      { t0: 0.12, t1: 3.28, text: "Fermati. Non serve più cercare." },
      { t0: 4.32, t1: 8.1, text: "Io sono Chiara. Non ho mai camminato su questa rupe…" },
      { t0: 8.42, t1: 11.56, text: "eppure qui ogni pietra ha portato il mio nome." },
      { t0: 12.48, t1: 17.46, text: "Le mie figlie sono salite fin quassù per scegliere il poco." },
      { t0: 17.78, t1: 19.6, text: "Una cella. Un orto. Una grata." },
      { t0: 20.32, t1: 22.44, text: "Il mondo le chiamava nascoste." },
      { t0: 23.08, t1: 25.04, text: "Io le chiamo… libere." },
      { t0: 25.96, t1: 28.48, text: "Tu sei sceso nel buio con una luce in mano." },
      { t0: 28.8, t1: 33.6, text: "Loro hanno fatto lo stesso… ogni giorno… per trecento anni." },
      { t0: 34.34, t1: 36.1, text: "Grazie per essere venuto fin qui." },
      { t0: 36.1, t1: 38.48, text: "Grazie per averle ascoltate." },
      { t0: 39.12, t1: 43.78, text: "Finché qualcuno scende a cercarle… nessuna di loro è davvero murata." },
      { t0: 44.44, t1: 45.46, text: "Adesso risali." },
      { t0: 45.86, t1: 50.32, text: "Torna alla luce, alle voci, alle lezioni… al rumore della vita." },
      { t0: 50.92, t1: 53.9, text: "E quando camminerai su questo pavimento, ricorda…" },
      { t0: 54.34, t1: 58.46, text: "sotto ogni luce c’è sempre qualcuno che l’ha custodita." },
      { t0: 60.08, t1: 64.18, text: "Va’ in pace. E porta con te un po’ del nostro silenzio." },
    ],
  },
  {
    id: "chiusura",
    file: "chiusura.mp3",
    speaker: null,
    duration: 6.27,
    lines: [
      { t0: 0.1, t1: 3.7, text: "Il silenzio… torna a custodire." },
    ],
  },
]

export const vociById = Object.fromEntries(voci.map((c) => [c.id, c]))

// scomparto del cilindro (0, 1, 2) -> clip della suora
export const suoraPerScomparto = ['suora-1', 'suora-2', 'suora-3']
