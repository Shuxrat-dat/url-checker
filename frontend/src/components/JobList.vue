<script setup lang="ts">
import { useJobsStore } from '../stores/jobs'
import type { JobStatus } from '../types/job'

const jobsStore = useJobsStore()

const statusLabels: Record<JobStatus, string> = {
  pending: 'Ожидание',
  in_progress: 'Выполняется',
  completed: 'Завершено',
  cancelled: 'Отменено',
  failed: 'Ошибка',
}

function formatDate(value: string): string {
  return new Date(value).toLocaleString('ru-RU')
}
</script>

<template>
  <section class="card">
    <h2>Последние задания</h2>
    <p v-if="jobsStore.listLoading" class="muted">Загрузка списка...</p>
    <p v-else-if="jobsStore.listError" class="error">{{ jobsStore.listError }}</p>
    <p v-else-if="jobsStore.jobs.length === 0" class="muted">
      Заданий пока нет
    </p>
    <ul v-else class="job-list">
      <li
        v-for="job in jobsStore.jobs"
        :key="job.id"
        role="button"
        tabindex="0"
        :class="['job-item', { active: job.id === jobsStore.activeJobId }]"
        @click="void jobsStore.selectJob(job.id)"
        @keydown.enter="void jobsStore.selectJob(job.id)"
      >
        <div class="job-item-top">
          <span :class="['badge', job.status]">{{ statusLabels[job.status] }}</span>
          <time>{{ formatDate(job.createdAt) }}</time>
        </div>
        <p class="job-id">ID: {{ job.id }}</p>
        <p class="job-stats">
          URL: {{ job.urlCount }} · Успешно: {{ job.successCount }} · Ошибки:
          {{ job.errorCount }}
        </p>
      </li>
    </ul>
  </section>
</template>
