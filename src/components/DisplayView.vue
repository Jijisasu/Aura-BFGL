<script setup>
import { ref, watch, onBeforeUnmount } from 'vue'
import IntroNebbia from './IntroNebbia.vue'
import Benvenuto from './Benvenuto.vue'
import AulaIntro from './AulaIntro.vue'
import { connect, randomCode, normalizeCode } from '../net.js'

// Il codice stanza resta nella sessione: un reload mantiene la stessa stanza
let code = normalizeCode(sessionStorage.getItem('roomCode'))
if (code.length !== 4) {
  code = randomCode()
  sessionStorage.setItem('roomCode', code)
}

const net = connect(code, 'display')
const query = new URLSearchParams(location.search)
// ?debug&scena=aula parte direttamente nell'aula
const startInAula = query.has('debug') && query.get('scena') === 'aula'
const view = ref(startInAula ? 'aula' : 'intro') // intro | benvenuto | aula
const BENVENUTO_MS = 2500
let benvenutoTimer = 0

function enterAula() {
  clearTimeout(benvenutoTimer)
  view.value = 'aula'
  net.send({ t: 'phase', phase: 'aula' })
  net.send({ t: 'hint', text: 'Guarda lo schermo' })
}

function onDone() {
  view.value = 'benvenuto'
  net.send({ t: 'phase', phase: 'benvenuto' })
  net.send({ t: 'vibrate', pattern: [80, 40, 80] })
  net.send({ t: 'hint', text: 'Guarda lo schermo' })
  benvenutoTimer = setTimeout(enterAula, BENVENUTO_MS)
}

// Quando (ri)compare un telefono, allinealo alla fase corrente
watch(net.peer, (connected) => {
  if (!connected) return
  if (view.value === 'aula') {
    net.send({ t: 'phase', phase: 'aula' })
    net.send({ t: 'hint', text: 'Guarda lo schermo' })
  } else if (view.value === 'benvenuto') {
    net.send({ t: 'phase', phase: 'benvenuto' })
    net.send({ t: 'hint', text: 'Guarda lo schermo' })
  } else {
    net.send({ t: 'phase', phase: 'intro' })
    net.send({ t: 'hint', text: 'Soffia nel microfono' })
  }
})

onBeforeUnmount(() => {
  clearTimeout(benvenutoTimer)
  net.close()
})
</script>

<template>
  <Transition name="fade" mode="out-in">
    <IntroNebbia v-if="view === 'intro'" :net="net" :code="code" @done="onDone" @skip="enterAula" />
    <Benvenuto v-else-if="view === 'benvenuto'" />
    <AulaIntro v-else />
  </Transition>
</template>
