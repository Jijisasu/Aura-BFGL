<script setup>
import DisplayView from './components/DisplayView.vue'
import PhoneView from './components/PhoneView.vue'
import PhoneCode from './components/PhoneCode.vue'
import { normalizeCode } from './net.js'

// Routing minimale senza vue-router:
//   /          -> display (nebbia)
//   /c         -> inserimento manuale del codice
//   /c/CODICE  -> telefono (controller)
const path = location.pathname.replace(/\/+$/, '')
const m = path.match(/^\/c(?:\/([^/]+))?$/)
const route = m ? 'phone' : 'display'
const code = m && m[1] ? normalizeCode(decodeURIComponent(m[1])) : ''
const validCode = code.length === 4
</script>

<template>
  <template v-if="route === 'phone'">
    <PhoneView v-if="validCode" :code="code" />
    <PhoneCode v-else />
  </template>
  <DisplayView v-else />
</template>

<style>
.fade-enter-active {
  transition: opacity 1s ease;
}
.fade-enter-from {
  opacity: 0;
}
/* Benvenuto sfuma in uscita prima che compaia l'aula */
.benvenuto.fade-leave-active {
  transition: opacity 0.8s ease;
}
.benvenuto.fade-leave-to {
  opacity: 0;
}
</style>
