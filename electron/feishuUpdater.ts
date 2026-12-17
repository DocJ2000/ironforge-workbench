import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  FEISHU_UPDATE_BASE_TOKEN,
  FEISHU_UPDATE_PROGRAM_KEY,
  FEISHU_UPDATE_TABLE_ID,
} from '../src/domain/updateSource.js'
import type { DesktopUpdater, UpdateInfo } from './updateCoordinator.js'

export interface FeishuUpdateAttachment {
  fileToken: string
  fileName: string
  fileSize: number
}

export interface FeishuUpdateRecord {
  recordId: string
  programName: string
  version: string
  summary: string
  sha256: string
  fileToken: string
  fileName: string
  fileSize: number
}

export interface LarkRunOptions {
  cwd: string
  timeoutMs?: number
  signal?: AbortSignal
  onLine?: (line: string, stream: 'stdout' | 'stderr') => void
}

export interface LarkRunResult {
  exitCode: number
  stdout: string
  stderr: string
}

export type LarkRunner = (args: string[], options: LarkRunOptions) => Promise<LarkRunResult>

export interface FeishuLoginState {
  step: 'idle' | 'app' | 'login' | 'done' | 'error'
  url: string
  qr: string
  error: string
}

export interface FeishuUpdaterOptions {
  userDataPath: string
  packaged: boolean
  currentVersion: string
  appRoot?: string
  resourcesPath?: string
  run?: LarkRunner
  launchInstaller?: (installerPath: string) => void
  pollIntervalMs?: number
}

export class UpdateUserError extends Error {
  readonly needsLogin: boolean

  constructor(message: string, needsLogin = false) {
    super(message)
    this.name = 'UpdateUserError'
    this.needsLogin = needsLogin
  }
}

export function normalizeVersion(value: string) {
  return String(value ?? '').trim().replace(/^v/i, '')
}

function versionParts(version: string) {
  return normalizeVersion(version)
    .split(/[^0-9]+/)
    .filter((part) => part.length > 0)
    .map((part) => Number(part))
}

export function compareVersions(left: string, right: string) {
  const a = versionParts(left)
  const b = versionParts(right)
  const length = Math.max(a.length, b.length)
  for (let index = 0; index < length; index += 1) {
    const x = a[index] ?? 0
    const y = b[index] ?? 0
    if (x !== y) return x > y ? 1 : -1
  }
  return 0
}

function toText(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number') return String(value)
  if (Array.isArray(value)) {
    return value
      .map((item) => (typeof item === 'string' ? item : toText((item as { text?: unknown })?.text)))
      .join('')
  }
  if (value && typeof value === 'object' && 'text' in value) {
    return toText((value as { text?: unknown }).text)
  }
  return ''
}

export function splitSummary(summary: string) {
  return String(summary ?? '')
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/^\s*(?:[-*+•]|\d+[.)、])\s*/, '')
        .trim(),
    )
    .filter((line) => line.length > 0)
}

export function parseUpdateRecords(
  ndjson: string,
  programKey = FEISHU_UPDATE_PROGRAM_KEY,
): FeishuUpdateRecord[] {
  const records: FeishuUpdateRecord[] = []
  for (const rawLine of ndjson.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line.startsWith('{')) continue
    let row: Record<string, unknown>
    try {
      row = JSON.parse(line) as Record<string, unknown>
    } catch {
      continue
    }
    const fields = ((row.fields ?? row) as Record<string, unknown>) || {}
    const programName = toText(fields['程序名']).trim()
    if (!programName.toLowerCase().includes(programKey.toLowerCase())) continue
    const version = normalizeVersion(toText(fields['版本号']))
    if (!version) continue
    const attachments = Array.isArray(fields.EXE)
      ? (fields.EXE as Array<Record<string, unknown>>)
      : []
    const attachment = attachments[0] ?? {}
    const recordId = toText(row.record_id ?? row.recordId)
    records.push({
      recordId,
      programName,
      version,
      summary: toText(fields['作用简述']),
      sha256: toText(fields['SHA256']).trim().toLowerCase(),
      fileToken: toText(attachment.file_token),
      fileName: toText(attachment.name),
      fileSize: Number(attachment.size ?? 0) || 0,
    })
  }
  return records
}

