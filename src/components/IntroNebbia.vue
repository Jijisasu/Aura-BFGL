<script setup>
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import QRCode from 'qrcode'
import { createFogIntro } from '../fogIntro.js'

// Display: la nebbia e' guidata dal livello del microfono inviato dal telefono ({t:"mic", level}).
const props = defineProps({ net: Object, code: String })
const emit = defineEmits(['done', 'skip'])

const stage = ref(null)
const paneHost = ref(null)
const qr = ref('')
const dissolving = ref(false)
const joinUrl = `${location.origin}/c/${props.code}`
const peer = props.net.peer
const everPaired = ref(false) // per distinguire "in attesa" da "telefono disconnesso"
watch(peer, (v) => v && (everPaired.value = true), { immediate: true })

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
let pane = null
let micRaf = 0
let finished = false
let lastMicAt = 0
let offMic = null

function pump() {
  micRaf = requestAnimationFrame(pump)
  // se il telefono non invia piu' dati il livello torna a zero
  const fresh = performance.now() - lastMicAt < 600 && peer.value
  if (!fresh) readout.level = 0
  fogIntro?.setMicLevel(readout.level)
}

// Nebbia sparita: libera Three.js e avvisa il telefono
function cleanup() {
  if (finished) return
  finished = true
  cancelAnimationFrame(micRaf)
  offMic?.()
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
  pane.addButton({ title: 'Salta alla stanza' }).on('click', () => emit('skip'))
  const f = pane.addFolder({ title: 'Telefono finto' })
  f.addButton({ title: 'Apri telefono finto' }).on('click', () => {
    window.open(`/c/${props.code}?debug`, '_blank')
  })
}

onMounted(() => {
  QRCode.toDataURL(joinUrl, { margin: 1, width: 360, color: { dark: '#2f3943', light: '#ffffff' } }).then(
    (url) => (qr.value = url)
  )
  fogIntro = createFogIntro(stage.value, params, {
    onCleared() {
      cleanup()
      emit('done')
    },
  })
  offMic = props.net.on('mic', (m) => {
    const v = Number(m.level)
    readout.level = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0
    lastMicAt = performance.now()
  })
  pump()
  if (debug) setupPane()
})

onBeforeUnmount(cleanup)
</script>

<template>
  <div class="intro">
    <div ref="stage" class="stage"></div>

    <!-- Nessun telefono: QR e codice -->
    <div v-if="!peer && !dissolving" class="card">
      <img v-if="qr" :src="qr" alt="QR code" width="180" height="180" />
      <div class="code">{{ code }}</div>
      <p>Inquadra con il telefono</p>
      <small v-if="everPaired" role="status">Telefono disconnesso</small>
    </div>

    <p v-else-if="!dissolving" class="hint">Soffia nel telefono</p>

    <div v-if="debug" ref="paneHost" class="pane"></div>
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
  font-size: clamp(18px, 3vw, 28px);
  letter-spacing: 0.04em;
  color: #5c6773;
  pointer-events: none;
}
.card {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  padding: 16px 20px 14px;
  text-align: center;
  color: #3d4752;
  background: rgba(255, 255, 255, 0.82);
  border-radius: 16px;
  box-shadow: 0 6px 30px rgba(40, 50, 60, 0.15);
}
.card img {
  display: block;
  margin: 0 auto;
  border-radius: 8px;
}
.code {
  margin-top: 8px;
  font-size: 28px;
  font-weight: 600;
  letter-spacing: 0.3em;
  padding-left: 0.3em;
}
.card p {
  margin: 4px 0 0;
  font-size: 15px;
}
.card small {
  display: block;
  margin-top: 6px;
  font-size: 12px;
  color: #8a5a44;
}
.pane {
  position: absolute;
  top: calc(env(safe-area-inset-top) + 8px);
  right: 8px;
  width: min(300px, calc(100vw - 16px));
}
</style>