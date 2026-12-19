export type Difficulty = 'Easy' | 'Medium' | 'Hard'

export interface Settings {
  enabled: boolean
  includeFailed: boolean
  githubToken: string
  repository: string
}

export interface Submission {
  titleSlug: string
  lang: string
  code: string
  submissionId: string
  verdict: string
  difficulty: Difficulty
  runtimeDisplay?: string
  memoryDisplay?: string
}

export interface SyncMessage {
  type: string
  submission?: Submission
}

export interface SyncResponse {
  ok: boolean
  message: string
}
