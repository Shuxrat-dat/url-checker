import axios, { AxiosError } from 'axios'
import type { CreateJobResponse, JobDetails, JobSummary } from '../types/job'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? '',
  timeout: 15_000,
})

export async function createJob(urls: string[]): Promise<CreateJobResponse> {
  const { data } = await api.post<CreateJobResponse>('/api/jobs', { urls })
  return data
}

export async function getJobs(): Promise<JobSummary[]> {
  const { data } = await api.get<JobSummary[]>('/api/jobs')
  return data
}

export async function getJob(id: string): Promise<JobDetails> {
  const { data } = await api.get<JobDetails>(`/api/jobs/${id}`)
  return data
}

export async function cancelJob(id: string): Promise<JobDetails> {
  const { data } = await api.delete<JobDetails>(`/api/jobs/${id}`)
  return data
}

export function getApiErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    return fromAxiosError(error)
  }

  return 'Произошла ошибка. Попробуйте ещё раз'
}

function fromAxiosError(error: AxiosError): string {
  if (!error.response) {
    return 'Не удалось подключиться к серверу'
  }

  if (error.response.status === 400) {
    return 'Проверьте список URL'
  }

  if (error.response.status === 404) {
    return 'Задание не найдено'
  }

  if (error.response.status >= 500) {
    return 'Ошибка сервера'
  }

  return 'Произошла ошибка. Попробуйте ещё раз'
}
