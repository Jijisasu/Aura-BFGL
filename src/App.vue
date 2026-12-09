<script setup>
import { onMounted, onBeforeUnmount, ref } from 'vue'
import { Pane } from 'tweakpane'
import { createTitano } from './titano.js'
import { startMic } from './mic.js'

const stage = ref(null)
const paneHost = ref(null)
const meterFill = ref(null)
const meterMark = ref(null)

const micState = ref('idle') // idle | starting | active | skipped
const message = ref('')
const showStart = ref(true)

const params = {
  threshold: 0.7,
  force: 1.0,
  count: 320,
  opacity: 0.3,
  returnSpeed: 0.4,
  rotSpeed: 0.6,
}

let titano = null
let mic = null
let pane = null
let micRaf = 0

function pump() {
  micRaf = requestAnimationFrame(pump)
  if (mic && titano) titano.setMicLevel(mic.read())
}

async function activateMic() {
  if (micState.value === 'starting') return
  micState.value = 'starting'
  message.value = ''
  try {
    // startMic crea/riattiva l'AudioContext in modo sincrono dentro il gesto (iOS Safari)
    mic = await startMic()
    micState.value = 'active'
    showStart.value = false
    pump()
  } catch (e) {
    micState.value = 'idle'
    message.value = e.message || 'Impossibile attivare il microfono.'
  }
}

function skipMic() {
  micState.value = 'skipped'
  showStart.value = false
}

function onKey(e) {
  if (e.code === 'Space' && !e.repeat) {
    e.preventDefault()
    titano?.setHold(e.type === 'keydown')
  }
}

onMounted(() => {
  titano = createTitano(stage.value, params, {
    onFrame({ level, threshold }) {
      if (meterFill.value) {
        meterFill.value.style.width = Math.min(100, level * 100).toFixed(1) + '%'
        meterFill.value.classList.toggle('over', level > threshold)
      }
      if (meterMark.value) meterMark.value.style.left = Math.min(100, threshold * 100).toFixed(1) + '%'
    },
  })

  const mobile = window.innerWidth < 700
  pane = new Pane({ container: paneHost.value, title: 'Impostazioni', expanded: !mobile })
  pane.addBinding(params, 'threshold', { label: 'Sensibilità soffio (soglia)', min: 0.05, max: 0.98, step: 0.01 })
  pane.addBinding(params, 'force', { label: 'Forza del soffio', min: 0.2, max: 3, step: 0.05 })
  pane.addBinding(params, 'count', { label: 'Densità nebbia', min: 40, max: 420, step: 5 })
  pane.addBinding(params, 'opacity', { label: 'Opacità nebbia', min: 0.05, max: 0.6, step: 0.01 })
  pane.addBinding(params, 'returnSpeed', { label: 'Velocità di ritorno', min: 0.05, max: 2, step: 0.05 })
  pane.addBinding(params, 'rotSpeed', { label: 'Velocità rotazione', min: 0, max: 5, step: 0.1 })
  pane.addButton({ title: 'Simula soffio' }).on('click', () => titano.gust(1800))

  window.addEventListener('keydown', onKey)
  window.addEventListener('keyup', onKey)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(micRaf)
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('keyup', onKey)
  pane?.dispose()
  mic?.stop()
  titano?.dispose()
})
</script>

<template>
  <div class="root">
    <div ref="stage" class="stage"></div>

    <header class="head">
      <h1>Titano nella nebbia</h1>
      <p>Soffia nel microfono per diradare la nebbia</p>
    </header>

    <div ref="paneHost" class="pane"></div>

    <div class="meter" aria-label="Volume del microfono">
      <span class="meter-label">Soffio</span>
      <div class="meter-bar">
        <div ref="meterFill" class="meter-fill"></div>
        <div ref="meterMark" class="meter-mark" title="Soglia"></div>
      </div>
    </div>

    <button
      class="hold"
      @pointerdown.prevent="titano?.setHold(true)"
      @pointerup="titano?.setHold(false)"
      @pointerleave="titano?.setHold(false)"
      @pointercancel="titano?.setHold(false)"
    >
      Tieni premuto per soffiare
    </button>

    <div v-if="showStart" class="start">
      <button class="start-btn" :disabled="micState === 'starting'" @click="activateMic">
        {{ micState === 'starting' ? 'Attivazione in corso…' : 'Tocca per attivare il microfono' }}
      </button>
      <p v-if="message" class="error" role="alert">{{ message }}</p>
      <button class="skip" @click="skipMic">Continua senza microfono</button>
    </div>
  </div>
</template>

<style scoped>
.root {
  position: fixed;
  inset: 0;
  overflow: hidden;
  color: #26323d;
}
.stage {
  position: absolute;
  inset: 0;
}
.head {
  position: absolute;
  top: calc(env(safe-area-inset-top) + 12px);
  left: 14px;
  right: 60px;
  pointer-events: none;
  text-shadow: 0 1px 6px rgba(255, 255, 255, 0.8);
}
.head h1 {
  margin: 0;
  font-size: clamp(18px, 4.5vw, 28px);
  font-weight: 650;
}
.head p {
  margin: 2px 0 0;
  font-size: 13px;
  opacity: 0.75;
}
.pane {
  position: absolute;
  top: calc(env(safe-area-inset-top) + 8px);
  right: 8px;
  width: min(300px, calc(100vw - 16px));
}
.meter {
  position: absolute;
  left: 14px;
  right: 14px;
  bottom: calc(env(safe-area-inset-bottom) + 64px);
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 320px;
  font-size: 12px;
  pointer-events: none;
}
.meter-bar {
  position: relative;
  flex: 1;
  height: 8px;
  border-radius: 4px;
  background: rgba(38, 50, 61, 0.2);
  overflow: visible;
}
.meter-fill {
  height: 100%;
  width: 0;
  border-radius: 4px;
  background: #5b8bb5;
}
.meter-fill.over {
  background: #e08a3c;
}
.meter-mark {
  position: absolute;
  top: -3px;
  width: 2px;
  height: 14px;
  background: #26323d;
}
.hold {
  position: absolute;
  left: 14px;
  bottom: calc(env(safe-area-inset-bottom) + 14px);
  padding: 12px 18px;
  font-size: 14px;
  border: 0;
  border-radius: 999px;
  background: rgba(38, 50, 61, 0.85);
  color: #fff;
  touch-action: none;
  cursor: pointer;
}
.hold:active {
  background: #e08a3c;
}
.start {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  padding: 24px;
  background: rgba(205, 217, 227, 0.35);
  backdrop-filter: blur(2px);
  text-align: center;
}
.start-btn {
  padding: 22px 30px;
  max-width: 90vw;
  font-size: clamp(18px, 5vw, 26px);
  font-weight: 650;
  color: #fff;
  background: #2f5f8a;
  border: 0;
  border-radius: 20px;
  box-shadow: 0 10px 30px rgba(30, 60, 90, 0.35);
  cursor: pointer;
}
.start-btn:disabled {
  opacity: 0.7;
}
.error {
  margin: 0;
  max-width: 420px;
  padding: 10px 14px;
  font-size: 15px;
  color: #7a1f1f;
  background: rgba(255, 255, 255, 0.85);
  border-radius: 10px;
}
.skip {
  padding: 8px 14px;
  font-size: 14px;
  color: #26323d;
  background: transparent;
  border: 0;
  text-decoration: underline;
  cursor: pointer;
}
</style>
