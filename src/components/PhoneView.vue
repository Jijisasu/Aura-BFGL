<script setup>
import { ref, computed, onBeforeUnmount } from 'vue'
import { connect } from '../net.js'
import { startMic } from '../mic.js'

const props = defineProps({ code: String })

const debug = new URLSearchParams(window.location.search).has('debug')
const net = connect(props.code, 'phone')
const { status, peer } = net

const started = ref(false)
const starting = ref(false)
const error = ref('')
const hint = ref('Soffia per andare avanti')
const phase = ref('stadio1') // stadio1 | fine-stadio1
const progress = ref(0) // avanzamento 0..1 inviato dal display
let fake = false // debug: senza microfono
const fakeLevel = ref(0)
const shownLevel = ref(0)

let mic = null
let timer = 0
const SEND_MS = 50 // ~20 messaggi/s

const conn = computed(() => {
  if (status.value !== 'open') return { ok: false, text: 'Connessione in corso...' }
  if (!peer.value) return { ok: false, text: 'In attesa dello schermo...' }
  return { ok: true, text: 'Connesso' }
})

function tick() {
  let level = 0
  if (mic) level = mic.read()
  else if (debug) level = fakeLevel.value
  shownLevel.value = level
  net.send({ t: 'mic', level: Math.round(level * 1000) / 1000 })
}

function startSending() {
  if (!timer) timer = setInterval(tick, SEND_MS)
}

function stopAll() {
  clearInterval(timer)
  timer = 0
  mic?.stop()
  mic = null
  shownLevel.value = 0
}

// Gesto dell'utente: startMic crea/riattiva l'AudioContext in modo sincrono qui dentro
async function onStart() {
  if (starting.value || started.value) return
  starting.value = true
  error.value = ''
  try {
    mic = await startMic()
    if (phase.value === 'fine-stadio1') return stopAll()
    started.value = true
    startSending()
  } catch (e) {
    error.value = e.message || 'Microfono non disponibile.'
  } finally {
    starting.value = false
  }
}

// Debug: senza microfono, invia il livello dello slider
function startFake() {
  fake = true
  started.value = true
  startSending()
}

net.on('hint', (m) => {
  if (typeof m.text === 'string') hint.value = m.text
})
net.on('vibrate', (m) => {
  try {
    navigator.vibrate?.(m.pattern ?? 100)
  } catch {}
})
net.on('progress', (m) => {
  const v = Number(m.value)
  if (Number.isFinite(v)) progress.value = Math.min(1, Math.max(0, v))
})
net.on('phase', (m) => {
  phase.value = m.phase
  if (m.phase === 'fine-stadio1') stopAll()
  else if (m.phase === 'stadio1' && started.value && !timer) {
    // lo stadio e' ripartito: il microfono vero chiede un nuovo tocco, quello finto riparte da solo
    if (fake) startSending()
    else started.value = false
  }
})

onBeforeUnmount(() => {
  stopAll()
  net.close()
})
</script>

<template>
  <main class="phone">
    <div class="status" :class="{ ok: conn.ok }">
      <span class="dot"></span>{{ conn.text }}
    </div>

    <div v-if="phase === 'stadio1'" class="progress" aria-hidden="true"><i :style="{ width: progress * 100 + '%' }"></i></div>

    <template v-if="phase === 'fine-stadio1'">
      <p class="big">{{ hint }}</p>
    </template>

    <template v-else-if="!started">
      <button class="start" type="button" :disabled="starting || !conn.ok" @click="onStart">
        Tocca per iniziare
      </button>
      <p v-if="!conn.ok" class="note">Aspetta la connessione con lo schermo.</p>
      <p v-if="error" class="err" role="alert">{{ error }}</p>
      <button v-if="debug" class="fake" type="button" @click="startFake">Avvia senza microfono</button>
    </template>

    <template v-else>
      <p class="big">{{ hint }}</p>
      <div class="meter" aria-hidden="true"><i :style="{ width: shownLevel * 100 + '%' }"></i></div>
    </template>

    <label v-if="debug" class="slider">
      livello finto: {{ fakeLevel.toFixed(2) }}
      <input v-model.number="fakeLevel" type="range" min="0" max="1" step="0.01" />
    </label>
  </main>
</template>

<style scoped>
.phone {
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 24px;
  padding: calc(env(safe-area-inset-top) + 24px) 24px calc(env(safe-area-inset-bottom) + 24px);
  color: #2f3943;
  text-align: center;
}
.status {
  position: absolute;
  top: calc(env(safe-area-inset-top) + 14px);
  left: 0;
  right: 0;
  font-size: 13px;
  color: #8a5a44;
}
.status.ok {
  color: #4a7a5c;
}
.dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  margin-right: 6px;
  border-radius: 50%;
  background: currentColor;
}
.start {
  width: min(86vw, 360px);
  padding: 36px 16px;
  font-size: 26px;
  color: #fff;
  background: #3d4752;
  border: 0;
  border-radius: 28px;
}
.start:disabled {
  opacity: 0.45;
}
.big {
  margin: 0;
  font-size: clamp(28px, 9vw, 48px);
  font-weight: 300;
  line-height: 1.2;
}
.note {
  margin: 0;
  font-size: 14px;
  color: #6b7784;
}
.err {
  margin: 0;
  max-width: 320px;
  font-size: 15px;
  color: #a0402e;
}
.progress {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 4px;
  background: rgba(61, 71, 82, 0.12);
}
.progress i {
  display: block;
  height: 100%;
  background: #4a7a5c;
  transition: width 0.25s linear;
}
.meter {
  width: min(70vw, 280px);
  height: 6px;
  overflow: hidden;
  background: rgba(61, 71, 82, 0.15);
  border-radius: 3px;
}
.meter i {
  display: block;
  height: 100%;
  background: #3d4752;
}
.fake {
  font-size: 14px;
  padding: 8px 16px;
  border-radius: 999px;
  border: 1px solid rgba(61, 71, 82, 0.35);
  background: rgba(255, 255, 255, 0.7);
}
.slider {
  position: absolute;
  bottom: calc(env(safe-area-inset-bottom) + 20px);
  width: min(80vw, 320px);
  font-size: 13px;
  color: #5c6773;
}
.slider input {
  width: 100%;
}
</style>
