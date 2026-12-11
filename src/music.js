// Musica di sottofondo sul DISPLAY (casse del PC). Due brani, quattro SEZIONI, una per fase (vedi src/content/musica.js, dove
// si cambiano file e punti di inizio/fine in secondi):
//   A  introduzione + stadio 1   (Spiegel im Spiegel, prima parte)
//   B  stadio 2                  (Spiegel im Spiegel, parte piu' avanti)
//   C  stadio 3                  (Hildegard von Bingen, primo canto)
//   D  Santa Chiara + finale     (Hildegard von Bingen, secondo canto)
// Ogni sezione e' un suo file (tratto di un brano, vedi scripts/dividi-musica.mjs): parte dall'inizio del file e alla fine
// ricomincia con una dissolvenza incrociata (un nuovo elemento audio parte mentre il vecchio sfuma: niente salti nel file, quindi
// funziona anche con server senza richieste Range). Tra una fase e l'altra le sezioni si dissolvono (crossfade, 4 s).
//   - volume bassissimo (0,12) e ancora piu' basso mentre suona una voce (0,06), con dissolvenze morbide
//   - al bianco finale scene('off') sfuma e ferma tutto; reset() riporta le sezioni all'inizio per la sessione successiva
//   - come le voci sul display, parte solo se la pagina ha ricevuto almeno un clic/tasto (navigator.userActivation)
//   - se un file manca non succede nulla (nessun errore in console)
//
//   scene('A' | 'B' | 'C' | 'D' | 'off')   sezione desiderata ('off' = silenzio, con dissolvenza di fadeOutSeconds)
//   setDucked(bool)                        voce in corso: abbassa il volume
//   addToPane(pane)                        cartella "Musica" nel pannello Tweakpane
//   dispose()
//   state()                                (solo prove) stato interno
import { musica } from './content/musica.js'

const TICK_MS = 50
const KEYS = Object.keys(musica.sections)

