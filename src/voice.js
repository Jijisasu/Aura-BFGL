// Voci e sottotitoli sul DISPLAY. Il telefono riproduce l'audio; il display lo comanda e disegna i sottotitoli con un
// proprio orologio. Messaggi:
//   display -> telefono: {t:'play', id} (parte subito, tutta la clip)  e  {t:'stop'}
//                        {t:'play', id, from, to, n} = SOLO un tratto della clip, da `from` a `to` secondi (stadio 1: una riga
//                        per volta, guidata dal soffio); `n` e' un numero progressivo che il telefono rimanda indietro
//   telefono -> display: {t:'audio-started', id, late[, n]} (late = secondi di ritardo, p.es. file ancora in decodifica)
//                        {t:'audio-ended', id[, n]} (fine naturale)
//                        {t:'salta'} (pulsante "Salta" del telefono, UNICO: ferma la clip che suona come se fosse finita; i popup
//                        delle suore li completa Stadio3; in attesa dello swipe (stadio 2, fase A) Stadio2 salta alla fase B)
//   display -> telefono: {t:'skippable', on, kind} (on = c'e' qualcosa da saltare: kind 'voce' = una clip suona, 'popup' = una
//                        suora sta scrivendo il testo, 'fase' = si aspetta lo swipe e si puo' saltare alla fase B; il telefono
//                        mostra o nasconde "Salta"). Si invia solo quando cambia (lo
//                        spegnimento con 150 ms di ritardo, per non far lampeggiare il pulsante tra un tratto e l'altro) e a ogni
//                        (ri)connessione del telefono.
// L'orologio dei sottotitoli parte quando il display invia 'play' e si corregge con `late`. Una clip (o un tratto) si
// considera finita alla sua fine + 0,3 s anche se il telefono non risponde: il display non resta mai bloccato.
// In ?debug il pannello puo' far suonare le clip anche sul display (HTMLAudioElement, anche per i tratti).
import { reactive, watch } from 'vue'
import { vociById, subtitleOffset, subtitleHold } from './content/voci.js'

const END_GRACE = 0.3 // s oltre la durata prima di dare la clip per finita
const TICK_MS = 50
const SEG_LEAD = 0.15 // s di respiro prima dell'inizio della riga (ma mai dentro la riga precedente)
const SEG_TAIL = 0.25 // s dopo la fine della riga

// Tratto audio della riga i di una clip: dalla fine della riga precedente (o un po' prima dell'inizio di questa) fino alla
// fine di questa + una piccola coda, cosi' le pause tra le righe restano naturali.
export function segmentSpan(clip, i) {
  const l = clip.lines[i]
  const prev = i > 0 ? clip.lines[i - 1].t1 : 0
  const from = Math.max(0, Math.min(l.t0, Math.max(prev, l.t0 - SEG_LEAD)))
  const to = Math.min(clip.duration, l.t1 + SEG_TAIL)
  return { from, to }
}