export function selectLatestRecord(records: FeishuUpdateRecord[]) {
  let best: FeishuUpdateRecord | undefined
  for (const record of records) {
    if (!versionParts(record.version).length) continue
    if (!best || compareVersions(record.version, best.version) > 0) best = record
  }
  return best
}

export function resolveLarkRuntime(options: {
  packaged: boolean
  resourcesPath?: string
  appRoot?: string
}) {
  const directories: string[] = []
  if (options.packaged && options.resourcesPath) {
    directories.push(join(options.resourcesPath, 'lark'))
  }
  if (options.appRoot) {
    directories.push(join(options.appRoot, 'dist-runtime', 'lark'))
  }
  directories.push(join(process.cwd(), 'dist-runtime', 'lark'))
  for (const directory of directories) {
    const node = join(directory, 'node.exe')
    const script = join(directory, 'node_modules', '@larksuite', 'cli', 'scripts', 'run.js')
    if (existsSync(node) && existsSync(script)) return { command: node, prefix: [script] }
  }
  if (process.env.APPDATA) {
    const globalScript = join(
      process.env.APPDATA,
      'npm',
      'node_modules',
      '@larksuite',
      'cli',
      'scripts',
      'run.js',
    )
    if (existsSync(globalScript)) return { command: 'node', prefix: [globalScript] }
  }
  const npmCommand = join(process.env.APPDATA ?? '', 'npm', 'lark-cli.cmd')
  if (existsSync(npmCommand)) return { command: npmCommand, prefix: [] }
  return { command: 'lark-cli.cmd', prefix: [] }
}

function cliEnvironment() {
  const env = { ...process.env }
  for (const key of [
    'HTTP_PROXY',
    'HTTPS_PROXY',
    'ALL_PROXY',
    'http_proxy',
    'https_proxy',
    'all_proxy',
    'NODE_USE_ENV_PROXY',
  ]) {
    delete env[key]
  }
  env.LARKSUITE_CLI_NO_UPDATE_NOTIFIER = '1'
  env.LARKSUITE_CLI_NO_SKILLS_NOTIFIER = '1'
  return env
}

function quoteForCmd(value: string) {
  return `"${value.replace(/"/g, '""')}"`
}

export function createLarkRunner(resolve: () => { command: string; prefix: string[] }): LarkRunner {
  return (args, options) =>
    new Promise((resolvePromise, reject) => {
      const runtime = resolve()
      const fullArgs = [...runtime.prefix, ...args]
      const isCmd = /\.(cmd|bat)$/i.test(runtime.command)
      const command = isCmd ? process.env.ComSpec || 'cmd.exe' : runtime.command
      const spawnArgs = isCmd
        ? [
            '/d',
            '/s',
            '/c',
            `"${[quoteForCmd(runtime.command), ...fullArgs.map(quoteForCmd)].join(' ')}"`,
          ]
        : fullArgs
      const child = spawn(command, spawnArgs, {
        cwd: options.cwd,
        env: cliEnvironment(),
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      let stdout = ''
      let stderr = ''
      let settled = false
      const limit = 4 * 1024 * 1024
      const append = (chunk: Buffer, which: 'stdout' | 'stderr') => {
        const text = chunk.toString('utf8')
        if (which === 'stdout') {
          if (stdout.length < limit) stdout += text
        } else if (stderr.length < limit) {
          stderr += text
        }
        options.onLine?.(text, which)
      }
      child.stdout?.on('data', (chunk: Buffer) => append(chunk, 'stdout'))
      child.stderr?.on('data', (chunk: Buffer) => append(chunk, 'stderr'))
      const timer = setTimeout(() => {
        if (settled) return
        settled = true
        child.kill()
        reject(new Error('lark-cli 调用超时'))
      }, options.timeoutMs ?? 120_000)
      timer.unref?.()
      const onAbort = () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        child.kill()
        reject(new Error('操作已取消'))
      }
      options.signal?.addEventListener('abort', onAbort, { once: true })
      child.once('error', (error) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        options.signal?.removeEventListener('abort', onAbort)
        reject(error)
      })
      child.once('close', (code) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        options.signal?.removeEventListener('abort', onAbort)
        resolvePromise({ exitCode: code ?? 1, stdout, stderr })
      })
    })
}

