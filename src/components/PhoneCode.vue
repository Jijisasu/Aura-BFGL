<script setup>
import { ref, computed } from 'vue'
import { normalizeCode } from '../net.js'

const raw = ref('')
const code = computed(() => normalizeCode(raw.value).slice(0, 4))
const valid = computed(() => code.value.length === 4)

function go() {
  if (valid.value) location.href = `/c/${code.value}${location.search}`
}
</script>

<template>
  <main class="page">
    <h1>Inserisci il codice</h1>
    <form @submit.prevent="go">
      <input
        :value="code"
        @input="raw = $event.target.value"
        maxlength="4"
        autocapitalize="characters"
        autocomplete="off"
        spellcheck="false"
        inputmode="text"
        placeholder="ABCD"
        aria-label="Codice stanza"
      />
      <button type="submit" :disabled="!valid">Vai</button>
    </form>
    <p>Il codice e' mostrato sullo schermo.</p>
  </main>
</template>

<style scoped>
.page {
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  padding: 24px;
  color: #3d4752;
  text-align: center;
}
h1 {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 32px;
  font-weight: normal;
}
form {
  display: flex;
  gap: 10px;
}
input {
  width: 8em;
  padding: 12px;
  font-size: 28px;
  text-align: center;
  letter-spacing: 0.3em;
  text-transform: uppercase;
  border: 1px solid rgba(61, 71, 82, 0.35);
  border-radius: 12px;
  user-select: text;
  -webkit-user-select: text;
}
button {
  padding: 0 22px;
  font-size: 18px;
  color: #fff;
  background: #3d4752;
  border: 0;
  border-radius: 12px;
}
button:disabled {
  opacity: 0.4;
}
p {
  margin: 0;
  font-size: 14px;
  color: #6b7784;
}
</style>
