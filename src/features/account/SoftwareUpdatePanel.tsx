import { Download, ExternalLink, QrCode, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import {
  updateClient,
  type FeishuLoginState,
  type UpdateStatus,
} from '../../data/updateClient'
import { notificationClient } from '../../data/notificationClient'
import { FEISHU_UPDATE_WEB_URL } from '../../domain/updateSource'

interface UpdateClient {
  status: () => Promise<UpdateStatus>
  check: () => Promise<UpdateStatus>
  download: () => Promise<UpdateStatus>
  install: () => Promise<UpdateStatus>
  feishuLogin?: () => Promise<FeishuLoginState>
  feishuLoginStatus?: () => Promise<FeishuLoginState>
}

const labels: Record<UpdateStatus['phase'], string> = {
  unavailable: '当前是网页预览，不能检查更新',
  idle: '已经可以检查新版本',
  checking: '正在检查新版本',
  available: '发现新版本',
  downloading: '正在下载新版本',
  ready: '新版本已经准备好',
  error: '本次更新没有完成',
}

export function SoftwareUpdatePanel({
  client = updateClient,
}: {
  client?: UpdateClient
}) {
  const [status, setStatus] = useState<UpdateStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [login, setLogin] = useState<FeishuLoginState | null>(null)
  const [loginBusy, setLoginBusy] = useState(false)

  useEffect(() => {
    void client.status().then(setStatus)
  }, [client])

  const run = useCallback(async (action: () => Promise<UpdateStatus>) => {
    setBusy(true)
    try {
      setStatus(await action())
    } catch (cause) {
      setStatus((current) => ({
        phase: 'error',
        currentVersion: current?.currentVersion ?? '未知',
        message: cause instanceof Error ? cause.message : '操作没有完成，请稍后重试',
      }))
    } finally {
      setBusy(false)
    }
  }, [])

  async function startFeishuLogin() {
    if (!client.feishuLogin) return
    setLoginBusy(true)
    setLogin(null)
    try {
      setLogin(await client.feishuLogin())
    } catch (cause) {
      setLogin({
        step: 'error',
        url: '',
        qr: '',
        error: cause instanceof Error ? cause.message : '连接飞书失败，请稍后重试。',
      })
    } finally {
      setLoginBusy(false)
    }
  }

  useEffect(() => {
    if (!login || login.step === 'done' || login.step === 'error' || !client.feishuLoginStatus) {
      return
    }
    let cancelled = false
    const timer = window.setInterval(() => {
      void client
        .feishuLoginStatus?.()
        .then((next) => {
          if (cancelled) return
          setLogin((current) =>
            current &&
            current.step === next.step &&
            current.url === next.url &&
            current.qr === next.qr &&
            current.error === next.error
              ? current
              : next,
          )
          if (next.step === 'done') {
            window.clearInterval(timer)
            void run(client.check).then(() => {
              setLogin((current) => (current?.step === 'done' ? null : current))
            })
          }
        })
        .catch(() => undefined)
    }, 1000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [client, run, login])

  async function downloadUpdate() {
    setBusy(true)
    setStatus((current) => ({
      phase: 'downloading',
      currentVersion: current?.currentVersion ?? '未知',
      availableVersion: current?.availableVersion,
      progress: 0,
    }))
    const timer = window.setInterval(() => {
      void client.status().then((next) => {
        if (next.phase === 'downloading' || next.phase === 'ready' || next.phase === 'error') {
          setStatus(next)
        }
      }).catch(() => {
        // The active download call remains authoritative.
      })
    }, 500)
    try {
      const next = await client.download()
      setStatus(next)
      if (next.phase === 'ready') {
        void notificationClient.show('新版本已经下载完成', '返回软件，点击“重启并安装”即可完成更新。')
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : '下载没有完成，请稍后重试'
      setStatus((current) => ({
        phase: 'error',
        currentVersion: current?.currentVersion ?? '未知',
        message,
      }))
      void notificationClient.show('新版本下载失败', message)
    } finally {
      window.clearInterval(timer)
      setBusy(false)
    }
  }

  const loginVisible = Boolean(login && login.step !== 'done')
  const needsLogin = Boolean(status?.needsLogin || loginVisible)

  return (
    <section className="connection-section software-update-panel">
      <header>
        <span className="connection-icon"><RefreshCw size={21} /></span>
        <div>
          <h2>软件更新</h2>
          <p>检查不会修改任何项目；安装前会自动备份软件设置。</p>
        </div>
      </header>
      <div className="connection-form">
        <strong>{status ? `当前版本 ${status.currentVersion}` : '正在读取版本'}</strong>
        <p>
          {status?.phase === 'available' && status.availableVersion
            ? `发现新版本 ${status.availableVersion}`
            : status?.phase === 'downloading'
              ? `已下载 ${status.progress ?? 0}%`
              : status?.message ?? (status ? labels[status.phase] : '请稍候')}
        </p>
        {loginVisible && login ? (
          <section className="update-feishu-login" aria-live="polite">
            <strong>
              {login.step === 'app'
                ? '连接飞书（第 1 步，共 2 步）'
                : login.step === 'login'
                  ? '连接飞书（第 2 步，共 2 步）'
                  : login.step === 'error'
                    ? '连接飞书没有完成'
                    : '正在连接飞书'}
            </strong>
            <p>
              {login.step === 'error'
                ? login.error
                : login.step === 'app'
                  ? '请在弹出的飞书页面扫码并确认创建应用授权；完成后会自动进行下一步。'
                  : login.step === 'login'
                    ? '请用飞书扫描下面的二维码，并在手机上确认登录。'
                    : '正在准备飞书登录二维码，请稍候。'}
            </p>
            {login.qr ? (
              <img
                alt="飞书登录二维码"
                className="update-feishu-login__qr"
                src={login.qr}
              />
            ) : null}
            {login.url && login.step !== 'error' ? (
              <a
                className="update-feishu-login__link"
                href={login.url}
                rel="noreferrer"
                target="_blank"
              >
                <ExternalLink size={15} />
                {login.qr ? '二维码扫不了？在浏览器中打开' : '在浏览器中打开登录页面'}
              </a>
            ) : null}
          </section>
        ) : null}
        {status?.phase === 'downloading' ? (
          <div className="update-download-progress">
            <progress aria-label="新版本下载进度" max="100" value={status.progress ?? 0} />
            <span>正在下载 {status.progress ?? 0}%</span>
            <small>可以继续查看其他页面，下载完成后软件会提醒你。</small>
          </div>
        ) : null}
        {status?.phase === 'available' && status.releases?.length ? (
          <section className="update-release-notes">
            <strong>这次更新了什么</strong>
            {status.releases.length > 1 ? <p>本次将跨 {status.releases.length} 个版本更新，一次安装即可完成。</p> : null}
            {status.releases.map((release, index) => (
              <details key={release.version} open={index === 0}>
                <summary>版本 {release.version}</summary>
                <ul>
                  {release.notes.map((note) => <li key={note}>{note}</li>)}
                </ul>
              </details>
            ))}
          </section>
        ) : null}
        {status?.phase === 'available' && !status.releases?.length ? (
          <p className="update-release-notes__missing">暂时没拿到完整更新说明，但仍可以正常下载安装。</p>
        ) : null}
      </div>
      <footer className="software-update-panel__footer">
        <a
          className="button button--secondary software-update-panel__link"
          href={FEISHU_UPDATE_WEB_URL}
          rel="noreferrer"
          target="_blank"
        >
          <ExternalLink size={17} />
          飞书更新登记表
        </a>
        {needsLogin ? (
          <button
            className="button button--primary"
            disabled={loginBusy}
            onClick={() => void startFeishuLogin()}
            type="button"
          >
            <QrCode size={17} />
            {loginBusy ? '正在生成登录二维码' : loginVisible ? '重新扫码' : '连接飞书'}
          </button>
        ) : status?.phase === 'available' ? (
          <button
            className="button button--primary"
            disabled={busy}
            onClick={() => void downloadUpdate()}
            type="button"
          >
            <Download size={17} />
            下载新版本
          </button>
        ) : status?.phase === 'downloading' ? (
          <button className="button button--primary" disabled type="button">
            <Download size={17} />
            正在下载 {status.progress ?? 0}%
          </button>
        ) : status?.phase === 'ready' ? (
          <button
            className="button button--primary"
            disabled={busy}
            onClick={() => void run(client.install)}
            type="button"
          >
            重启并安装
          </button>
        ) : (
          <button
            className="button button--secondary"
            disabled={busy || status?.phase === 'unavailable'}
            onClick={() => void run(client.check)}
            type="button"
          >
            <RefreshCw size={17} />
            {busy ? '正在检查，请稍候' : '检查新版本'}
          </button>
        )}
      </footer>
    </section>
  )
}
