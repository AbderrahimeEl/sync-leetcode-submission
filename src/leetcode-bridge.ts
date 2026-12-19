interface SubmissionDetails {
  code: string
  timestamp: number
  statusCode: number
  runtimeDisplay?: string | null
  memoryDisplay?: string | null
  lang: {
    name: string
  }
  question: {
    titleSlug: string
  }
}

interface CheckResult {
  state?: string
  status_code?: number
}

(() => {
const checkUrl = /\/submissions\/detail\/(\d+)\/(?:v\d+\/)?check\/?/
const submissionPage = /^\/problems\/[^/]+\/submissions\/(\d+)/
const terminalStatuses = new Set([10, 11, 12, 13, 14, 15, 16, 20])
const announced = new Set<string>()
const inProgress = new Set<string>()
const completed = new Set<string>()
const nativeFetch = window.fetch.bind(window)

const submissionQuery = `
  query submissionDetails($submissionId: Int!) {
    submissionDetails(submissionId: $submissionId) {
      code
      timestamp
      statusCode
      runtimeDisplay
      memoryDisplay
      lang { name }
      question { titleSlug }
    }
  }`

const difficultyQuery = `
  query questionDifficulty($titleSlug: String!) {
    question(titleSlug: $titleSlug) {
      difficulty
    }
  }`

function csrfToken(): string {
  const match = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/)
  return match?.[1] ?? ''
}

async function getProblemDifficulty(titleSlug: string): Promise<string> {
  const response = await nativeFetch('/graphql/', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'x-csrftoken': csrfToken()
    },
    body: JSON.stringify({
      query: difficultyQuery,
      variables: { titleSlug }
    })
  })

  if (!response.ok) {
    throw new Error(`LeetCode returned ${response.status} for problem difficulty.`)
  }

  const result = (await response.json()) as {
    data?: { question?: { difficulty?: string | null } | null }
    errors?: Array<{ message?: string }>
  }
  if (result.errors?.length) {
    throw new Error(result.errors[0]?.message ?? 'LeetCode GraphQL request failed.')
  }

  const difficulty = result.data?.question?.difficulty
  if (difficulty !== 'Easy' && difficulty !== 'Medium' && difficulty !== 'Hard') {
    throw new Error(`LeetCode returned an invalid difficulty for ${titleSlug}.`)
  }
  return difficulty
}

function announce(type: string, payload?: Record<string, unknown>) {
  window.postMessage(
    { source: 'leetcode-github-sync', type, ...payload },
    location.origin
  )
}

function announceSubmissionStarted(submissionId: string) {
  if (announced.has(submissionId)) return
  announced.add(submissionId)
  announce('submission-started')
}

async function getSubmissionDetails(
  submissionId: string
): Promise<SubmissionDetails | undefined> {
  const response = await nativeFetch('/graphql/', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'x-csrftoken': csrfToken()
    },
    body: JSON.stringify({
      query: submissionQuery,
      variables: { submissionId: Number(submissionId) }
    })
  })

  if (!response.ok) {
    throw new Error(`LeetCode returned ${response.status} for submission details.`)
  }

  const result = (await response.json()) as {
    data?: { submissionDetails?: SubmissionDetails | null }
    errors?: Array<{ message?: string }>
  }
  if (result.errors?.length) {
    throw new Error(result.errors[0]?.message ?? 'LeetCode GraphQL request failed.')
  }
  return result.data?.submissionDetails ?? undefined
}

function retrySubmission(
  submissionId: string,
  maxAgeSeconds: number | undefined,
  attempt: number
) {
  if (attempt < 10) {
    window.setTimeout(
      () => void collectSubmission(submissionId, maxAgeSeconds, attempt + 1),
      2000
    )
  }
}