export function createMusic() {
  const params = {
    volume: musica.volume,
    duckVolume: musica.duckVolume,
    crossfade: musica.crossfade,
    loopFade: musica.loopFade,
    fadeOutSeconds: musica.fadeOutSeconds,
    duckSeconds: musica.duckSeconds,
  }
  // il file della sezione esiste davvero? Si controlla una volta per sezione: ok = null (ignoto) | true | false
  const files = {}
  for (const k of KEYS) files[k] = { ok: null, checking: false }
  // stato per sezione: level 0..1 (dissolvenza tra sezioni); els = due elementi audio che si alternano per il ciclo, cur = quello
  // che suona; fading = ciclo in dissolvenza (fp 0..1: l'altro elemento sale, quello corrente scende)
  const sec = {}
  for (const k of KEYS) sec[k] = { level: 0, els: [null, null], cur: 0, running: false, fading: false, fp: 0 }
  let want = 'off'
  let ducked = false
  let duck = 1
  let timer = 0
  let last = performance.now()
  let disposed = false
  let offGesture = null

  const activated = () => (navigator.userActivation ? navigator.userActivation.hasBeenActive : true)

  // HEAD: il server di sviluppo risponde a un file mancante con index.html, quindi si guarda anche il tipo
  async function check(k) {
    const t = files[k]
    if (t.ok !== null || t.checking) return
    t.checking = true
    try {
      const r = await fetch(musica.sections[k].file, { method: 'HEAD', cache: 'no-cache' })
      const type = r.headers.get('content-type') || ''
      t.ok = r.ok && !type.includes('text/html')
    } catch {
      t.ok = false
    }
    t.checking = false
  }

  // ogni avvio crea un elemento nuovo (parte dall'inizio del file, senza spostamenti): il vecchio, se c'e', viene buttato
  function launch(k, i) {
    const old = sec[k].els[i]
    if (old) {
      old.pause()
      old.removeAttribute('src')
    }
    const el = new Audio(musica.sections[k].file)
    el.loop = false
    el.preload = 'auto'
    el.volume = 0
    el.addEventListener('error', () => {
      files[k].ok = false
      if (sec[k].els[i] === el) sec[k].els[i] = null
    })
    sec[k].els[i] = el
    el.play().catch(() => {}) // se il browser la blocca si riprova al giro dopo
  }

  function stepSection(k, dt) {
    const s = sec[k]
    const target = want === k ? 1 : 0
    const rate = 1 / Math.max(0.2, want === 'off' ? params.fadeOutSeconds : params.crossfade)
    if (s.level < target) s.level = Math.min(target, s.level + rate * dt)
    else if (s.level > target) s.level = Math.max(target, s.level - rate * dt)

    if (want === k && files[k].ok === null) check(k)
    // si parte quando la sezione e' voluta, il file c'e' e la pagina e' stata toccata
    if (want === k && !s.running && files[k].ok && activated()) {
      s.cur = 0
      s.fading = false
      launch(k, 0)
      s.running = true
    }
    if (!s.running) return
    const a = s.els[s.cur]
    const nx = 1 - s.cur
    // fine del ciclo: parte l'altro elemento dall'inizio e i due si dissolvono
    if (a && !s.fading && ((!a.paused && a.duration > 0 && a.currentTime >= a.duration - params.loopFade) || a.ended)) {
      launch(k, nx)
      s.fading = true
      s.fp = 0
    }
    // il browser aveva bloccato la partenza (nessun tocco ancora): si riprova
    if (a && a.paused && !a.ended && target === 1) a.play().catch(() => {})
    if (s.fading) {
      s.fp = Math.min(1, s.fp + dt / Math.max(0.2, params.loopFade))
      if (s.fp >= 1) {
        if (a) {
          a.pause()
          a.removeAttribute('src')
        }
        s.els[s.cur] = null
        s.cur = nx
        s.fading = false
        s.fp = 0
      }
    }
    // guadagni di ciclo (potenza costante: radice del guadagno lineare)
    const gain = [0, 0]
    if (s.fading) {
      gain[s.cur] = Math.sqrt(1 - s.fp)
      gain[nx] = Math.sqrt(s.fp)
    } else gain[s.cur] = 1
    const vol = s.level * params.volume * duck
    for (const i of [0, 1]) {
      const el = s.els[i]
      if (el) el.volume = Math.min(1, Math.max(0, vol * gain[i]))
    }
    // silenzio totale: si ferma davvero (la prossima volta la sezione riparte dall'inizio)
    if (s.level <= 0.0005 && target === 0) {
      for (const el of s.els) el && !el.paused && el.pause()
      s.running = false
      s.fading = false
    }
  }

  function step() {
    if (disposed) return
    const now = performance.now()
    const dt = Math.min(0.25, (now - last) / 1000)
    last = now
    const duckTarget = ducked ? Math.min(1, params.duckVolume / Math.max(0.001, params.volume)) : 1
    duck += (duckTarget - duck) * (1 - Math.exp(-dt / Math.max(0.05, params.duckSeconds / 3)))
    for (const k of KEYS) stepSection(k, dt)
  }

  function ensureTimer() {
    if (timer || disposed) return
    last = performance.now()
    timer = setInterval(step, TICK_MS)
    if (!activated() && !offGesture) {
      const on = () => step()
      window.addEventListener('pointerdown', on)
      window.addEventListener('keydown', on)
      offGesture = () => {
        window.removeEventListener('pointerdown', on)
        window.removeEventListener('keydown', on)
      }
    }
  }

  function scene(k) {
    if (disposed) return
    want = KEYS.includes(k) ? k : 'off'
    if (want !== 'off') {
      check(want)
      ensureTimer()
    }
  }
  // a fine sessione: le sezioni tornano all'inizio per la sessione successiva
  function reset() {
    want = 'off'
    for (const k of KEYS) {
      const s = sec[k]
      s.level = 0
      s.running = false
      s.fading = false
      s.cur = 0
      for (const el of s.els) el?.pause()
    }
  }
  const setDucked = (v) => (ducked = !!v)

  function addToPane(pane) {
    const f = pane.addFolder({ title: 'Musica', expanded: false })
    f.addBinding(params, 'volume', { label: 'Volume', min: 0, max: 0.5, step: 0.01 })
    f.addBinding(params, 'duckVolume', { label: 'Volume con la voce', min: 0, max: 0.3, step: 0.01 })
    f.addBinding(params, 'crossfade', { label: 'Dissolvenza (s)', min: 0.5, max: 10, step: 0.5 })
    for (const k of KEYS) f.addButton({ title: `${k}: ${musica.sections[k].nome}` }).on('click', () => scene(k))
    f.addButton({ title: 'Spegni' }).on('click', () => scene('off'))
    return f
  }

  function dispose() {
    disposed = true
    clearInterval(timer)
    timer = 0
    offGesture?.()
    for (const k of KEYS) {
      for (let i = 0; i < 2; i++) {
        sec[k].els[i]?.pause()
        sec[k].els[i] = null
      }
    }
  }

  const state = () => ({
    want,
    duck: +duck.toFixed(2),
    files: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, v.ok])),
    sections: Object.fromEntries(
      KEYS.map((k) => [
        k,
        {
          level: +sec[k].level.toFixed(2),
          running: sec[k].running,
          cur: sec[k].cur,
          fading: sec[k].fading,
          t: sec[k].els.map((e) => (e ? +e.currentTime.toFixed(1) : null)),
          vol: sec[k].els.map((e) => (e ? +e.volume.toFixed(3) : null)),
        },
      ])
    ),
  })

  // (solo prove) sposta l'elemento corrente della sezione k a t secondi, per provare il ciclo senza aspettare
  const seek = (k, t) => {
    const el = sec[k]?.els[sec[k].cur]
    if (el) el.currentTime = t
  }

  return { params, scene, reset, setDucked, addToPane, dispose, state, seek }
}
