<script setup>
import { onMounted, onBeforeUnmount, ref } from 'vue'
import { createFogIntro } from '../fogIntro.js'
import { startMic } from '../mic.js'

const emit = defineEmits(['done'])

const stage = ref(null)
const paneHost = ref(null)

// idle -> starting -> active | failed ; dissolving quando la nebbia sta svanendo
const micState = ref('idle')
const message = ref('')
const dissolving = ref(false)

const params = {
  threshold: 0.7,
  force: 1.0,
  count: 320,
  opacity: 0.35,
  returnSpeed: 0.4,
}

const debug = new URLSearchParams(window.location.search).has('debug')
const readout = { level: 0 }

let fogIntro = null
let mic = null
let pane = null
let micRaf = 0
let finished = false

function pump() {
  micRaf = requestAnimationFrame(pump)
  if (mic && fogIntro) {
    readout.level = mic.read()
    fogIntro.setMicLevel(readout.level)
  }
}

// Il primo tocco avvia il microfono (serve un gesto dell'utente, soprattutto su iOS)
async function onTap() {
  if (micState.value !== 'idle' || dissolving.value) return
  micState.value = 'starting'
  try {
    // startMic crea/riattiva l'AudioContext in modo sincrono dentro il gesto
    mic = await startMic()
    if (finished) return mic.stop()
    micState.value = 'active'
    pump()
  } catch (e) {
    micState.value = 'failed'
    message.value = e.message || 'Microfono non disponibile.'
  }
}

// Avvia la dissolvenza (anche senza microfono)
function enterAnyway() {
  fogIntro?.dissolve()
  dissolving.value = true
}

// Nebbia sparita: libera microfono e Three.js, poi passa al Benvenuto
function cleanup() {
  if (finished) return
  finished = true
  cancelAnimationFrame(micRaf)
  mic?.stop()
  mic = null
  pane?.dispose()
  pane = null
  fogIntro?.dispose()
  fogIntro = null
}

async function setupPane() {
  const { Pane } = await import('tweakpane') // caricato solo in modalita' debug
  if (finished) return
  pane = new Pane({ container: paneHost.value, title: 'Debug' })
  pane.addBinding(params, 'threshold', { label: 'Soglia', min: 0.05, max: 0.98, step: 0.01 })
  pane.addBinding(params, 'force', { label: 'Forza', min: 0.2, max: 3, step: 0.05 })
  pane.addBinding(params, 'returnSpeed', { label: 'Vel. ritorno', min: 0.05, max: 2, step: 0.05 })
  pane.addBinding(params, 'count', { label: 'Densita nebbia', min: 40, max: 420, step: 5 })
  pane.addBinding(params, 'opacity', { label: 'Opacita nebbia', min: 0.05, max: 0.6, step: 0.01 })
  pane.addBinding(readout, 'level', { label: 'Livello', readonly: true, view: 'graph', min: 0, max: 1, interval: 100 })
  pane.addButton({ title: 'Simula soffio' }).on('click', () => fogIntro?.gust(1800))
}

onMounted(() => {
  fogIntro = createFogIntro(stage.value, params, {
    onCleared() {
      cleanup()
      emit('done')
    },
  })
  if (debug) setupPane()
})

onBeforeUnmount(cleanup)
</script>

<template>
  <div class="intro" @click="onTap">
    <div ref="stage" class="stage"></div>

    <p v-if="!dissolving && micState !== 'failed'" class="hint">
      {{ micState === 'active' ? 'Soffia per entrare' : 'Tocca e poi soffia per entrare' }}
    </p>

    <!-- Microfono negato/non disponibile: ingresso alternativo -->
    <div v-if="micState === 'failed' && !dissolving" class="fallback" @click.stop>
      <p role="alert">{{ message }}</p>
      <button type="button" @click="enterAnyway">Entra comunque</button>
    </div>

    <div v-if="debug" ref="paneHost" class="pane" @click.stop></div>
  </div>
</template>

<style scoped>
.intro {
  position: fixed;
  inset: 0;
  overflow: hidden;
}
.stage {
  position: absolute;
  inset: 0;
}
.hint {
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  margin: 0;
  transform: translateY(-50%);
  text-align: center;
  font-size: clamp(15px, 4vw, 20px);
  letter-spacing: 0.04em;
  color: #5c6773;
  pointer-events: none;
}
.fallback {
  position: absolute;
  left: 50%;
  bottom: calc(env(safe-area-inset-bottom) + 28px);
  transform: translateX(-50%);
  width: max-content;
  max-width: calc(100vw - 32px);
  text-align: center;
  color: #5c6773;
  font-size: 14px;
}
.fallback p {
  margin: 0 0 8px;
}
.fallback button {
  padding: 8px 18px;
  font-size: 14px;
  color: #3d4752;
  background: rgba(255, 255, 255, 0.7);
  border: 1px solid rgba(61, 71, 82, 0.35);
  border-radius: 999px;
  cursor: pointer;
}
.pane {
  position: absolute;
  top: calc(env(safe-area-inset-top) + 8px);
  right: 8px;
  width: min(300px, calc(100vw - 16px));
}
</style>
