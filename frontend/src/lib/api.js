const isLocalFile = typeof window !== 'undefined' && window.location?.protocol === 'file:'
const API_BASE =
  import.meta.env.VITE_API_BASE ||
  (isLocalFile ? 'http://127.0.0.1:8000/api' : '/api')

const isPages = import.meta.env.MODE === 'pages'
let browserLibrary

function getBrowserLibrary() {
  if (!isPages) throw new Error('此操作仅供 GitHub Pages 版使用')
  browserLibrary ??= import('tiku-browser-storage').then(({ createBrowserLibrary }) =>
    createBrowserLibrary({ name: `tiku-pages:${new URL('.', window.location.href).pathname}` })
  )
  return browserLibrary
}

async function browserRequest(path, options) {
  const library = await getBrowserLibrary()
  const [route, query] = path.split('?')
  const data = options.body instanceof FormData ? options.body : options.body ? JSON.parse(options.body) :
    Object.fromEntries(new URLSearchParams(query))
  const action = {
    '/bootstrap': 'bootstrap', '/questions': 'questions', '/practice': 'practice',
    '/practice/submit': 'submit', '/practice/next': 'next', '/import': 'importQuestions',
    '/switch-account': 'switchAccount', '/switch-library': 'switchLibrary',
    '/accounts/create': 'createAccount', '/library-sets/create': 'createLibrary'
  }[route]
  if (!action) throw new Error('浏览器版不支持此操作')
  return library[action](data)
}

export async function exportBrowserBackup() {
  return (await getBrowserLibrary()).exportBackup()
}

export async function syncDevices(options) {
  const { exchange } = await import('./device-sync.js')
  return exchange({ ...options, library: await getBrowserLibrary() })
}

export async function exportSyncFile(accountId) {
  const sets = await (await getBrowserLibrary()).syncSnapshot(accountId)
  if (!sets.length) throw new Error('当前空间没有可导出的题目')
  return JSON.stringify({ format: 'tiku-sync-v1', sets })
}

export async function mergeSyncFile(accountId, file) {
  if (file.size > 64 * 1024 * 1024) throw new Error('同步文件超过 64 MB')
  const data = JSON.parse(await file.text())
  if (data?.format !== 'tiku-sync-v1') throw new Error('请选择通过「导出同步文件」生成的 JSON 文件')
  return (await getBrowserLibrary()).mergeSnapshot(accountId, data.sets)
}

export async function restoreBrowserBackup(file) {
  if (file.size > 64 * 1024 * 1024) throw new Error('备份超过 64 MB，请检查所选文件')
  return (await getBrowserLibrary()).restoreBackup(await file.text())
}

async function request(path, options = {}) {
  if (isPages) return browserRequest(path, options)
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(options.headers || {})
    }
  })

  const contentType = response.headers.get('content-type') || ''
  const payload = contentType.includes('application/json')
    ? await response.json()
    : { ok: false, error: await response.text() }

  if (!response.ok) {
    if (response.status === 401 && payload.hosted && path !== '/bootstrap' && !path.startsWith('/auth/')) {
      window.dispatchEvent(new Event('tiku:session-expired'))
    }
    const error = new Error(payload?.error || `请求失败：${response.status}`)
    error.payload = payload
    error.status = response.status
    throw error
  }

  return payload
}

export function loadBootstrap() {
  return request('/bootstrap')
}

export function authenticateHosted(action, payload) {
  return request(`/auth/${action}`, { method: 'POST', body: JSON.stringify(payload) })
}

export function loadQuestions(params = {}) {
  const qs = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && `${value}`.trim() !== '') {
      qs.set(key, `${value}`)
    }
  })
  return request(`/questions?${qs.toString()}`)
}

export function loadPractice(params = {}) {
  const qs = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && `${value}`.trim() !== '') {
      qs.set(key, `${value}`)
    }
  })
  return request(`/practice?${qs.toString()}`)
}

export function submitPractice(payload) {
  return request('/practice/submit', {
    method: 'POST',
    body: JSON.stringify(payload)
  })
}

export function nextPractice(payload) {
  return request('/practice/next', {
    method: 'POST',
    body: JSON.stringify(payload)
  })
}

export function switchAccount(payload) {
  return request('/switch-account', {
    method: 'POST',
    body: JSON.stringify(payload)
  })
}

export function switchLibrarySet(payload) {
  return request('/switch-library', {
    method: 'POST',
    body: JSON.stringify(payload)
  })
}

export function createAccount(payload) {
  return request('/accounts/create', {
    method: 'POST',
    body: JSON.stringify(payload)
  })
}

export function createLibrarySet(payload) {
  return request('/library-sets/create', {
    method: 'POST',
    body: JSON.stringify(payload)
  })
}

export function loadAccounts() {
  return request('/accounts')
}

export function loadLibrarySets(accountId) {
  const qs = accountId ? `?account_id=${encodeURIComponent(accountId)}` : ''
  return request(`/library-sets${qs}`)
}

export function importQuestions(formData) {
  return request('/import', { method: 'POST', body: formData })
}
