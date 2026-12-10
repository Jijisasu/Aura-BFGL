// Voci e sottotitoli sul DISPLAY. Il telefono riproduce l'audio; il display lo comanda e disegna i sottotitoli con un
// proprio orologio. Messaggi:
//   display -> telefono: {t:'play', id} (parte subito)  e  {t:'stop'}
//   telefono -> display: {t:'audio-started', id, late} (late = secondi di ritardo, p.es. file ancora in decodifica)
//                        {t:'audio-ended', id} (fine naturale)
// L'orologio dei sottotitoli parte quando il display invia 'play' e si corregge con `late`. Una clip si considera
// finita a fine clip + 0,3 s anche se il telefono non risponde: il display non resta mai bloccato.
// In ?debug il pannello puo' far suonare le clip anche sul display (HTMLAudioElement).
import { reactive } from 'vue'
import { vociById, subtitleOffset, subtitleHold } from './content/voci.js'

const END_GRACE = 0.3 // s oltre la durata prima di dare la clip per finita
const TICK_MS = 50

export function createVoice(net, { debug = false } = {}) {
  // `params`: valori modificabili dal pannello debug (oggetto semplice, non reattivo)
  const params = { localAudio: debug, offset: subtitleOffset }
  // `state`: cio' che mostra il componente Subtitles
  const state = reactive({ id: null, line: null })
  let cur = null // { id, clip, t0, late, resolve, el, lineIdx }
  let timer = 0
  let key = 0

  const clock = () => (performance.now() - cur.t0) / 1000 - cur.late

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
    if (c.el) {
      c.el.pause()
      c.el.src = ''
    }
    if (sendStop) net.send({ t: 'stop' })
    c.resolve(completed)
  }

  function tick() {
    if (!cur) return
    const t = clock()
    if (t >= cur.clip.duration + END_GRACE) return close(true, { sendStop: true })
    const tt = t - params.offset
    let idx = -1
    const hold = cur.clip.hold
    for (let i = 0; i < cur.clip.lines.length; i++) {
      const l = cur.clip.lines[i]
      if (tt >= l.t0 && tt <= l.t1 + hold) idx = i
    }
    if (idx !== cur.lineIdx) {
      cur.lineIdx = idx
      setLine(idx >= 0 ? { speaker: cur.clip.speaker, text: cur.clip.lines[idx].text } : null)
    }
  }

  // Avvia una clip. Risolve true a fine clip (audio-ended, o durata + 0,3 s, o skip) e false se viene fermata con stop().
  function play(id) {
    const clip = vociById[id]
    if (!clip) return Promise.resolve(true)
    if (cur) close(false, { sendStop: false }) // la nuova 'play' ferma comunque quella del telefono
    return new Promise((resolve) => {
      cur = { id, clip: { ...clip, hold: subtitleHold }, t0: performance.now(), late: 0, resolve, el: null, lineIdx: -2 }
      state.id = id
      net.send({ t: 'play', id })
      if (params.localAudio) {
        try {
          const el = new Audio('/audio/' + clip.file)
          cur.el = el
          el.play().catch(() => {})
        } catch {}
      }
      timer = setInterval(tick, TICK_MS)
      tick()
    })
  }

  // ferma la clip (e il telefono): chi aspettava riceve false
  function stop() {
    if (cur) close(false, { sendStop: true })
    else net.send({ t: 'stop' })
  }

  // debug: salta alla fine della clip (come se fosse finita)
  function skip() {
    if (cur) close(true, { sendStop: true })
  }

  const offs = [
    net.on('audio-started', (m) => {
      if (!cur || m.id !== cur.id) return
      const late = Number(m.late)
      if (Number.isFinite(late) && late >= 0 && late < 60) cur.late = late
    }),
    net.on('audio-ended', (m) => {
      if (cur && m.id === cur.id) close(true)
    }),
  ]

  function dispose() {
    close(false, { sendStop: true })
    offs.forEach((off) => off())
  }

  // debug: pannello Tweakpane
  function addToPane(pane) {
    const f = pane.addFolder({ title: 'Voci' })
    f.addBinding(params, 'localAudio', { label: 'Audio anche sullo schermo' })
    f.addBinding(params, 'offset', { label: 'Offset sottotitoli (s)', min: -2, max: 2, step: 0.05 })
    f.addButton({ title: 'Salta la voce' }).on('click', skip)
    return f
  }

  return {
    state,
    params,
    play,
    stop,
    skip,
    dispose,
    addToPane,
    get playing() {
      return cur?.id ?? null
    },
  }
}
