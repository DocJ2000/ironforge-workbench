export type UpdatePhase =
  | 'unavailable'
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'ready'
  | 'error'

export interface UpdateStatus {
  phase: UpdatePhase
  currentVersion: string
  availableVersion?: string
  progress?: number
  message?: string
  needsLogin?: boolean
  releases?: Array<{ version: string; notes: string[] }>
}

export interface FeishuLoginState {
  step: 'idle' | 'app' | 'login' | 'done' | 'error'
  url: string
  qr: string
  error: string
}

const idleLogin: FeishuLoginState = { step: 'idle', url: '', qr: '', error: '' }

const unavailable: UpdateStatus = {
  phase: 'unavailable',
  currentVersion: '网页预览',
  message: '安装正式版本后才能检查更新',
}

export const updateClient = {
  available: () => Boolean(window.ironforgeDesktop?.updates),
  status: () => window.ironforgeDesktop?.updates?.status() ?? Promise.resolve(unavailable),
  check: () => window.ironforgeDesktop?.updates?.check() ?? Promise.resolve(unavailable),
  download: () => window.ironforgeDesktop?.updates?.download() ?? Promise.resolve(unavailable),
  install: () => window.ironforgeDesktop?.updates?.install() ?? Promise.resolve(unavailable),
  feishuLogin: () =>
    window.ironforgeDesktop?.updates?.feishuLogin?.() ?? Promise.resolve(idleLogin),
  feishuLoginStatus: () =>
    window.ironforgeDesktop?.updates?.feishuLoginStatus?.() ?? Promise.resolve(idleLogin),
}