async function sha256File(path: string) {
  const hash = createHash('sha256')
  const data = await readFile(path)
  hash.update(data)
  return hash.digest('hex').toLowerCase()
}

function parseJson(text: string): Record<string, unknown> | null {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    return JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>
  } catch {
    return null
  }
}

export class FeishuUpdater extends EventEmitter implements DesktopUpdater {
  autoDownload = false
  autoInstallOnAppQuit = false
  fullChangelog = true

  private readonly userDataPath: string
  private readonly currentVersion: string
  private readonly run: LarkRunner
  private readonly launchInstaller?: (installerPath: string) => void
  private readonly pollIntervalMs: number
  private readonly configPath: string
  private pending?: FeishuUpdateRecord
  private downloadedPath?: string
  private login: FeishuLoginState = { step: 'idle', url: '', qr: '', error: '' }
  private loginAbort?: AbortController
  private loginRunning = false

  constructor(options: FeishuUpdaterOptions) {
    super()
    this.userDataPath = options.userDataPath
    this.currentVersion = options.currentVersion
    this.pollIntervalMs = options.pollIntervalMs ?? 400
    this.launchInstaller = options.launchInstaller
    this.configPath = join(homedir(), '.lark-cli', 'config.json')
    const runtime = resolveLarkRuntime({
      packaged: options.packaged,
      resourcesPath: options.resourcesPath,
      appRoot: options.appRoot,
    })
    this.run = options.run ?? createLarkRunner(() => runtime)
  }

  loginState(): FeishuLoginState {
    return { ...this.login }
  }

  private setLogin(next: Partial<FeishuLoginState>) {
    this.login = { ...this.login, ...next }
  }

  async currentLogin(): Promise<{ configured: boolean; loggedIn: boolean; name?: string }> {
    const configured = existsSync(this.configPath)
    if (!configured) return { configured: false, loggedIn: false }
    try {
      const result = await this.run(['auth', 'status'], {
        cwd: this.userDataPath,
        timeoutMs: 40_000,
      })
      const json = parseJson(result.stdout || result.stderr)
      const user = ((json?.identities as Record<string, unknown> | undefined)?.user ?? {}) as Record<
        string,
        unknown
      >
      const loggedIn =
        (user.status === 'ready' || user.status === 'needs_refresh') &&
        user.available !== false
      return {
        configured: true,
        loggedIn,
        name: typeof user.userName === 'string' ? user.userName : undefined,
      }
    } catch {
      return { configured: true, loggedIn: false }
    }
  }

  async startLogin(): Promise<FeishuLoginState> {
    this.loginAbort?.abort()
    const controller = new AbortController()
    this.loginAbort = controller
    this.loginRunning = false
    this.setLogin({ step: 'idle', url: '', qr: '', error: '' })
    if (existsSync(this.configPath)) {
      await this.startDeviceLogin(controller.signal)
    } else {
      void this.startConfigInit(controller.signal)
    }
    return this.loginState()
  }

