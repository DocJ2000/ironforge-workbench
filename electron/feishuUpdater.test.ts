import { describe, expect, it } from 'vitest'
import {
  UpdateUserError,
  compareVersions,
  normalizeVersion,
  parseUpdateRecords,
  selectLatestRecord,
  splitSummary,
} from './feishuUpdater'
import { UpdateCoordinator } from './updateCoordinator'
import { EventEmitter } from 'node:events'
import { vi } from 'vitest'

describe('Feishu update registry parsing', () => {
  it('keeps only the Ironforge record and reads its attachment, version and SHA256', () => {
    const ndjson = [
      JSON.stringify({
        record_id: 'rec-muradin',
        fields: {
          程序名: 'Muradin 测试项目管理器',
          版本号: '3.0.4',
          EXE: [{ file_token: 'tok-muradin', name: 'Muradin.exe', size: 73227202 }],
          SHA256: 'aaaa',
        },
      }),
      JSON.stringify({
        record_id: 'rec-ironforge',
        fields: {
          程序名: 'ironforge-workbench 工程师工作台',
          版本号: 'v0.1.30',
          作用简述: '- 修复登录失败\n- 优化下载',
          EXE: [{ file_token: 'tok-if', name: 'ironforge-workbench-Setup.exe', size: 229000000 }],
          SHA256: '  ABCDEF0123456789 ',
        },
      }),
      'not json',
    ].join('\n')

    const records = parseUpdateRecords(ndjson, 'ironforge-workbench')

    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({
      recordId: 'rec-ironforge',
      version: '0.1.30',
      sha256: 'abcdef0123456789',
      fileToken: 'tok-if',
      fileSize: 229000000,
    })
    expect(splitSummary(records[0].summary)).toEqual(['修复登录失败', '优化下载'])
  })

  it('compares versions numerically and selects the latest record', () => {
    expect(normalizeVersion('v0.1.29')).toBe('0.1.29')
    expect(compareVersions('0.1.29', '0.1.28')).toBe(1)
    expect(compareVersions('0.1.9', '0.1.10')).toBe(-1)
    expect(compareVersions('v0.2', '0.2.0')).toBe(0)

    const latest = selectLatestRecord([
      { recordId: 'a', programName: 'ironforge', version: '0.1.9', summary: '', sha256: '', fileToken: '', fileName: '', fileSize: 0 },
      { recordId: 'b', programName: 'ironforge', version: '0.1.10', summary: '', sha256: '', fileToken: '', fileName: '', fileSize: 0 },
      { recordId: 'c', programName: 'ironforge', version: '', summary: '', sha256: '', fileToken: '', fileName: '', fileSize: 0 },
    ])
    expect(latest?.recordId).toBe('b')
  })
})

describe('UpdateCoordinator with Feishu login errors', () => {
  it('passes the login prompt through and skips automatic retries until signed in', async () => {
    vi.useFakeTimers()
    class FakeUpdater extends EventEmitter {
      autoDownload = true
      autoInstallOnAppQuit = true
      checkForUpdates = vi.fn().mockImplementation(async () => {
        this.emit('error', new UpdateUserError('需要连接飞书后才能检查更新。', true))
      })
      downloadUpdate = vi.fn().mockResolvedValue(undefined)
      quitAndInstall = vi.fn()
    }
    const updater = new FakeUpdater()
    const coordinator = new UpdateCoordinator({
      updater,
      packaged: true,
      currentVersion: '0.1.28',
      beforeInstall: vi.fn(),
    })
    coordinator.startPeriodicChecks()

    await coordinator.check()
    expect(coordinator.status()).toMatchObject({
      phase: 'error',
      needsLogin: true,
      message: '需要连接飞书后才能检查更新。',
    })

    await vi.advanceTimersByTimeAsync(6 * 60 * 60 * 1000)
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })
})
