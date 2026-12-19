interface Settings {
  enabled: boolean
  includeFailed: boolean
  githubToken: string
  repository: string
}

interface Submission {
  titleSlug: string
  lang: string
  code: string
  submissionId: string
  verdict: string
  difficulty: 'Easy' | 'Medium' | 'Hard'
  runtimeDisplay?: string
  memoryDisplay?: string
}

interface SyncMessage {
  type: string
  submission?: Submission
}

interface GithubRepository {
  default_branch: string
}

interface GithubFile {
  sha: string
  content: string
  encoding: string
}

const extensions: Record<string, string> = {
  python: 'py',
  python3: 'py',
  java: 'java',
  javascript: 'js',
  typescript: 'ts',
  cpp: 'cpp',
  c: 'c',
  csharp: 'cs',
  'c++': 'cpp',
  go: 'go',
  golang: 'go',
  rust: 'rs',
  ruby: 'rb',
  php: 'php',
  swift: 'swift',
  kotlin: 'kt',
  scala: 'scala',
  dart: 'dart',
  mysql: 'sql',
  mssql: 'sql',
  oraclesql: 'sql',
  bash: 'sh'
}

function isSubmission(value: unknown): value is Submission {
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

function encodeBase64(value: string): string {
  const bytes = new TextEncoder().encode(value)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function decodeBase64(value: string): string {
  const binary = atob(value.replace(/\s/g, ''))
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

async function githubRequest(
  path: string,
  token: string,
  init: RequestInit = {}
): Promise<Response> {
  return fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...init.headers
    }
  })
}

async function responseError(response: Response): Promise<string> {
  const body = (await response.json()) as { message?: string }
  return body.message ?? `GitHub API request failed (${response.status}).`
}

async function storeLastSync(message: string, ok: boolean) {
  await chrome.storage.local.set({
    lastSync: { message, ok, timestamp: Date.now() }
  })
}

async function nextSuccessfulSyncNumber(titleSlug: string): Promise<number> {
  const { successfulSyncCounts = {} } = await chrome.storage.local.get<{
    successfulSyncCounts?: Record<string, unknown>
  }>('successfulSyncCounts')
  const currentCount = successfulSyncCounts[titleSlug] ?? 0
  if (
    typeof currentCount !== 'number' ||
    !Number.isSafeInteger(currentCount) ||
    currentCount < 0
  ) {
    throw new Error(`Stored sync count for ${titleSlug} is invalid.`)
  }
  return currentCount + 1
}

async function recordSuccessfulSync(
  titleSlug: string,
  count: number
): Promise<void> {
  const { successfulSyncCounts = {} } = await chrome.storage.local.get<{
    successfulSyncCounts?: Record<string, number>
  }>('successfulSyncCounts')
  await chrome.storage.local.set({
    successfulSyncCounts: { ...successfulSyncCounts, [titleSlug]: count }
  })
}

async function syncSubmission(submission: Submission): Promise<string> {
  const settings = await chrome.storage.local.get<Settings>([
    'enabled',
    'includeFailed',
    'githubToken',
    'repository'
  ])

  if (!settings.enabled) return 'Sync skipped: synchronization is disabled.'
  const accepted = submission.verdict.toLowerCase() === 'accepted'
  if (!accepted && !settings.includeFailed) {
    return `Skipped ${submission.titleSlug}: ${submission.verdict}.`
  }
  if (!settings.githubToken) {
    throw new Error('Add a GitHub token in the extension settings.')
  }

  const repository = settings.repository.trim().replace(/\.git$/i, '')
  const repositoryParts = repository.split('/')
  if (
    repositoryParts.length !== 2 ||
    repositoryParts.some((part) => !/^[A-Za-z0-9_.-]+$/.test(part))
  ) {
    throw new Error('Enter the repository as owner/repository in extension settings.')
  }

  const [owner, repo] = repositoryParts
  const repositoryPath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`
  const repositoryResponse = await githubRequest(repositoryPath, settings.githubToken)
  if (!repositoryResponse.ok) {
    throw new Error(await responseError(repositoryResponse))
  }
  const repositoryInfo =
    (await repositoryResponse.json()) as GithubRepository
  if (!repositoryInfo.default_branch) {
    throw new Error('GitHub did not return a default branch for this repository.')
  }

  const language = submission.lang.toLowerCase()
  const extension =
    extensions[language] ?? (language.replace(/[^a-z0-9]/g, '') || 'txt')
  const filePath = `solutions/${submission.difficulty}/${submission.titleSlug}.${extension}`
  const contentPath = `${repositoryPath}/contents/${filePath
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`
  const branch = repositoryInfo.default_branch
  const query = `?ref=${encodeURIComponent(branch)}`
  const existingResponse = await githubRequest(
    `${contentPath}${query}`,
    settings.githubToken
  )

  let existing: GithubFile | undefined
  if (existingResponse.ok) {
    existing = (await existingResponse.json()) as GithubFile
    if (
      existing.encoding === 'base64' &&
      decodeBase64(existing.content) === submission.code
    ) {
      return `${submission.titleSlug} is already up to date on GitHub.`
    }
  } else if (existingResponse.status !== 404) {
    throw new Error(await responseError(existingResponse))
  }

  const submissionNumber = await nextSuccessfulSyncNumber(submission.titleSlug)
  const commitDetails = [
    submission.verdict,
    ...(submission.runtimeDisplay
      ? [`Time: ${submission.runtimeDisplay}`]
      : []),
    ...(submission.memoryDisplay
      ? [`Space: ${submission.memoryDisplay}`]
      : []),
    `Submission #${submissionNumber}`
  ].join(' | ')
  const commitMessage = `${existing ? 'Update' : 'Add'} ${submission.titleSlug} | ${commitDetails}`
  const writeResponse = await githubRequest(`${contentPath}`, settings.githubToken, {
    method: 'PUT',
    body: JSON.stringify({
      message: commitMessage,
      content: encodeBase64(submission.code),
      branch,
      ...(existing ? { sha: existing.sha } : {})
    })
  })
  if (!writeResponse.ok) {
    throw new Error(await responseError(writeResponse))
  }

  await recordSuccessfulSync(submission.titleSlug, submissionNumber)
  return `${submission.titleSlug} solution committed to ${owner}/${repo}.`
}

let syncQueue = Promise.resolve()

chrome.runtime.onMessage.addListener(
  (message: SyncMessage, _sender, sendResponse) => {
    if (message.type !== 'leetcode-github-sync:submission') return false

    if (!isSubmission(message.submission)) {
      sendResponse({ ok: false, message: 'Received an invalid submission.' })
      return false
    }

    const submission = message.submission
    const operation = syncQueue.then(() => syncSubmission(submission))
    syncQueue = operation.then(
      () => undefined,
      () => undefined
    )
    void operation.then(
      async (result) => {
        await storeLastSync(result, true)
        sendResponse({ ok: true, message: result })
      },
      async (error: unknown) => {
        const message =
          error instanceof Error ? error.message : 'Unexpected sync error.'
        await storeLastSync(message, false)
        sendResponse({ ok: false, message: `Sync failed: ${message}` })
      }
    )
    return true
  }
)
