// Riproduzione delle voci sul TELEFONO (Web Audio: AudioBufferSourceNode -> GainNode -> uscita). Usa lo stesso AudioContext
// creato dentro il gesto INIZIA per il microfono, cosi' funziona anche su iOS Safari e su Android Chrome.
// Le clip si scaricano e decodificano in ordine di esperienza (intro per prima) appena si preme INIZIA.
// Comandi del display: {t:'play', id} (parte subito; se non e' ancora decodificata parte appena pronta) e {t:'stop'}.
// {t:'play', id, from, to, n}: suona solo il tratto da `from` a `to` secondi (source.start(0, from, to - from)); `n` viene rimandato
// indietro nelle risposte, cosi' il display distingue un tratto dal successivo.
// Risposte: {t:'audio-started', id, late[, n]} (late = secondi tra 'play' e l'avvio) e {t:'audio-ended', id[, n]} a fine naturale.
// Se una clip non si carica non si risponde nulla: il display va avanti con il suo orologio.
import { voci, vociById } from './content/voci.js'

const ORDER = ['intro', 'livello1-a', 'livello1-b', 'livello2', 'suora-1', 'suora-2', 'suora-3', 'livello3', 'santa-chiara', 'chiusura']
const FADE = 0.03 // s di dissolvenza quando si ferma una clip (niente "click")

export function createPhoneAudio(net, hooks = {}) {
  let ctx = null
  let started = false // download e decodifica avviati
  let finishing = false // fine sessione: chiudere il contesto quando la clip in corso finisce
  let current = null // { id, src, gain }
  let pending = null // { id, t0 }: 'play' arrivato ma clip non ancora pronta
  let wakeFn = null
  const buffers = new Map() // id -> AudioBuffer
  const loading = new Map() // id -> Promise<AudioBuffer | null>

  const round = (x) => Math.round(x * 1000) / 1000

  // decodeAudioData con la forma a callback: l'unica che funziona anche sulle versioni vecchie di Safari
  const decode = (buf) => new Promise((res, rej) => ctx.decodeAudioData(buf, res, rej))

  function load(id) {
    if (buffers.has(id)) return Promise.resolve(buffers.get(id))
    if (loading.has(id)) return loading.get(id)
    const clip = vociById[id]
    if (!clip || !ctx) return Promise.resolve(null)
    const p = (async () => {
      try {
        const r = await fetch('/audio/' + clip.file)
        if (!r.ok) throw new Error('HTTP ' + r.status)
        const ab = await r.arrayBuffer()
        const b = await decode(ab)
        buffers.set(id, b)
        return b
      } catch (e) {
        console.warn('[audio] clip non caricata:', id, e?.message || e)
        return null
      } finally {
        loading.delete(id)
      }
    })()
    loading.set(id, p)
    return p
  }

  async function preloadAll() {
    for (const id of ORDER) {
      if (!ctx) return
      await load(id)
    }
    for (const c of voci) await load(c.id) // eventuali clip fuori dall'elenco
  }

  // Da chiamare appena c'e' un AudioContext (creato nel gesto INIZIA).
  function attach(newCtx) {
    if (ctx && ctx !== newCtx && !current) ctx.close?.()
    ctx = newCtx
    finishing = false
    // sblocco: un suono vuoto dentro (o subito dopo) il gesto
    try {
      ctx.resume?.()
      const s = ctx.createBufferSource()
      s.buffer = ctx.createBuffer(1, 1, 22050)
      s.connect(ctx.destination)
      s.start(0)
    } catch {}
    // se il contesto viene sospeso (iOS dopo una telefonata, blocco schermo) si riattiva al prossimo tocco
    if (wakeFn) window.removeEventListener('pointerdown', wakeFn)
    wakeFn = () => {
      if (ctx && ctx.state !== 'running') ctx.resume?.()
    }
    ctx.onstatechange = wakeFn
    window.addEventListener('pointerdown', wakeFn, { passive: true })
    if (!started) {
      started = true
      preloadAll()
    }
  }

  function fadeStop(c) {
    try {
      c.src.onended = null
      const now = ctx.currentTime
      c.gain.gain.cancelScheduledValues(now)
      c.gain.gain.setValueAtTime(c.gain.gain.value, now)
      c.gain.gain.linearRampToValueAtTime(0, now + FADE)
      c.src.stop(now + FADE + 0.01)
    } catch {}
  }

  function stop() {
    pending = null
    if (!current) return
    const c = current
    current = null
    fadeStop(c)
    hooks.onEnd?.(c.id, false)
    if (finishing) closeCtx()
  }

  function closeCtx() {
    if (ctx) ctx.close?.()
    ctx = null
  }

  async function play(id, from, to, n, muted = false) {
    if (!vociById[id] || !ctx) return
    stop()
    const req = { id, t0: performance.now() }
    pending = req
    const buf = buffers.get(id) || (await load(id))
    if (pending !== req || !buf || !ctx) return
    pending = null
    try {
      if (ctx.state !== 'running') ctx.resume?.()
      const src = ctx.createBufferSource()
      const gain = ctx.createGain()
      src.buffer = buf
      if (muted) gain.gain.value = 0 // l'audio esce dalle casse del PC
      src.connect(gain)
      gain.connect(ctx.destination)
      const c = { id, src, gain }
      const extra = n === undefined ? {} : { n }
      src.onended = () => {
        if (current !== c) return
        current = null
        hooks.onEnd?.(id, true)
        net.send({ t: 'audio-ended', id, ...extra })
        if (finishing) closeCtx()
      }
      current = c
      // tratto: from/to validi dentro la clip; altrimenti tutta la clip
      const f0 = Number.isFinite(from) ? Math.min(Math.max(0, from), Math.max(0, buf.duration - 0.05)) : 0
      const f1 = Number.isFinite(to) ? Math.min(buf.duration, to) : buf.duration
      if (Number.isFinite(from) && Number.isFinite(to)) src.start(0, f0, Math.max(0.05, f1 - f0))
      else src.start()
      hooks.onStart?.(id)
      net.send({ t: 'audio-started', id, late: round((performance.now() - req.t0) / 1000), ...extra })
    } catch (e) {
      console.warn('[audio] riproduzione non riuscita:', id, e?.message || e)
    }
  }

  // Fine sessione: ferma tutto il resto, ma lascia finire la clip in corso e poi chiude il contesto
  function finish() {
    finishing = true
    pending = null
    if (!current) closeCtx()
  }

  function dispose() {
    if (wakeFn) window.removeEventListener('pointerdown', wakeFn)
    wakeFn = null
    pending = null
    if (current) {
      const c = current
      current = null
      fadeStop(c)
    }
    closeCtx()
  }

  // riattiva il contesto se il telefono l'ha sospeso (schermo spento, app in secondo piano)
  function resume() {
    if (ctx && ctx.state !== 'running') ctx.resume?.()
  }

  return {
    attach,
    resume,
    play,
    stop,
    finish,
    dispose,
    get playing() {
      return current?.id ?? null
    },
  }
}
