import { isSubmission } from './submission'
import type { Settings, Submission, SyncMessage } from './types'

interface GithubRepository {
  default_branch: string
}

interface GithubFile {
  sha: string
  content: string
  encoding: string
}

interface RepositoryTarget {
  owner: string
  name: string
  apiPath: string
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

function parseRepository(repository: string): RepositoryTarget {
  const parts = repository.trim().replace(/\.git$/i, '').split('/')
  if (
    parts.length !== 2 ||
    parts.some((part) => !/^[A-Za-z0-9_.-]+$/.test(part))
  ) {
    throw new Error('Enter the repository as owner/repository in extension settings.')
  }

  const [owner, name] = parts
  return {
    owner,
    name,
    apiPath: `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`
  }
}

function solutionPath(submission: Submission): string {
  const language = submission.lang.toLowerCase()
  const extension =
    extensions[language] ?? (language.replace(/[^a-z0-9]/g, '') || 'txt')
  return `solutions/${submission.difficulty}/${submission.titleSlug}.${extension}`
}

async function getDefaultBranch(
  repositoryPath: string,
  token: string
): Promise<string> {
  const response = await githubRequest(repositoryPath, token)
  if (!response.ok) {
    throw new Error(await responseError(response))
  }

  const repository = (await response.json()) as GithubRepository
  if (!repository.default_branch) {
    throw new Error('GitHub did not return a default branch for this repository.')
  }
  return repository.default_branch
}

async function readExistingSolution(
  contentPath: string,
  branch: string,
  token: string
): Promise<GithubFile | undefined> {
  const response = await githubRequest(
    `${contentPath}?ref=${encodeURIComponent(branch)}`,
    token
  )

  if (response.ok) return (await response.json()) as GithubFile
  if (response.status === 404) return undefined
  throw new Error(await responseError(response))
}

function commitMessage(
  submission: Submission,
  existing: boolean,
  submissionNumber: number
): string {
  const details = [
    submission.verdict,
    ...(submission.runtimeDisplay
      ? [`Time: ${submission.runtimeDisplay}`]
      : []),
    ...(submission.memoryDisplay
      ? [`Space: ${submission.memoryDisplay}`]
      : []),
    `Submission #${submissionNumber}`
  ].join(' | ')
  return `${existing ? 'Update' : 'Add'} ${submission.titleSlug} | ${details}`
}

async function writeSolution(
  contentPath: string,
  token: string,
  branch: string,
  submission: Submission,
  existing: GithubFile | undefined,
  message: string
): Promise<void> {
  const response = await githubRequest(contentPath, token, {
    method: 'PUT',
    body: JSON.stringify({
      message,
      content: encodeBase64(submission.code),
      branch,
      ...(existing ? { sha: existing.sha } : {})
    })
  })
  if (!response.ok) {
    throw new Error(await responseError(response))
  }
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

  const repository = parseRepository(settings.repository)
  const branch = await getDefaultBranch(repository.apiPath, settings.githubToken)
  const filePath = solutionPath(submission)
  const contentPath = `${repository.apiPath}/contents/${filePath
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`
  const existing = await readExistingSolution(
    contentPath,
    branch,
    settings.githubToken
  )
  if (
    existing?.encoding === 'base64' &&
    decodeBase64(existing.content) === submission.code
  ) {
    return `${submission.titleSlug} is already up to date on GitHub.`
  }

  const submissionNumber = await nextSuccessfulSyncNumber(submission.titleSlug)
  await writeSolution(
    contentPath,
    settings.githubToken,
    branch,
    submission,
    existing,
    commitMessage(submission, Boolean(existing), submissionNumber)
  )
  await recordSuccessfulSync(submission.titleSlug, submissionNumber)
  return `${submission.titleSlug} solution committed to ${repository.owner}/${repository.name}.`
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
