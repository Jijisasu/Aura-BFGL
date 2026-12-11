<script setup>
import { ref, shallowRef, watch, onBeforeUnmount } from 'vue'
import Stadio1 from './Stadio1.vue'
import Stadio2 from './Stadio2.vue'
import Subtitles from './Subtitles.vue'
import { createVoice } from '../voice.js'
import { createMusic } from '../music.js'
import { connect, randomCode, normalizeCode } from '../net.js'
import { aulaConfig } from '../aula/config.js'

// Il codice stanza resta nella sessione: un reload mantiene la stessa stanza
let initialCode = normalizeCode(sessionStorage.getItem('roomCode'))
if (initialCode.length !== 4) {
  initialCode = randomCode()
  sessionStorage.setItem('roomCode', initialCode)
}

// codice e connessione sono riassegnati a ogni reset (FASE 05): un nuovo visitatore scansiona un nuovo QR
const code = ref(initialCode)
const net = shallowRef(connect(initialCode, 'display'))
// Voci e sottotitoli: un solo controllore per connessione (src/voice.js), condiviso da tutti gli stadi e dal componente Subtitles
const voice = shallowRef(createVoice(net.value, { debug: new URLSearchParams(location.search).has('debug') }))
// Musica di sottofondo (src/music.js): una sola per tutta la durata della pagina, sempre sotto le voci
const music = createMusic()
watch(() => voice.value.state.id, (id) => music.setDucked(id !== null), { immediate: true })
// la sezione A (introduzione + stadio 1) parte quando il telefono preme INIZIA (la rete cambia a ogni reset: si riaggancia)
let offInizia = null
watch(
  net,
  (n) => {
    offInizia?.()
    offInizia = n.on('inizia', () => music.scene('A'))
  },
  { immediate: true }
)
onBeforeUnmount(() => {
  offInizia?.()
  music.dispose()
  voice.value.dispose()
  net.value.close()
})

// Macchina a stati degli stadi: 1 -> 2 -> (reset) -> 1. Stadio1 emette 'done' quando la nebbia e' fitta e pronta al cambio;
// lo stadio 2 parte coperto da un velo opaco dello stesso colore, quindi il cambio non si vede.
// Lo stadio 2 monta lo stadio 3 ed emette 'fine' a risalita luminosa finita: 'reset' riporta alla FASE 01.
// ?debug&stadio=2 parte direttamente dallo stadio 2; ?debug&stadio=3 dalla terza stanza (notte);
// ?debug&stadio=4 e' un alias di ?debug&stadio=3.
const query = new URLSearchParams(location.search)
const dbgStage = query.has('debug') ? query.get('stadio') : null
const stage = ref(dbgStage === '2' || dbgStage === '3' || dbgStage === '4' ? 2 : 1)
const direct3 = ref(dbgStage === '3' || dbgStage === '4')
const stopAt = ref(aulaConfig.stopFraction)
const runKey = ref(0) // cambia a ogni reset: rimonta tutto da zero
// debug: senza INIZIA (?debug&scena=aula o ?debug&stadio=2) la musica parte subito
if (query.has('debug') && (query.get('scena') === 'aula' || dbgStage === '2')) music.scene(dbgStage === '2' ? 'B' : 'A')
if (query.has('debug')) window.__music = music // solo prove
function onMusica(k) {
  music.scene(k)
}

function onDone(info) {
  if (typeof info?.stopAt === 'number') stopAt.value = info.stopAt
  stage.value = 2
  music.scene('B') // stadio 2: seconda sezione di Spiegel im Spiegel
}

// Reset dell'installazione: il telefono ha gia' ricevuto phase 'fine' (e si e' disconnesso). Si chiude la vecchia
// stanza, si genera un nuovo codice (salvato in sessionStorage), ci si riconnette e si torna alla FASE 01.
function onFine() {
  music.reset() // la musica e' gia' sfumata al bianco: si riparte dalla sezione A con la sessione successiva
  voice.value.dispose()
  net.value.close()
  const next = randomCode()
  sessionStorage.setItem('roomCode', next)
  code.value = next
  net.value = connect(next, 'display')
  voice.value = createVoice(net.value, { debug: new URLSearchParams(location.search).has('debug') })
  direct3.value = false
  stopAt.value = aulaConfig.stopFraction
  stage.value = 1
  runKey.value++
}
</script>

<template>
  <div :key="runKey" class="wrap" :class="{ fade: runKey > 0 }">
    <Stadio1 v-if="stage === 1" :net="net" :code="code" :voice="voice" :music="music" @done="onDone" />
    <Stadio2 v-else :net="net" :code="code" :voice="voice" :music="music" :stop-at="stopAt" :direct3="direct3" @fine="onFine" @musica="onMusica" />
    <!-- nello stadio 1 le righe del narratore sono testi fluttuanti (FloatingLines dentro Stadio1) -->
    <Subtitles v-if="stage !== 1" :voice="voice" />
  </div>
</template>

<style scoped>
.wrap {
  position: fixed;
  inset: 0;
}
/* dopo il reset la FASE 01 appare dal bianco */
.wrap.fade {
  animation: dalbianco 2s ease-out;
}
@keyframes dalbianco {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
</style>
