<script setup>
import { onMounted, onBeforeUnmount, ref } from 'vue'
import { createAulaScene } from '../aula/scene.js'
import { aulaConfig } from '../aula/config.js'
import { paragraphs, timing } from '../content/intro.js'

// Introduzione nell'Aula Magna (display): la camera avanza nel corridoio mentre si leggono i paragrafi.
// Un solo orologio guida testo e camera: la camera si ferma quando finisce l'ultimo paragrafo.

const debug = new URLSearchParams(window.location.search).has('debug')
const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

const stage = ref(null)
const slide = ref(null)
const paneHost = ref(null)
const text = ref('')

// parametri modificabili dal pannello debug
const params = { hold: timing.hold, fade: timing.fade, stop: aulaConfig.stopFraction }

const ease = (x) => x * x * (3 - 2 * x)

let sched = null
function schedule() {
  const fade = reduce ? Math.min(params.fade, 0.4) : params.fade
  const hold = params.hold
  const slot = 2 * fade + hold
  const n = paragraphs.length
  const total = timing.leadIn + n * slot + Math.max(0, n - 1) * timing.gap
  return { fade, hold, slot, total }
}

let scene = null
let pane = null
let raf = 0
let last = 0
let elapsed = 0
let running = false
let shown = -2
let unmounted = false

function restart() {
  sched = schedule()
  elapsed = 0
  shown = -2
  text.value = ''
  if (slide.value) slide.value.style.opacity = '0'
}

function frame(now) {
  raf = requestAnimationFrame(frame)
  const dt = Math.min(0.1, (now - last) / 1000) // se la scheda e' in background l'orologio si ferma
  last = now
  if (!scene || !running) return
  elapsed += dt
  const { fade, hold, slot, total } = sched

  // quale paragrafo e con quale opacita'
  let idx = -1
  let op = 0
  const t = elapsed - timing.leadIn
  if (t >= 0) {
    const i = Math.min(paragraphs.length - 1, Math.floor(t / (slot + timing.gap)))
    const local = t - i * (slot + timing.gap)
    if (local <= slot) {
      idx = i
      op = local < fade ? ease(local / fade) : local > fade + hold ? ease(1 - (local - fade - hold) / fade) : 1
    }
  }
  if (idx !== shown) {
    shown = idx
    if (idx >= 0) text.value = paragraphs[idx]
  }
  if (slide.value) {
    slide.value.style.opacity = String(op)
    slide.value.style.transform = reduce ? '' : `translateY(${((1 - op) * 10).toFixed(2)}px)`
  }

  scene.update(dt, now / 1000, Math.min(1, elapsed / total), params.stop)
}

async function setupPane() {
  const { Pane } = await import('tweakpane') // solo in modalita' debug
  if (unmounted) return
  pane = new Pane({ container: paneHost.value, title: 'Debug' })
  const f = pane.addFolder({ title: 'Aula' })
  f.addBinding(params, 'hold', { label: 'Durata paragrafo (s)', min: 1, max: 20, step: 0.5 }).on(
    'change',
    (ev) => ev.last && restart()
  )
  f.addBinding(params, 'fade', { label: 'Durata fade (s)', min: 0.2, max: 3, step: 0.1 }).on(
    'change',
    (ev) => ev.last && restart()
  )
  f.addBinding(params, 'stop', { label: 'Punto di arresto', min: 0, max: 1, step: 0.01 })
  f.addButton({ title: 'Ricomincia introduzione' }).on('click', restart)
}

onMounted(() => {
  scene = createAulaScene(stage.value, { reduceMotion: reduce })
  restart()
  last = performance.now()
  raf = requestAnimationFrame(frame)
  scene.ready.then(() => {
    if (!unmounted) running = true
  })
  if (debug) setupPane()
})

onBeforeUnmount(() => {
  unmounted = true
  cancelAnimationFrame(raf)
  pane?.dispose()
  pane = null
  scene?.dispose()
  scene = null
})
</script>

<template>
  <div class="aula">
    <div ref="stage" class="stage"></div>
    <div class="center">
      <div ref="slide" class="slide" aria-live="polite">
        <p>{{ text }}</p>
      </div>
    </div>
    <div v-if="debug" ref="paneHost" class="pane"></div>
  </div>
</template>

<style scoped>
.aula {
  position: fixed;
  inset: 0;
  overflow: hidden;
  background: #1a1410;
}
.stage {
  position: absolute;
  inset: 0;
}
.center {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  pointer-events: none;
}
.slide {
  position: relative;
  max-width: 38rem;
  opacity: 0;
  text-align: center;
  will-change: opacity, transform;
}
/* velo scuro morbido dietro al testo per la leggibilita' */
.slide::before {
  content: '';
  position: absolute;
  inset: -4rem -5rem;
  z-index: -1;
  background: radial-gradient(ellipse at center, rgba(14, 10, 7, 0.62) 0%, rgba(14, 10, 7, 0.4) 45%, rgba(14, 10, 7, 0) 72%);
}
.slide p {
  margin: 0;
  font-family: Georgia, 'Iowan Old Style', 'Palatino Linotype', 'Times New Roman', serif;
  font-size: clamp(1.15rem, 2.1vw, 1.7rem);
  line-height: 1.6;
  letter-spacing: 0.01em;
  color: #f7f0e4;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.7), 0 0 24px rgba(0, 0, 0, 0.55);
}
.pane {
  position: absolute;
  top: calc(env(safe-area-inset-top) + 8px);
  right: 8px;
  width: min(300px, calc(100vw - 16px));
}
</style>
