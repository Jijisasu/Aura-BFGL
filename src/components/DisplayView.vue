<script setup>
import { onBeforeUnmount } from 'vue'
import Stadio1 from './Stadio1.vue'
import { connect, randomCode, normalizeCode } from '../net.js'

// Il codice stanza resta nella sessione: un reload mantiene la stessa stanza
let code = normalizeCode(sessionStorage.getItem('roomCode'))
if (code.length !== 4) {
  code = randomCode()
  sessionStorage.setItem('roomCode', code)
}

const net = connect(code, 'display')
onBeforeUnmount(() => net.close())
</script>

<template>
  <Stadio1 :net="net" :code="code" />
</template>
