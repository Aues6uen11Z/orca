import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { runProcess } from '@orca/process-host'
import { expect } from '@stablyai/playwright-test'
import { test } from '../desktop/electron-fixtures/orca-app'
import { waitForSessionReady } from '../desktop/renderer-probes/store'
import { startHiddenRendererFrameCapture } from '../desktop/electron-fixtures/hidden-renderer-frame-capture'

test.use({ minimumSeededWorktreeCount: 1 })

test('@golden follows a Go definition into another file with the host gopls', async ({
  orcaPage,
  testRepoPath
}, testInfo) => {
  const available = await runProcess({
    program: 'gopls',
    args: ['version'],
    timeoutMs: 5_000
  }).catch(() => null)
  test.skip(!available || available.code !== 0, 'gopls must be installed on the execution host')
  await orcaPage.setViewportSize({ width: 1280, height: 800 })
  mkdirSync(path.join(testRepoPath, 'calc'), { recursive: true })
  writeFileSync(
    path.join(testRepoPath, 'go.mod'),
    'module example.com/orca-navigation\n\ngo 1.23.0\n'
  )
  writeFileSync(
    path.join(testRepoPath, 'main.go'),
    'package main\n\nimport "example.com/orca-navigation/calc"\n\nfunc main() {\n    _ = calc.Double(21)\n}\n'
  )
  writeFileSync(
    path.join(testRepoPath, 'calc/value.go'),
    'package calc\n\nfunc Double(value int) int {\n    return value * 2\n}\n'
  )
  await waitForSessionReady(orcaPage)
  await orcaPage.evaluate(async () => {
    await window.__store!.getState().updateSettings({ pluginSystemEnabled: true })
  })
  await expect
    .poll(
      () =>
        orcaPage.evaluate(async () =>
          (await window.api.plugins.list()).some(
            (entry) => entry.pluginKey === 'stablyai.go-navigation'
          )
        ),
      { timeout: 30_000 }
    )
    .toBe(true)
  await orcaPage.evaluate(async () => {
    const plugins = await window.api.plugins.list()
    const go = plugins.find((entry) => entry.pluginKey === 'stablyai.go-navigation')
    if (!go?.consentFingerprint) {
      throw new Error('Bundled Go Navigation plugin is unavailable')
    }
    await window.api.plugins.consent({
      pluginKey: go.pluginKey,
      reviewedFingerprint: go.consentFingerprint,
      decision: 'approve'
    })
    await window.api.plugins.setEnabled({ pluginKey: go.pluginKey, enabled: true })
  })
  await expect
    .poll(() =>
      orcaPage.evaluate(async () => {
        const list = window.api.plugins.languageServersList
        if (!list) {
          throw new Error('Language navigation bridge is unavailable')
        }
        return (await list()).some((provider) => provider.documents['.go'] === 'go')
      })
    )
    .toBe(true)
  await orcaPage.evaluate(
    (filePath) => {
      const state = window.__store!.getState()
      state.openFile({
        filePath,
        relativePath: 'main.go',
        worktreeId: state.activeWorktreeId!,
        language: 'go',
        mode: 'edit'
      })
    },
    path.join(testRepoPath, 'main.go')
  )
  const capture = await startHiddenRendererFrameCapture(orcaPage)
  try {
    const editor = orcaPage.locator('.monaco-editor').last()
    await expect(editor).toBeVisible()
    const call = editor.locator('.view-line').filter({ hasText: 'calc.Double' })
    await expect(call).toBeVisible()
    const point = await call.evaluate((line) => {
      const nodes = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)
      for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
        const start = node.textContent?.indexOf('Double') ?? -1
        if (start < 0) {
          continue
        }
        const range = document.createRange()
        range.setStart(node, start + 1)
        range.setEnd(node, start + 2)
        const bounds = range.getBoundingClientRect()
        return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }
      }
      throw new Error('Go call is not rendered')
    })
    await orcaPage.mouse.click(point.x, point.y)
    await orcaPage.keyboard.press('F12')
    await expect(orcaPage.locator('.editor-header-path').first()).toContainText('value.go', {
      timeout: 60_000
    })
    await expect(orcaPage.locator('.monaco-editor').last()).toContainText('func Double')
    await orcaPage.screenshot({ path: testInfo.outputPath('go-definition.png') })
  } finally {
    await capture()
  }
})
