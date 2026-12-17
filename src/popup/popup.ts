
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

    document.querySelector('#status')!.textContent = 'Settings loaded.'
  } catch {
    document.querySelector('#status')!.textContent =
      'Unable to load settings.'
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

    document.querySelector('#status')!.textContent = 'Settings saved!'
  } catch {
    document.querySelector('#status')!.textContent =
      'Unable to save settings.'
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

    <hr>

    <label for="repository">GitHub repository</label>
    <input id="repository" placeholder="username/repository">

    <label for="token">GitHub token</label>
    <input id="token" type="password" placeholder="github_pat_...">

    <button id="save">Save settings</button>

    <p id="status">Loading settings...</p>
  </main>
`

document.querySelector('#save')!.addEventListener('click', saveSettings)

initialize()
