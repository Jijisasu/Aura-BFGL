<script setup>
import { ref, onBeforeUnmount } from 'vue'
import Stadio1 from './Stadio1.vue'
import Stadio2 from './Stadio2.vue'
import { connect, randomCode, normalizeCode } from '../net.js'
import { aulaConfig } from '../aula/config.js'

// Il codice stanza resta nella sessione: un reload mantiene la stessa stanza
let code = normalizeCode(sessionStorage.getItem('roomCode'))
if (code.length !== 4) {
  code = randomCode()
  sessionStorage.setItem('roomCode', code)
}

const net = connect(code, 'display')
onBeforeUnmount(() => net.close())

// Macchina a stati degli stadi: 1 -> 2. Stadio1 emette 'done' quando la nebbia e' fitta e pronta al cambio;
// lo stadio 2 parte coperto da un velo opaco dello stesso colore, quindi il cambio non si vede.
// ?debug&stadio=2 parte direttamente dallo stadio 2; ?debug&stadio=3 dalla terza stanza (notte);
// ?debug&stadio=4 dalla terza stanza, saltando la ricerca delle suore (avvicinamento a Santa Chiara).
const query = new URLSearchParams(location.search)
const dbgStage = query.has('debug') ? query.get('stadio') : null
const stage = ref(dbgStage === '2' || dbgStage === '3' || dbgStage === '4' ? 2 : 1)
const direct3 = dbgStage === '3' || dbgStage === '4'
const direct4 = dbgStage === '4'
const stopAt = ref(aulaConfig.stopFraction)

function onDone(info) {
  if (typeof info?.stopAt === 'number') stopAt.value = info.stopAt
  stage.value = 2
}
</script>

<template>
  <Stadio1 v-if="stage === 1" :net="net" :code="code" @done="onDone" />
  <Stadio2 v-else :net="net" :code="code" :stop-at="stopAt" :direct3="direct3" :direct4="direct4" />
</template>
