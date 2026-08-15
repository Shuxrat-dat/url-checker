import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import {
  cancelJob,
  createJob,
  getApiErrorMessage,
  getJob,
  getJobs,
} from '../services/api'
import type { JobDetails, JobStatus, JobSummary } from '../types/job'

const POLL_INTERVAL_MS = 1500
const ACTIVE_STATUSES: JobStatus[] = ['pending', 'in_progress']

export const useJobsStore = defineStore('jobs', () => {
  const jobs = ref<JobSummary[]>([])
  const activeJob = ref<JobDetails | null>(null)
  const activeJobId = ref<string | null>(null)

  const listLoading = ref(false)
  const createLoading = ref(false)
  const detailsLoading = ref(false)
  const cancelLoading = ref(false)

  const listError = ref('')
  const formError = ref('')
  const detailsError = ref('')

  let pollTimer: ReturnType<typeof setInterval> | null = null

  const canCancel = computed(() => {
    const status = activeJob.value?.status
    return Boolean(status && ACTIVE_STATUSES.includes(status))
  })

  async function loadJobs() {
    listLoading.value = jobs.value.length === 0
    listError.value = ''

    try {
      jobs.value = await getJobs()
    } catch (error) {
      listError.value = getApiErrorMessage(error)
    } finally {
      listLoading.value = false
    }
  }

  async function submitUrls(rawText: string) {
    const urls = rawText
      .split('\n')
      .map((item) => item.trim())
      .filter(Boolean)

    if (urls.length === 0) {
      formError.value = 'Введите хотя бы один URL'
      return
    }

    createLoading.value = true
    formError.value = ''

    try {
      const { jobId } = await createJob(urls)
      await selectJob(jobId)
      await loadJobs()
    } catch (error) {
      formError.value = getApiErrorMessage(error)
    } finally {
      createLoading.value = false
    }
  }

  async function selectJob(id: string) {
    stopPolling()
    activeJobId.value = id
    detailsError.value = ''
    detailsLoading.value = true

    try {
      activeJob.value = await getJob(id)
      if (shouldContinuePolling(activeJob.value)) {
        startPolling(id)
      }
    } catch (error) {
      activeJob.value = null
      detailsError.value = getApiErrorMessage(error)
    } finally {
      detailsLoading.value = false
    }
  }

  async function cancelActiveJob() {
    if (!activeJobId.value) {
      return
    }

    cancelLoading.value = true
    detailsError.value = ''

    try {
      activeJob.value = await cancelJob(activeJobId.value)
      await loadJobs()
      if (shouldContinuePolling(activeJob.value)) {
        startPolling(activeJobId.value)
      }
    } catch (error) {
      detailsError.value = getApiErrorMessage(error)
    } finally {
      cancelLoading.value = false
    }
  }

  function startPolling(id: string) {
    stopPolling()
    pollTimer = setInterval(() => {
      void pollJob(id)
    }, POLL_INTERVAL_MS)
  }

  async function pollJob(id: string) {
    if (activeJobId.value !== id) {
      stopPolling()
      return
    }

    try {
      const details = await getJob(id)
      if (activeJobId.value !== id) {
        return
      }

      activeJob.value = details
      jobs.value = jobs.value.map((job) =>
        job.id === details.id ? toSummary(details) : job,
      )

      if (!shouldContinuePolling(details)) {
        stopPolling()
        await loadJobs()
      }
    } catch (error) {
      detailsError.value = getApiErrorMessage(error)
      stopPolling()
    }
  }

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer)
      pollTimer = null
    }
  }

  return {
    jobs,
    activeJob,
    activeJobId,
    listLoading,
    createLoading,
    detailsLoading,
    cancelLoading,
    listError,
    formError,
    detailsError,
    canCancel,
    loadJobs,
    submitUrls,
    selectJob,
    cancelActiveJob,
    stopPolling,
  }
})

function isActiveStatus(status: JobStatus): boolean {
  return ACTIVE_STATUSES.includes(status)
}

function shouldContinuePolling(details: JobDetails): boolean {
  if (isActiveStatus(details.status)) {
    return true
  }

  return details.urls.some((item) => item.status === 'in_progress')
}

function toSummary(details: JobDetails): JobSummary {
  return {
    id: details.id,
    createdAt: details.createdAt,
    status: details.status,
    urlCount: details.progress.total,
    successCount: details.urls.filter((item) => item.status === 'success').length,
    errorCount: details.urls.filter((item) => item.status === 'error').length,
  }
}
