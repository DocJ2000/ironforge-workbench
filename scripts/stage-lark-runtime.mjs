import { cp, mkdir, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'

function candidateCliRoots() {
  const roots = []
  if (process.env.LARK_CLI_SOURCE) roots.push(process.env.LARK_CLI_SOURCE)
  if (process.env.APPDATA) {
    roots.push(
      join(process.env.APPDATA, 'npm', 'node_modules', '@larksuite', 'cli'),
    )
  }
  roots.push(
    'E:/BaiduSyncdisk/Muradin/app/便携版/runtime/node_modules/@larksuite/cli',
  )
  return roots
}

function findCliRoot() {
  const root = candidateCliRoots().find(
    (candidate) =>
      existsSync(join(candidate, 'scripts', 'run.js')) &&
      existsSync(join(candidate, 'bin', 'lark-cli.exe')),
  )
  if (!root) {
    throw new Error(
      '未找到 @larksuite/cli（需要 scripts/run.js 与 bin/lark-cli.exe）。可设置 LARK_CLI_SOURCE 指向 @larksuite/cli 目录。',
    )
  }
  return root
}

function findNodeExecutable() {
  const candidates = [
    process.env.LARK_NODE_EXE,
    basename(process.execPath).toLowerCase() === 'node.exe' ? process.execPath : undefined,
    'E:/BaiduSyncdisk/Muradin/app/便携版/runtime/node.exe',
  ].filter(Boolean)
  const node = candidates.find((candidate) => existsSync(candidate))
  if (!node) {
    throw new Error('未找到 node.exe。可设置 LARK_NODE_EXE 指向 node.exe。')
  }
  return node
}

function shouldSkip(source) {
  return /\.(?:old|log|ndjson)$/i.test(source) || /\.manifest\.json$/i.test(source)
}

const cliRoot = findCliRoot()
const nodeExecutable = findNodeExecutable()
const output = resolve('dist-runtime', 'lark')
await rm(output, { recursive: true, force: true })
await mkdir(join(output, 'node_modules', '@larksuite'), { recursive: true })
await cp(nodeExecutable, join(output, 'node.exe'), { force: true })
await cp(cliRoot, join(output, 'node_modules', '@larksuite', 'cli'), {
  recursive: true,
  force: true,
  filter: (source) => !shouldSkip(source),
})

console.log(`Staged Lark runtime from ${cliRoot}`)
