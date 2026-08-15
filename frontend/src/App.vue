<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import JobDetails from './components/JobDetails.vue'
import JobForm from './components/JobForm.vue'
import JobList from './components/JobList.vue'
import { useJobsStore } from './stores/jobs'

const jobsStore = useJobsStore()

onMounted(() => {
  void jobsStore.loadJobs()
})

onUnmounted(() => {
  jobsStore.stopPolling()
})
</script>

<template>
  <div class="page">
    <header class="header">
      <h1>Проверка URL</h1>
      <p>
        Сервис асинхронно проверяет список адресов HTTP HEAD-запросами и
        показывает статус, код ответа и ошибки.
      </p>
    </header>

    <div class="layout">
      <div class="sidebar">
        <JobForm />
        <JobList />
      </div>
      <JobDetails />
    </div>
  </div>
</template>
