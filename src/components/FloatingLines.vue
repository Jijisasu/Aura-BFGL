<script setup>
import { reactive, watch, onBeforeUnmount } from 'vue'

// Testi fluttuanti del primo stadio (intro + Livello 01): al posto dei sottotitoli in basso, ogni riga del narratore compare
// come un testo serif sparso nella scena, con dissolvenza in entrata, deriva lenta e dissolvenza in uscita. Le ultime due
// righe restano un po' piu' a lungo, molto tenui ("fantasmi"). I tempi sono quelli dei sottotitoli: si segue voice.state.line
// (src/voice.js), quindi non c'e' nessun orologio nuovo.
const props = defineProps({ voice: Object })

const GHOSTS = 2 // righe precedenti che restano tenui
const GHOST_LIFE = 7000 // ms prima che anche un fantasma sparisca
const OUT_MS = 1800 // durata della dissolvenza finale (deve coincidere con la transizione CSS)
const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

// stato: 'enter' (appena creato, invisibile) -> 'in' (riga in corso) -> 'ghost' (tenue) -> 'out' (sparisce) -> rimossa
const items = reactive([])
let seq = 0
const timers = new Set()
const later = (fn, ms) => {
  const t = setTimeout(() => {
    timers.delete(t)
    fn()
  }, ms)
  timers.add(t)
}

// Posizione (in % dello schermo) lontana dai testi presenti, dai bordi, dal badge in alto a sinistra e dalla barra a sinistra:
// tra 24 candidati a caso si prende quello piu' distante dal piu' vicino (distanze in pixel, non in percentuale).
function pickPos() {
  const W = window.innerWidth || 1280
  const H = window.innerHeight || 720
  let best = null
  let bestD = -1
  for (let i = 0; i < 24; i++) {
    const x = 0.26 + Math.random() * 0.5
    const y = 0.22 + Math.random() * 0.56
    if (x < 0.34 && y < 0.3) continue // sotto il badge del livello
    let d = Infinity
    for (const it of items) if (it.state !== 'out') d = Math.min(d, Math.hypot((it.x - x) * W, (it.y - y) * H * 1.35))
    if (d > bestD) {
      bestD = d
      best = { x, y }
    }
  }
  return best || { x: 0.5, y: 0.5 }
}

function remove(it) {
  const i = items.indexOf(it)
  if (i >= 0) items.splice(i, 1)
}
function fadeOut(it) {
  if (it.state === 'out') return
  it.state = 'out'
  later(() => remove(it), OUT_MS + 100)
}
// la riga in corso diventa tenue; i fantasmi in eccesso (i piu' vecchi) spariscono
function demote() {
  for (const it of items) {
    if (it.state !== 'in' && it.state !== 'enter') continue
    it.state = 'ghost'
    later(() => {
      if (it.state === 'ghost') fadeOut(it)
    }, GHOST_LIFE)
  }
  const ghosts = items.filter((it) => it.state === 'ghost')
  for (let i = 0; i < ghosts.length - GHOSTS; i++) fadeOut(ghosts[i])
}

function add(text) {
  const pos = pickPos()
  const it = reactive({
    id: ++seq,
    text,
    state: 'enter',
    x: pos.x,
    y: pos.y,
    dx: (Math.random() * 2 - 1) * 34,
    dy: -10 - Math.random() * 26, // deriva verso l'alto
    rot: (Math.random() * 2 - 1) * 1.6,
    dur: 16 + Math.random() * 8,
  })
  items.push(it)
  // un frame dopo parte la dissolvenza in entrata
  requestAnimationFrame(() => requestAnimationFrame(() => it.state === 'enter' && (it.state = 'in')))
}

watch(
  () => props.voice.state.line?.key ?? null,
  (key) => {
    demote()
    const line = props.voice.state.line
    if (key !== null && line) add(line.text)
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  timers.forEach(clearTimeout)
  timers.clear()
})
</script>

<template>
  <div class="ft" aria-live="polite">
    <div
      v-for="it in items"
      :key="it.id"
      class="ft-item"
      :class="'s-' + it.state"
      :style="{ left: it.x * 100 + '%', top: it.y * 100 + '%' }"
    >
      <p
        :class="{ still: reduce }"
        :style="{ '--dx': it.dx + 'px', '--dy': it.dy + 'px', '--rot': it.rot + 'deg', '--dur': it.dur + 's' }"
      >
        {{ it.text }}
      </p>
    </div>
  </div>
</template>

<style scoped>
.ft {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
  z-index: 20;
}
.ft-item {
  position: absolute;
  width: max-content;
  max-width: min(26rem, 36vw);
  transform: translate(-50%, -50%);
  opacity: 0;
  transition: opacity 1.6s ease-in-out;
}
.s-in {
  opacity: 1;
}
.s-ghost {
  opacity: 0.26;
  transition-duration: 2.2s;
}
.s-out {
  opacity: 0;
  transition-duration: 1.8s;
}
p {
  margin: 0;
  text-align: center;
  font-family: var(--font-serif);
  font-size: clamp(1.35rem, 2.6vw, 2.3rem);
  line-height: 1.35;
  letter-spacing: 0.01em;
  color: #1d262e;
  /* alone chiaro: si legge sia sulla nebbia sia sulle superfici scure della stanza */
  text-shadow: 0 0 14px rgba(236, 241, 247, 0.95), 0 0 30px rgba(236, 241, 247, 0.7), 0 1px 2px rgba(236, 241, 247, 0.9);
  text-wrap: balance;
  animation: ft-drift var(--dur) ease-in-out infinite alternate;
  will-change: transform;
}
p.still {
  animation: none;
}
@keyframes ft-drift {
  from {
    transform: translate(0, 0) rotate(0deg);
  }
  to {
    transform: translate(var(--dx), var(--dy)) rotate(var(--rot));
  }
}
</style>