async function collectSubmission(
  submissionId: string,
  maxAgeSeconds?: number,
  attempt = 0
): Promise<void> {
  if (inProgress.has(submissionId) || completed.has(submissionId)) return
  inProgress.add(submissionId)

  try {
    const submission = await getSubmissionDetails(submissionId)
    if (!submission) {
      retrySubmission(submissionId, maxAgeSeconds, attempt)
      return
    }

    if (!terminalStatuses.has(submission.statusCode)) {
      retrySubmission(submissionId, maxAgeSeconds, attempt)
      return
    }

    if (
      maxAgeSeconds &&
      Date.now() / 1000 - submission.timestamp > maxAgeSeconds
    ) {
      return
    }

    const difficulty = await getProblemDifficulty(submission.question.titleSlug)
    completed.add(submissionId)
    announce('submission', {
      submission: {
        submissionId,
        titleSlug: submission.question.titleSlug,
        lang: submission.lang.name,
        code: submission.code,
        verdict:
          submission.statusCode === 10
            ? 'Accepted'
            : `Failed (status ${submission.statusCode})`,
        difficulty,
        ...(submission.runtimeDisplay
          ? { runtimeDisplay: submission.runtimeDisplay }
          : {}),
        ...(submission.memoryDisplay
          ? { memoryDisplay: submission.memoryDisplay }
          : {})
      }
    })
  } catch (error: unknown) {
    if (attempt < 10) {
      retrySubmission(submissionId, maxAgeSeconds, attempt)
    } else {
      const message =
        error instanceof Error ? error.message : 'Could not read submission details.'
      announce('bridge-error', { message })
    }
  } finally {
    inProgress.delete(submissionId)
  }
}

async function inspectCheckResponse(
  response: Response,
  submissionId: string
): Promise<void> {
  try {
    const result = (await response.clone().json()) as CheckResult
    if (
      result.state === 'SUCCESS' &&
      typeof result.status_code === 'number' &&
      terminalStatuses.has(result.status_code)
    ) {
      announceSubmissionStarted(submissionId)
      void collectSubmission(submissionId)
    }
  } catch {
    // Non-JSON responses are not LeetCode submission check results.
  }
}

const originalFetch = window.fetch
window.fetch = async (input, init) => {
  const response = await originalFetch.call(window, input, init)
  const url = input instanceof Request ? input.url : String(input)
  const submissionId = url.match(checkUrl)?.[1]
  if (submissionId) void inspectCheckResponse(response, submissionId)
  return response
}

const xhrSubmissionIds = new WeakMap<XMLHttpRequest, string>()
const originalOpen = XMLHttpRequest.prototype.open
XMLHttpRequest.prototype.open = function (
  method: string,
  url: string | URL,
  async?: boolean,
  username?: string | null,
  password?: string | null
) {
  const submissionId = String(url).match(checkUrl)?.[1]
  if (submissionId) xhrSubmissionIds.set(this, submissionId)

  const args =
    async === undefined
      ? [method, url]
      : [method, url, async, username, password]
  return Reflect.apply(originalOpen, this, args)
}

const originalSend = XMLHttpRequest.prototype.send
XMLHttpRequest.prototype.send = function (body) {
  const submissionId = xhrSubmissionIds.get(this)
  if (submissionId) {
    this.addEventListener(
      'load',
      () => {
        try {
          const result =
            this.responseType === 'json'
              ? (this.response as CheckResult)
              : (JSON.parse(this.responseText) as CheckResult)
          if (
            result.state === 'SUCCESS' &&
            typeof result.status_code === 'number' &&
            terminalStatuses.has(result.status_code)
          ) {
            announceSubmissionStarted(submissionId)
            void collectSubmission(submissionId)
          }
        } catch {
          // Non-JSON responses are not LeetCode submission check results.
        }
      },
      { once: true }
    )
  }

  return Reflect.apply(originalSend, this, [body])
}

let lastSubmissionPage = ''
window.setInterval(() => {
  if (location.pathname === lastSubmissionPage) return
  lastSubmissionPage = location.pathname
  const submissionId = location.pathname.match(submissionPage)?.[1]
  if (submissionId) {
    announceSubmissionStarted(submissionId)
    void collectSubmission(submissionId, 300)
  }
}, 1000)

window.setTimeout(() => announce('ready'), 0)
})()