  private async startConfigInit(signal: AbortSignal) {
    this.setLogin({ step: 'app', url: '', qr: '', error: '' })
    let shownUrl = ''
    try {
      const result = await this.run(['config', 'init', '--new', '--force-init'], {
        cwd: this.userDataPath,
        timeoutMs: 600_000,
        signal,
        onLine: (text) => {
          if (shownUrl) return
          const match = text.match(/https:\/\/open\.feishu\.cn\/page\/cli\S+/)
          if (match) {
            shownUrl = match[0]
            void this.showLoginUrl('app', match[0], signal)
          }
        },
      })
      if (signal.aborted) return
      if (result.exitCode !== 0) {
        this.setLogin({ step: 'error', error: '扫码配置没有完成，请重新扫码。' })
        return
      }
      await this.startDeviceLogin(signal)
    } catch {
      if (!signal.aborted) {
        this.setLogin({ step: 'error', error: '连接飞书失败，请稍后重试。' })
      }
    }
  }

  private async startDeviceLogin(signal: AbortSignal) {
    this.setLogin({ step: 'login', url: '', qr: '', error: '' })
    try {
      const result = await this.run(
        ['auth', 'login', '--no-wait', '--json', '--domain', 'base,drive'],
        { cwd: this.userDataPath, timeoutMs: 90_000, signal },
      )
      const json = parseJson(result.stdout)
      const url = String(json?.verification_url ?? json?.verificationUrl ?? '')
      const code = String(json?.device_code ?? json?.deviceCode ?? '')
      if (!url || !code) {
        this.setLogin({ step: 'error', error: '获取登录二维码失败，请重试。' })
        return
      }
      await this.showLoginUrl('login', url, signal)
      void this.pollDeviceLogin(code, signal)
    } catch {
      if (!signal.aborted) {
        this.setLogin({ step: 'error', error: '获取登录二维码失败，请重试。' })
      }
    }
  }

  private async showLoginUrl(step: 'app' | 'login', url: string, signal: AbortSignal) {
    this.setLogin({ step, url, qr: '', error: '' })
    try {
      const fileName = 'feishu-login-qr.png'
      const result = await this.run(
        ['auth', 'qrcode', '--output', fileName, '--size', '320', url],
        { cwd: this.userDataPath, timeoutMs: 40_000, signal },
      )
      if (result.exitCode !== 0) return
      const png = await readFile(join(this.userDataPath, fileName))
      await rm(join(this.userDataPath, fileName), { force: true })
      if (!signal.aborted && this.login.url === url) {
        this.setLogin({ qr: `data:image/png;base64,${png.toString('base64')}` })
      }
    } catch {
      // 二维码生成失败时，界面仍可展示浏览器登录链接。
    }
  }

  private async pollDeviceLogin(code: string, signal: AbortSignal) {
    if (this.loginRunning) return
    this.loginRunning = true
    try {
      const result = await this.run(
        ['auth', 'login', '--device-code', code, '--json'],
        { cwd: this.userDataPath, timeoutMs: 600_000, signal },
      )
      if (signal.aborted) return
      if (result.exitCode === 0) {
        this.setLogin({ step: 'done', url: '', qr: '', error: '' })
      } else {
        this.setLogin({ step: 'error', error: '登录未完成或已超时，请重新扫码。' })
      }
    } catch {
      if (!signal.aborted) {
        this.setLogin({ step: 'error', error: '登录未完成或已超时，请重新扫码。' })
      }
    } finally {
      this.loginRunning = false
    }
  }

