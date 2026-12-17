
import './popup.css'

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
  <main>
    <h2>LeetCode GitHub Sync</h2>

    <label>
      <input type="checkbox" id="enabled" checked />
      Enable synchronization
    </label>

    <label>
      <input type="checkbox" id="include-failed" />
      Include failed submissions
    </label>

    <p id="status">Extension ready</p>
  </main>
`
