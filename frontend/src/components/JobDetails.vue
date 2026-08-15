<script setup lang="ts">
import { computed } from 'vue'
import { useJobsStore } from '../stores/jobs'
import type { JobStatus, UrlCheckStatus } from '../types/job'

const jobsStore = useJobsStore()

const jobStatusLabels: Record<JobStatus, string> = {
  pending: 'Ожидание',
  in_progress: 'Выполняется',
  completed: 'Завершено',
  cancelled: 'Отменено',
  failed: 'Ошибка',
}

const urlStatusLabels: Record<UrlCheckStatus, string> = {
  pending: 'Ожидание',
  in_progress: 'Проверяется',
  success: 'Успешно',
  error: 'Ошибка',
  cancelled: 'Отменено',
}

const job = computed(() => jobsStore.activeJob)

const pendingCount = computed(
  () =>
    job.value?.urls.filter(
      (item) => item.status === 'pending' || item.status === 'in_progress',
    ).length ?? 0,
)

const progressPercent = computed(() => {
  if (!job.value || job.value.progress.total === 0) {
    return 0
  }

  return Math.round(
    (job.value.progress.processed / job.value.progress.total) * 100,
  )
})

function formatDate(value: string | null): string {
  if (!value) {
    return '—'
  }

  return new Date(value).toLocaleString('ru-RU')
}

function formatDuration(value: number | null): string {
  if (value === null) {
    return '—'
  }

  return `${value} мс`
}
</script>

<template>
  <section class="card details">
    <h2>Детали проверки</h2>

    <p v-if="jobsStore.detailsLoading && !job" class="muted">Загрузка деталей...</p>
    <p v-else-if="jobsStore.detailsError" class="error">
      {{ jobsStore.detailsError }}
    </p>
    <p v-else-if="!job" class="muted">
      Выберите задание или запустите новую проверку
    </p>

    <template v-else>
      <div class="details-header">
        <div>
          <span :class="['badge', job.status]">{{ jobStatusLabels[job.status] }}</span>
          <p class="job-id">ID: {{ job.id }}</p>
        </div>
        <button
          v-if="jobsStore.canCancel"
          type="button"
          class="danger"
          :disabled="jobsStore.cancelLoading"
          @click="jobsStore.cancelActiveJob()"
        >
          {{ jobsStore.cancelLoading ? 'Отмена...' : 'Отменить задание' }}
        </button>
      </div>

      <p class="progress-label">
        {{ job.progress.processed }} из {{ job.progress.total }} обработано
      </p>
      <div class="progress-bar" role="progressbar" :aria-valuenow="progressPercent">
        <span :style="{ width: `${progressPercent}%` }" />
      </div>

      <ul class="stats">
        <li>Всего: {{ job.progress.total }}</li>
        <li>
          Успешно:
          {{ job.urls.filter((item) => item.status === 'success').length }}
        </li>
        <li>
          Ошибки:
          {{ job.urls.filter((item) => item.status === 'error').length }}
        </li>
        <li>Ожидают: {{ pendingCount }}</li>
      </ul>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>URL</th>
              <th>Статус</th>
              <th>HTTP</th>
              <th>Ошибка</th>
              <th>Начало</th>
              <th>Окончание</th>
              <th>Длительность</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in job.urls" :key="item.id">
              <td class="url-cell">{{ item.url }}</td>
              <td>
                <span :class="['badge', item.status]">
                  {{ urlStatusLabels[item.status] }}
                </span>
              </td>
              <td>{{ item.httpStatus ?? '—' }}</td>
              <td>{{ item.error ?? '—' }}</td>
              <td>{{ formatDate(item.startedAt) }}</td>
              <td>{{ formatDate(item.finishedAt) }}</td>
              <td>{{ formatDuration(item.duration) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </section>
</template>
