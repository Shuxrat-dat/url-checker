export type JobStatus =
  | 'pending'
  | 'in_progress'
  | 'completed'
  | 'cancelled'
  | 'failed'

export type UrlCheckStatus =
  | 'pending'
  | 'in_progress'
  | 'success'
  | 'error'
  | 'cancelled'

export interface UrlCheck {
  id: string
  url: string
  status: UrlCheckStatus
  httpStatus: number | null
  error: string | null
  startedAt: string | null
  finishedAt: string | null
  duration: number | null
}

export interface JobSummary {
  id: string
  createdAt: string
  status: JobStatus
  urlCount: number
  successCount: number
  errorCount: number
}

export interface JobDetails {
  id: string
  createdAt: string
  status: JobStatus
  progress: {
    processed: number
    total: number
  }
  urls: UrlCheck[]
}

export interface CreateJobResponse {
  jobId: string
}
