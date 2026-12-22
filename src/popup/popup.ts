
import './popup.css'
import type { Settings } from '../types'

const defaults: Settings = {
  enabled: true,
  includeFailed: false,
  githubToken: '',
  repository: ''
}

interface PopupStorage extends Partial<Settings> {
  lastSync?: {
    message?: string
    ok?: boolean
  }
}

function getElement<T extends HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector)
  if (!element) throw new Error(`Missing popup element: ${selector}`)
  return element
}

function showStatus(message: string, success: boolean) {
  const status = getElement<HTMLParagraphElement>('#status')
  status.textContent = message
  status.style.color = success ? '#15803d' : '#b91c1c'
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

async function initialize() {
  try {
    const stored = await chrome.storage.local.get<PopupStorage>([
      'enabled',
      'includeFailed',
      'githubToken',
      'repository',
      'lastSync'
    ])
    const settings: Settings = {
      enabled: stored.enabled ?? defaults.enabled,
      includeFailed: stored.includeFailed ?? defaults.includeFailed,
      githubToken: stored.githubToken ?? defaults.githubToken,
      repository: stored.repository ?? defaults.repository
    }

    getElement<HTMLInputElement>('#enabled').checked = settings.enabled
    getElement<HTMLInputElement>('#include-failed').checked =
      settings.includeFailed
    getElement<HTMLInputElement>('#token').value = settings.githubToken
    getElement<HTMLInputElement>('#repository').value = settings.repository
    showStatus(
      stored.lastSync?.message ?? 'Settings loaded.',
      stored.lastSync?.ok !== false
    )
  } catch (error: unknown) {
    showStatus(errorMessage(error, 'Unable to load settings.'), false)
  }
}

async function saveSettings() {
  try {
    const settings: Settings = {
      enabled: getElement<HTMLInputElement>('#enabled').checked,
      includeFailed: getElement<HTMLInputElement>('#include-failed').checked,
      githubToken: getElement<HTMLInputElement>('#token').value.trim(),
      repository: getElement<HTMLInputElement>('#repository').value.trim()
    }

    await chrome.storage.local.set<Settings>(settings)
    showStatus('Settings saved!', true)
  } catch (error: unknown) {
    showStatus(errorMessage(error, 'Unable to save settings.'), false)
  }
}

getElement<HTMLDivElement>('#app').innerHTML = `
  <main>
    <h2><img class="brand-logo" src="../../LOGO.png" alt="">LeetCode GitHub Sync</h2>

    <label>
      <input type="checkbox" id="enabled">
      Enable synchronization
    </label>

    <label>
      <input type="checkbox" id="include-failed">
      Include failed submissions
    </label>
    <small>Accepted submissions are synced automatically; failed ones are only synced when enabled.</small>

    <hr>

    <label for="repository">GitHub repository</label>
    <input id="repository" placeholder="username/repository">
    <small>Solutions are saved in the repository's solutions folder.</small>

    <label for="token">GitHub token</label>
    <input id="token" type="password" placeholder="github_pat_...">
    <small>Fine-grained tokens need Contents: Read and write access.</small>

    <button id="save">Save settings</button>

    <p id="status">Loading settings...</p>
  </main>
`

getElement<HTMLButtonElement>('#save').addEventListener('click', () => {
  void saveSettings()
})

void initialize()
