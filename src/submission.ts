import type { Submission } from './types'

export function isSubmission(value: unknown): value is Submission {
  if (!value || typeof value !== 'object') return false

  const submission = value as Record<string, unknown>
  return (
    typeof submission.titleSlug === 'string' &&
    /^[a-z0-9-]+$/.test(submission.titleSlug) &&
    typeof submission.lang === 'string' &&
    typeof submission.code === 'string' &&
    submission.code.length > 0 &&
    typeof submission.submissionId === 'string' &&
    typeof submission.verdict === 'string' &&
    (submission.difficulty === 'Easy' ||
      submission.difficulty === 'Medium' ||
      submission.difficulty === 'Hard') &&
    (submission.runtimeDisplay === undefined ||
      typeof submission.runtimeDisplay === 'string') &&
    (submission.memoryDisplay === undefined ||
      typeof submission.memoryDisplay === 'string')
  )
}
