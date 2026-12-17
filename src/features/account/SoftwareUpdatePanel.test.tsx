import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { SoftwareUpdatePanel } from './SoftwareUpdatePanel'

it('shows immediate and live feedback while an update is downloading', async () => {
  vi.useFakeTimers()
  let finishDownload!: (value: {
    phase: 'ready'
    currentVersion: string
    availableVersion: string
  }) => void
  const download = vi.fn().mockReturnValue(new Promise((resolve) => {
    finishDownload = resolve
  }))
  const client = {
    status: vi.fn()
      .mockResolvedValueOnce({
        phase: 'available',
        currentVersion: '1.0.0',
        availableVersion: '1.1.0',
      })
      .mockResolvedValue({
        phase: 'downloading',
        currentVersion: '1.0.0',
        availableVersion: '1.1.0',
        progress: 42,
      }),
    check: vi.fn(),
    download,
    install: vi.fn(),
  }

  render(<SoftwareUpdatePanel client={client} />)
  await act(async () => { await Promise.resolve() })
  fireEvent.click(screen.getByRole('button', { name: '下载新版本' }))
  expect(screen.getByRole('button', { name: '正在下载 0%' })).toBeDisabled()

  await act(async () => {
    await vi.advanceTimersByTimeAsync(600)
  })
  expect(screen.getByRole('button', { name: '正在下载 42%' })).toBeDisabled()
  expect(screen.getByRole('progressbar')).toHaveAttribute('value', '42')

  await act(async () => {
    finishDownload({
      phase: 'ready',
      currentVersion: '1.0.0',
      availableVersion: '1.1.0',
    })
    await Promise.resolve()
  })
  expect(screen.getByRole('button', { name: '重启并安装' })).toBeVisible()
  vi.useRealTimers()
})

it('requires separate clicks to check, download, and install', async () => {
  const client = {
    status: vi.fn().mockResolvedValue({ phase: 'idle', currentVersion: '1.0.0' }),
    check: vi.fn().mockResolvedValue({
      phase: 'available',
      currentVersion: '1.0.0',
      availableVersion: '1.1.0',
      releases: [
        { version: '1.1.0', notes: ['修复登录页面', '文件核对更清楚'] },
      ],
    }),
    download: vi.fn().mockResolvedValue({
      phase: 'ready',
      currentVersion: '1.0.0',
      availableVersion: '1.1.0',
    }),
    install: vi.fn().mockResolvedValue({ phase: 'ready', currentVersion: '1.0.0' }),
  }
  render(<SoftwareUpdatePanel client={client} />)
  await screen.findByText('当前版本 1.0.0')

  fireEvent.click(screen.getByRole('button', { name: '检查新版本' }))
  await screen.findByText('发现新版本 1.1.0')
  expect(screen.getByText('这次更新了什么')).toBeVisible()
  expect(screen.getByText('修复登录页面')).toBeVisible()
  expect(screen.getByText('文件核对更清楚')).toBeVisible()
  expect(client.download).not.toHaveBeenCalled()

  fireEvent.click(screen.getByRole('button', { name: '下载新版本' }))
  await screen.findByRole('button', { name: '重启并安装' })
  expect(client.install).not.toHaveBeenCalled()

  fireEvent.click(screen.getByRole('button', { name: '重启并安装' }))
  await waitFor(() => expect(client.install).toHaveBeenCalledOnce())
})

it('links to the Feishu update registry instead of GitHub', async () => {
  const client = {
    status: vi.fn().mockResolvedValue({ phase: 'idle', currentVersion: '1.0.0' }),
    check: vi.fn(),
    download: vi.fn(),
    install: vi.fn(),
  }

  render(<SoftwareUpdatePanel client={client} />)

  expect(screen.getByRole('link', { name: '飞书更新登记表' })).toHaveAttribute(
    'href',
    'https://tinyphoton.feishu.cn/base/XLuFbEVyBaJbsKsnFdMcXh40n1A?table=tblDdMmlP2JiP0aK&view=vew3AUt2SA',
  )
})

it('asks to connect Feishu with a QR code, then checks again automatically', async () => {
  vi.useFakeTimers()
  const check = vi.fn().mockResolvedValue({
    phase: 'available',
    currentVersion: '0.1.28',
    availableVersion: '0.1.29',
  })
  const client = {
    status: vi.fn().mockResolvedValue({
      phase: 'error',
      currentVersion: '0.1.28',
      message: '需要连接飞书后才能检查更新。',
      needsLogin: true,
    }),
    check,
    download: vi.fn(),
    install: vi.fn(),
    feishuLogin: vi.fn().mockResolvedValue({
      step: 'login',
      url: 'https://example.feishu.cn/device',
      qr: 'data:image/png;base64,AAAA',
      error: '',
    }),
    feishuLoginStatus: vi.fn().mockResolvedValue({
      step: 'done',
      url: '',
      qr: '',
      error: '',
    }),
  }

  render(<SoftwareUpdatePanel client={client} />)
  await act(async () => { await Promise.resolve() })
  expect(screen.getByText('需要连接飞书后才能检查更新。')).toBeVisible()

  fireEvent.click(screen.getByRole('button', { name: '连接飞书' }))
  await act(async () => { await Promise.resolve() })
  expect(screen.getByAltText('飞书登录二维码')).toHaveAttribute(
    'src',
    'data:image/png;base64,AAAA',
  )
  expect(screen.getByRole('link', { name: '二维码扫不了？在浏览器中打开' })).toHaveAttribute(
    'href',
    'https://example.feishu.cn/device',
  )

  await act(async () => {
    await vi.advanceTimersByTimeAsync(1100)
  })
  await act(async () => { await Promise.resolve() })
  expect(client.feishuLoginStatus).toHaveBeenCalled()
  expect(check).toHaveBeenCalledTimes(1)
  expect(screen.getByText('发现新版本 0.1.29')).toBeVisible()
  vi.useRealTimers()
})