export function createVoice(net, { debug = false } = {}) {
  // `params`: valori modificabili dal pannello debug (oggetto semplice, non reattivo)
  const params = { localAudio: true, offset: subtitleOffset } // audio dalle casse del PC (serve un clic sulla pagina)
  const screenOn = () => params.localAudio && (navigator.userActivation ? navigator.userActivation.hasBeenActive : true)
  // `state`: cio' che mostra il componente Subtitles
  const state = reactive({ id: null, line: null })
  let cur = null // { id, clip, t0, late, resolve, el, lineIdx, from, to, n, seg, elTimer }
  let timer = 0
  let key = 0
  let seq = 0 // numero progressivo dei tratti (play con from/to)
  let extraSkippable = false // altro da saltare oltre alle clip (popup delle suore che si scrivono, attesa dello swipe)
  let extraKind = 'popup'
  let sentSkip = { on: false, kind: '' }
  let skipTimer = 0

  // aggiorna il telefono su cosa si puo' saltare
  function syncSkippable(force = false) {
    clearTimeout(skipTimer)
    skipTimer = 0
    const kind = cur ? 'voce' : extraSkippable ? extraKind : ''
    const on = kind !== ''
    if (!force && on === sentSkip.on && kind === sentSkip.kind) return
    if (!on && sentSkip.on && !force) {
      // spegnimento ritardato: se nel frattempo riparte qualcosa non si invia nulla
      skipTimer = setTimeout(() => {
        skipTimer = 0
        const k2 = cur ? 'voce' : extraSkippable ? extraKind : ''
        if (k2 === '') {
          sentSkip = { on: false, kind: '' }
          net.send({ t: 'skippable', on: false, kind: '' })
        } else syncSkippable()
      }, 150)
      return
    }
    sentSkip = { on, kind }
    net.send({ t: 'skippable', on, kind })
  }

  // posizione nella clip (s): per un tratto parte da `from`
  // con l'audio dalle casse del PC (cur.local) l'orologio e' quello del file che suona davvero: finche' non parte resta fermo
  const clock = () => {
    if (cur.local) return cur.el && cur.elStarted ? cur.el.currentTime : cur.from
    return cur.from + (performance.now() - cur.t0) / 1000 - cur.late
  }

  function setLine(line) {
    if (!line) {
      state.line = null
      return
    }
    state.line = { key: ++key, speaker: line.speaker, text: line.text }
  }

  function close(completed, { sendStop = false } = {}) {
    const c = cur
    if (!c) return
    cur = null
    clearInterval(timer)
    timer = 0
    state.id = null
    setLine(null)
    clearTimeout(c.elTimer)
    if (c.el) {
      c.el.pause()
      c.el.src = ''
    }
    if (sendStop) net.send({ t: 'stop' })
    syncSkippable()
    c.resolve(completed)
  }

  function tick() {
    if (!cur) return
    // il file del PC non parte entro 4 s: si torna all'orologio del telefono
    if (cur.local && !cur.elStarted && performance.now() - cur.t0 > 4000) {
      cur.local = false
      cur.t0 = performance.now()
    }
    const t = clock()
    if (t >= cur.to + (cur.local ? 0 : END_GRACE)) return close(true, { sendStop: true })
    const tt = t - params.offset
    let idx = -1
    const hold = cur.clip.hold
    for (let i = 0; i < cur.clip.lines.length; i++) {
      if (cur.seg >= 0 && i !== cur.seg) continue // tratto: si mostra solo la sua riga
      const l = cur.clip.lines[i]
      if (tt >= l.t0 && tt <= l.t1 + hold) idx = i
    }
    if (idx !== cur.lineIdx) {
      cur.lineIdx = idx
      setLine(idx >= 0 ? { speaker: cur.clip.speaker, text: cur.clip.lines[idx].text } : null)
    }
  }

  // Avvia una clip (o un suo tratto: seg = indice della riga, -1 = tutta). Risolve true a fine clip (audio-ended, o fine +
  // 0,3 s, o skip) e false se viene fermata con stop().
  // endAt (solo clip intere): fine anticipata in secondi (per tagliare il silenzio in coda, p.es. l'intro dello stadio 1)
  function start(id, seg, endAt) {
    const clip = vociById[id]
    if (!clip || (seg >= 0 && !clip.lines[seg])) return Promise.resolve(true)
    if (cur) close(false, { sendStop: false }) // la nuova 'play' ferma comunque quella del telefono
    const trimmed = seg < 0 && Number.isFinite(endAt) && endAt < clip.duration - 0.2
    const span = seg >= 0 ? segmentSpan(clip, seg) : { from: 0, to: trimmed ? endAt : clip.duration }
    return new Promise((resolve) => {
      const n = seg >= 0 || trimmed ? ++seq : undefined
      cur = { id, clip: { ...clip, hold: subtitleHold }, t0: performance.now(), late: 0, resolve, el: null, lineIdx: -2, from: span.from, to: span.to, n, seg, elTimer: 0 }
      state.id = id
      syncSkippable()
      if (seg >= 0 || trimmed) {
        const r = (x) => Math.round(x * 1000) / 1000
        net.send({ t: 'play', id, from: r(span.from), to: r(span.to), n, muted: screenOn() })
      } else net.send({ t: 'play', id, muted: screenOn() })
      if (screenOn()) {
        try {
          const el = new Audio('/audio/' + clip.file)
          const c = cur
          c.el = el
          c.local = true // la fine la decide questo file, non il telefono (muto)
          const fallback = () => {
            // il PC non riesce a suonare: torna all'orologio del telefono
            if (cur !== c || !c.local) return
            c.local = false
            c.t0 = performance.now()
          }
          el.addEventListener('playing', () => { if (cur === c) c.elStarted = true })
          el.addEventListener('ended', () => { if (cur === c) close(true, { sendStop: true }) })
          el.addEventListener('error', fallback)
          const go = () => {
            if (cur !== c) return
            if (span.from > 0) el.currentTime = span.from
            el.play().catch(fallback)
          }
          if (span.from > 0) el.addEventListener('loadedmetadata', go, { once: true })
          else go()
        } catch {}
      }
      timer = setInterval(tick, TICK_MS)
      tick()
    })
  }
  const play = (id, endAt) => start(id, -1, endAt)
  const playSegment = (id, lineIdx) => start(id, lineIdx)

  // ferma la clip (e il telefono): chi aspettava riceve false
  function stop() {
    if (cur) close(false, { sendStop: true })
    else net.send({ t: 'stop' })
  }

  // debug: salta alla fine della clip (come se fosse finita)
  function skip() {
    if (cur) close(true, { sendStop: true })
  }

  // un'altra fonte di "cose da saltare" (i popup delle suore): Stadio3 la accende mentre un testo si sta scrivendo
  function setExtraSkippable(on, kind = 'popup') {
    on = !!on
    if (on === extraSkippable && (!on || kind === extraKind)) return
    extraSkippable = on
    if (on) extraKind = kind
    syncSkippable()
  }

  const stopPeerWatch = watch(net.peer, (v) => v && syncSkippable(true))

  const offs = [
    net.on('salta', () => {
      if (cur) skip() // come se la clip fosse finita: chi aspettava prosegue (intro -> L1, tratto -> il prossimo, ecc.)
    }),
    net.on('audio-started', (m) => {
      if (!cur || cur.local || m.id !== cur.id || m.n !== cur.n) return
      const late = Number(m.late)
      if (Number.isFinite(late) && late >= 0 && late < 60) cur.late = late
    }),
    net.on('audio-ended', (m) => {
      if (cur && !cur.local && m.id === cur.id && m.n === cur.n) close(true)
    }),
  ]

  function dispose() {
    close(false, { sendStop: true })
    clearTimeout(skipTimer)
    stopPeerWatch()
    offs.forEach((off) => off())
  }

  // debug: pannello Tweakpane
  function addToPane(pane) {
    const f = pane.addFolder({ title: 'Voci' })
    f.addBinding(params, 'localAudio', { label: 'Audio dalle casse del PC' })
    f.addBinding(params, 'offset', { label: 'Offset sottotitoli (s)', min: -2, max: 2, step: 0.05 })
    f.addButton({ title: 'Salta la voce' }).on('click', skip)
    return f
  }

  return {
    state,
    params,
    play,
    playSegment,
    stop,
    skip,
    setExtraSkippable,
    dispose,
    addToPane,
    get playing() {
      return cur?.id ?? null
    },
    // secondi che mancano alla fine della clip che suona (null se non suona nulla)
    get remaining() {
      return cur ? cur.to - clock() : null
    },
  }
}