  async checkForUpdates(): Promise<void> {
    this.emit('checking-for-update')
    try {
      const login = await this.currentLogin()
      if (!login.loggedIn) {
        throw new UpdateUserError(
          login.configured
            ? '飞书登录已失效，请点「连接飞书」重新授权后再检查更新。'
            : '需要连接飞书后才能检查更新。',
          true,
        )
      }
      await mkdir(this.userDataPath, { recursive: true })
      const listName = 'update-records.ndjson'
      const result = await this.run(
        [
          'base',
          '+record-list',
          '--base-token',
          FEISHU_UPDATE_BASE_TOKEN,
          '--table-id',
          FEISHU_UPDATE_TABLE_ID,
          '--as',
          'user',
          '--format',
          'ndjson',
          '--output',
          listName,
          '--overwrite',
        ],
        { cwd: this.userDataPath, timeoutMs: 120_000 },
      )
      if (result.exitCode !== 0) {
        throw new UpdateUserError('检查更新失败：无法读取飞书更新登记表，请检查网络或权限后重试。')
      }
      const ndjson = await readFile(join(this.userDataPath, listName), 'utf8')
      await rm(join(this.userDataPath, listName), { force: true })
      const latest = selectLatestRecord(parseUpdateRecords(ndjson))
      if (!latest) {
        throw new UpdateUserError('飞书更新登记表里还没有铁炉堡工作台的更新记录。')
      }
      if (compareVersions(latest.version, this.currentVersion) <= 0) {
        this.pending = undefined
        this.emit('update-not-available', { version: latest.version })
        return
      }
      this.pending = latest
      const info: UpdateInfo = {
        version: latest.version,
        releaseNotes: latest.summary,
      }
      this.emit('update-available', info)
    } catch (error) {
      this.emit('error', error instanceof Error ? error : new Error('检查更新失败'))
    }
  }

  async downloadUpdate(): Promise<void> {
    const candidate = this.pending
    if (!candidate) {
      throw new UpdateUserError('当前没有可下载的新版本。')
    }
    if (!/^[a-f0-9]{64}$/.test(candidate.sha256)) {
      throw new UpdateUserError('云端更新记录缺少 SHA256 校验值，已停止下载，请联系维护人补全。')
    }
    if (!candidate.fileToken) {
      throw new UpdateUserError('云端更新记录没有安装包附件，请联系维护人补全。')
    }
    const safeVersion = candidate.version.replace(/[^0-9A-Za-z._-]/g, '_')
    const fileName = `ironforge-update-${safeVersion}.exe`
    const destination = join(this.userDataPath, fileName)
    await rm(destination, { force: true })
    let lastPercent = -1
    const timer = setInterval(() => {
      void stat(destination)
        .then((info) => {
          if (!candidate.fileSize) return
          const percent = Math.min(99, Math.round((info.size / candidate.fileSize) * 100))
          if (percent !== lastPercent) {
            lastPercent = percent
            this.emit('download-progress', { percent })
          }
        })
        .catch(() => undefined)
    }, this.pollIntervalMs)
    try {
      const result = await this.run(
        [
          'base',
          '+record-download-attachment',
          '--base-token',
          FEISHU_UPDATE_BASE_TOKEN,
          '--table-id',
          FEISHU_UPDATE_TABLE_ID,
          '--record-id',
          candidate.recordId,
          '--file-token',
          candidate.fileToken,
          '--output',
          fileName,
          '--overwrite',
          '--as',
          'user',
          '--format',
          'json',
        ],
        { cwd: this.userDataPath, timeoutMs: 900_000 },
      )
      if (result.exitCode !== 0) {
        throw new UpdateUserError('更新包下载失败，请检查网络或飞书权限后重试。')
      }
      const info = await stat(destination).catch(() => null)
      if (!info?.isFile() || info.size < 1024 * 1024) {
        throw new UpdateUserError('下载的安装包不完整，已删除，请重试。')
      }
      if (candidate.fileSize > 0 && info.size !== candidate.fileSize) {
        await rm(destination, { force: true })
        throw new UpdateUserError('下载的安装包大小与登记不一致，已删除，请重试。')
      }
      const digest = await sha256File(destination)
      if (digest !== candidate.sha256) {
        await rm(destination, { force: true })
        throw new UpdateUserError('安装包校验失败（SHA256 不匹配），已删除下载文件，请重试。')
      }
      this.downloadedPath = destination
      this.emit('download-progress', { percent: 100 })
      this.emit('update-downloaded', { version: candidate.version })
    } finally {
      clearInterval(timer)
    }
  }

  quitAndInstall(): void {
    if (!this.downloadedPath) return
    this.launchInstaller?.(this.downloadedPath)
  }
}
