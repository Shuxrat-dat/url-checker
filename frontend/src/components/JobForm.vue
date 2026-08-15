<script setup lang="ts">
import { ref } from 'vue'
import { useJobsStore } from '../stores/jobs'

const jobsStore = useJobsStore()
const urlsText = ref('')

function onSubmit() {
  void jobsStore.submitUrls(urlsText.value)
}
</script>

<template>
  <section class="card">
    <h2>Новая проверка</h2>
    <p class="hint">Введите URL, каждый с новой строки</p>
    <textarea
      v-model="urlsText"
      rows="8"
      placeholder="https://example.com&#10;https://google.com"
      :disabled="jobsStore.createLoading"
    />
    <p v-if="jobsStore.formError" class="error">{{ jobsStore.formError }}</p>
    <button
      type="button"
      class="primary"
      :disabled="jobsStore.createLoading"
      @click="onSubmit"
    >
      {{ jobsStore.createLoading ? 'Запуск...' : 'Запустить проверку' }}
    </button>
  </section>
</template>
