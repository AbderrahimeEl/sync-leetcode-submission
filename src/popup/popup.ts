
import './popup.css'

interface Settings {
  enabled: boolean
  includeFailed: boolean
  githubToken: string
  repository: string
}

const defaults: Settings = {
  enabled: true,
  includeFailed: false,
  githubToken: '',
  repository: ''
}


async function initialize() {
  try {
    const stored = await chrome.storage.local.get<Settings>([
      'enabled',
      'includeFailed',
      'githubToken',
      'repository'
    ])

    const settings: Settings = {
      enabled: stored.enabled ?? defaults.enabled,
      includeFailed: stored.includeFailed ?? defaults.includeFailed,
      githubToken: stored.githubToken ?? defaults.githubToken,
      repository: stored.repository ?? defaults.repository
    }

    document.querySelector<HTMLInputElement>('#enabled')!.checked =
      settings.enabled

    document.querySelector<HTMLInputElement>('#include-failed')!.checked =
      settings.includeFailed

    document.querySelector<HTMLInputElement>('#token')!.value =
      settings.githubToken

    document.querySelector<HTMLInputElement>('#repository')!.value =
      settings.repository

    const savedStatus = document.querySelector('#status')!
    const { lastSync } = await chrome.storage.local.get<{
      lastSync?: { message?: string; ok?: boolean }
    }>('lastSync')
    savedStatus.textContent = lastSync?.message ?? 'Settings loaded.'
    savedStatus.setAttribute(
      'style',
      `color: ${lastSync?.ok === false ? '#b91c1c' : '#15803d'}`
    )
  } catch {
    const status = document.querySelector('#status')!
    status.textContent = 'Unable to load settings.'
    status.setAttribute('style', 'color: #b91c1c')
  }
}


async function saveSettings() {
  try {
    const settings: Settings = {
      enabled: document.querySelector<HTMLInputElement>('#enabled')!.checked,
      includeFailed: document.querySelector<HTMLInputElement>('#include-failed')!.checked,
      githubToken: document.querySelector<HTMLInputElement>('#token')!.value.trim(),
      repository: document.querySelector<HTMLInputElement>('#repository')!.value.trim()
    }

    await chrome.storage.local.set<Settings>(settings)

    const status = document.querySelector('#status')!
    status.textContent = 'Settings saved!'
    status.setAttribute('style', 'color: #15803d')
  } catch {
    const status = document.querySelector('#status')!
    status.textContent = 'Unable to save settings.'
    status.setAttribute('style', 'color: #b91c1c')
  }
}

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
  <main>
    <h2>LeetCode GitHub Sync</h2>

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

document.querySelector('#save')!.addEventListener('click', saveSettings)

initialize()
