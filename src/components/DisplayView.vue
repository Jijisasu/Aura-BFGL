<script setup>
import { ref, watch, onBeforeUnmount } from 'vue'
import IntroNebbia from './IntroNebbia.vue'
import Benvenuto from './Benvenuto.vue'
import { connect, randomCode, normalizeCode } from '../net.js'

// Il codice stanza resta nella sessione: un reload mantiene la stessa stanza
let code = normalizeCode(sessionStorage.getItem('roomCode'))
if (code.length !== 4) {
  code = randomCode()
  sessionStorage.setItem('roomCode', code)
}

const net = connect(code, 'display')
const view = ref('intro') // intro | benvenuto

function onDone() {
  view.value = 'benvenuto'
  net.send({ t: 'phase', phase: 'benvenuto' })
  net.send({ t: 'vibrate', pattern: [80, 40, 80] })
  net.send({ t: 'hint', text: 'Guarda lo schermo' })
}

// Quando (ri)compare un telefono, allinealo alla fase corrente
watch(net.peer, (connected) => {
  if (!connected) return
  if (view.value === 'benvenuto') {
    net.send({ t: 'phase', phase: 'benvenuto' })
    net.send({ t: 'hint', text: 'Guarda lo schermo' })
  } else {
    net.send({ t: 'phase', phase: 'intro' })
    net.send({ t: 'hint', text: 'Soffia nel microfono' })
  }
})

onBeforeUnmount(() => net.close())
</script>

<template>
  <Transition name="fade" mode="out-in">
    <IntroNebbia v-if="view === 'intro'" :net="net" :code="code" @done="onDone" />
    <Benvenuto v-else />
  </Transition>
</template>
