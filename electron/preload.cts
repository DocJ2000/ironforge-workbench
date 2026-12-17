import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('ironforgeDesktop', {
  platform: process.platform,
  packaged: true,
  notifications: {
    show: (input: { title: string; body: string }) =>
      ipcRenderer.invoke('notifications:show', input),
  },
  credentials: {
    status: (projectId: string) =>
      ipcRenderer.invoke('credentials:status', projectId),
    save: (input: {
      projectId: string
      baseUrl: string
      token: string
      sshKeyPath: string
      sshPassphrase?: string
    }) => ipcRenderer.invoke('credentials:save', input),
    clear: (projectId: string) =>
      ipcRenderer.invoke('credentials:clear', projectId),
  },
  dialogs: {
    chooseDirectory: () => ipcRenderer.invoke('dialog:directory'),
    chooseSshKey: () => ipcRenderer.invoke('dialog:ssh-key'),
  },
  ironforge: {
    open: (url: string) => ipcRenderer.invoke('ironforge:open', url),
  },
  identity: {
    status: (projectId: string) =>
      ipcRenderer.invoke('identity:status', projectId),
    generate: (input: { projectId: string; passphrase?: string }) =>
      ipcRenderer.invoke('identity:generate', input),
    publicKey: (projectId: string) =>
      ipcRenderer.invoke('identity:public-key', projectId),
  },
  updates: {
    status: () => ipcRenderer.invoke('updates:status'),
    check: () => ipcRenderer.invoke('updates:check'),
    download: () => ipcRenderer.invoke('updates:download'),
    install: () => ipcRenderer.invoke('updates:install'),
    feishuLogin: () => ipcRenderer.invoke('updates:feishu-login'),
    feishuLoginStatus: () => ipcRenderer.invoke('updates:feishu-login-status'),
  },
  userData: {
    reset: () => ipcRenderer.invoke('user-data:reset'),
  },
  settings: {
    load: () => ipcRenderer.invoke('settings:load'),
    save: (settings: {
      gitlabUrl: string
      ironforgeUrl: string
      connectionVerified: boolean
    }) => ipcRenderer.invoke('settings:save', settings),
  },
})
