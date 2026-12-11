// Musica di sottofondo sul DISPLAY (casse del PC). Due tracce in loop, in public/audio/musica/:
//   fase1-2.mp3  traccia A: introduzione + stadio 1 + stadio 2
//   fase3.mp3    traccia B: stadio 3 + finale
// I file li aggiunge l'utente (vedi public/audio/musica/LEGGIMI.txt): se mancano non succede nulla (nessun errore in console).
//   - volume bassissimo (params.volume, 0,12) e ancora piu' basso mentre suona una voce (params.duckVolume, 0,06), con
//     dissolvenze morbide: la musica non copre mai le voci
//   - A -> B: dissolvenza incrociata di params.crossfade (4 s). Al bianco finale la musica sfuma e si ferma; la sessione
//     successiva riparte da A
//   - come le voci sul display, parte solo se la pagina ha ricevuto almeno un clic/tasto (navigator.userActivation)
//
//   scene('A' | 'B' | 'off')   traccia desiderata ('off' = silenzio, con dissolvenza di fadeOutSeconds)
//   setDucked(bool)            voce in corso: abbassa il volume
//   addToPane(pane)            cartella "Musica" nel pannello Tweakpane
//   dispose()
const TRACKS = { A: '/audio/musica/fase1-2.mp3', B: '/audio/musica/fase3.mp3' }
const TICK_MS = 50

export function createMusic() {
  const params = {
    volume: 0.12, // volume normale
    duckVolume: 0.06, // volume mentre parla una voce
    crossfade: 4, // s per passare da una traccia all'altra (e per l'entrata)
    fadeOutSeconds: 5, // s per spegnere la musica al bianco finale
    duckSeconds: 0.6, // s per abbassare / rialzare il volume intorno alle voci
  }
  // stato per traccia: el = elemento audio (null finche' non si sa se il file esiste), ok = file presente, level 0..1
  const tr = {
    A: { el: null, ok: null, checking: false, level: 0 },
    B: { el: null, ok: null, checking: false, level: 0 },
  }
  let want = 'off'
  let ducked = false
  let duck = 1 // fattore 1 (normale) .. duckVolume/volume
  let timer = 0
  let last = performance.now()
  let disposed = false
  let offGesture = null

  const activated = () => (navigator.userActivation ? navigator.userActivation.hasBeenActive : true)

  // il file esiste davvero? (HEAD: il server di sviluppo risponde a un file mancante con index.html, quindi si guarda anche il tipo)
  async function check(k) {
    const t = tr[k]
    if (t.ok !== null || t.checking) return
    t.checking = true
    try {
      const r = await fetch(TRACKS[k], { method: 'HEAD', cache: 'no-cache' })
      const type = r.headers.get('content-type') || ''
      t.ok = r.ok && !type.includes('text/html')
    } catch {
      t.ok = false
    }
    t.checking = false
  }

  function ensureEl(k) {
    const t = tr[k]
    if (t.el || !t.ok) return t.el
    const el = new Audio(TRACKS[k])
    el.loop = true
    el.preload = 'auto'
    el.volume = 0
    el.addEventListener('error', () => {
      t.ok = false
      t.el = null
    })
    t.el = el
    return el
  }

  function step() {
    if (disposed) return
    const now = performance.now()
    const dt = Math.min(0.25, (now - last) / 1000)
    last = now
    // fattore di abbassamento verso le voci (esponenziale, ~duckSeconds)
    const duckTarget = ducked ? Math.min(1, params.duckVolume / Math.max(0.001, params.volume)) : 1
    duck += (duckTarget - duck) * (1 - Math.exp(-dt / Math.max(0.05, params.duckSeconds / 3)))
    for (const k of ['A', 'B']) {
      const t = tr[k]
      const target = want === k ? 1 : 0
      const rate = 1 / Math.max(0.2, want === 'off' ? params.fadeOutSeconds : params.crossfade)
      if (t.level < target) t.level = Math.min(target, t.level + rate * dt)
      else if (t.level > target) t.level = Math.max(target, t.level - rate * dt)
      if (want === k && t.ok === null) check(k)
      if (want === k && t.ok && activated()) {
        const el = ensureEl(k)
        if (el && el.paused) el.play().catch(() => {}) // se il browser la blocca si riprova al giro dopo
      }
      const el = t.el
      if (el) {
        el.volume = Math.min(1, Math.max(0, t.level * params.volume * duck))
        if (t.level <= 0.0005 && target === 0 && !el.paused) el.pause() // silenzio totale: si ferma davvero
      }
    }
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
    want = k === 'A' || k === 'B' ? k : 'off'
    if (want !== 'off') {
      check(want)
      ensureTimer()
    }
  }
  // a fine sessione ("off"): la dissolvenza dura fadeOutSeconds, poi le tracce tornano all'inizio per la sessione successiva
  function reset() {
    want = 'off'
    for (const k of ['A', 'B']) {
      const t = tr[k]
      t.level = 0
      if (t.el) {
        t.el.pause()
        try {
          t.el.currentTime = 0
        } catch {}
      }
    }
  }
  const setDucked = (v) => (ducked = !!v)

  function addToPane(pane) {
    const f = pane.addFolder({ title: 'Musica', expanded: false })
    f.addBinding(params, 'volume', { label: 'Volume', min: 0, max: 0.5, step: 0.01 })
    f.addBinding(params, 'duckVolume', { label: 'Volume con la voce', min: 0, max: 0.3, step: 0.01 })
    f.addBinding(params, 'crossfade', { label: 'Dissolvenza (s)', min: 0.5, max: 10, step: 0.5 })
    f.addButton({ title: 'Traccia A' }).on('click', () => scene('A'))
    f.addButton({ title: 'Traccia B' }).on('click', () => scene('B'))
    f.addButton({ title: 'Spegni' }).on('click', () => scene('off'))
    return f
  }

  function dispose() {
    disposed = true
    clearInterval(timer)
    timer = 0
    offGesture?.()
    for (const k of ['A', 'B']) {
      tr[k].el?.pause()
      tr[k].el = null
    }
  }

  return { params, scene, reset, setDucked, addToPane, dispose }
}
