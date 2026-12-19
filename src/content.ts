interface SubmissionMessage {
  titleSlug: string
  lang: string
  code: string
  submissionId: string
  verdict: string
}

interface BridgeMessage {
  source: string
  type: string
  titleSlug?: string
  message?: string
  submission?: SubmissionMessage
}

interface SyncResponse {
  ok: boolean
  message: string
}

const style = document.createElement('style')
style.textContent = `
  #leetcode-github-sync-status {
    position: fixed;
    z-index: 2147483647;
    right: 20px;
    bottom: 20px;
    max-width: 360px;
    padding: 12px 16px;
    border-radius: 8px;
    background: #1f2937;
    color: #fff;
    font: 14px/1.4 Arial, sans-serif;
    box-shadow: 0 4px 16px #0004;
  }
`
document.documentElement.append(style)

let statusElement: HTMLDivElement | undefined
function showStatus(message: string) {
  if (!statusElement) {
    statusElement = document.createElement('div')
    statusElement.id = 'leetcode-github-sync-status'
    statusElement.setAttribute('role', 'status')
    statusElement.setAttribute('aria-live', 'polite')
    document.documentElement.append(statusElement)
  }

  statusElement.textContent = message
  statusElement.hidden = false
  window.setTimeout(() => {
    if (statusElement) statusElement.hidden = true
  }, 7000)
}

function isSubmissionMessage(value: unknown): value is SubmissionMessage {
  if (!value || typeof value !== 'object') return false
  const submission = value as Record<string, unknown>
  return (
    typeof submission.titleSlug === 'string' &&
    typeof submission.lang === 'string' &&
    typeof submission.code === 'string' &&
    typeof submission.submissionId === 'string' &&
    typeof submission.verdict === 'string'
  )
}

window.addEventListener('message', (event: MessageEvent<unknown>) => {
  if (
    event.source !== window ||
    event.origin !== location.origin ||
    !event.data ||
    typeof event.data !== 'object'
  ) {
    return
  }

  const data = event.data as BridgeMessage
  if (data.source !== 'leetcode-github-sync') return

  if (data.type === 'ready') {
    showStatus('LeetCode GitHub Sync is ready.')
    return
  }

  if (data.type === 'submission-started') {
    showStatus('Submission detected. Fetching its result from LeetCode...')
    return
  }

  if (data.type === 'bridge-error') {
    showStatus(
      `Could not read the LeetCode submission: ${String(data.message ?? 'unknown error')}`
    )
    return
  }

  if (data.type !== 'submission' || !isSubmissionMessage(data.submission)) return

  void chrome.runtime
    .sendMessage({
      type: 'leetcode-github-sync:submission',
      submission: data.submission
    })
    .then((response: SyncResponse | undefined) => {
      showStatus(response?.message ?? 'Could not sync this submission.')
    })
    .catch((error: unknown) => {
      const message =
        error instanceof Error ? error.message : 'Extension communication failed.'
      showStatus(`Sync failed: ${message}`)
    })
})

