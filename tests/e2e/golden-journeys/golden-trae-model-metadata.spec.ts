import { expect, test, type Page } from '@stablyai/playwright-test'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

declare global {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- Window augmentation requires declaration merging.
  interface Window {
    __orcaComponentFixtureHost?: {
      render(id: string, theme: 'light' | 'dark'): Promise<void>
    }
  }
}

test.use({
  headless: true,
  launchOptions: process.env.ORCA_FIXTURES_BROWSER
    ? { executablePath: process.env.ORCA_FIXTURES_BROWSER }
    : {}
})

let fixtureUrl: string
test.beforeAll(() => {
  const output = execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      'import {pathToFileURL} from "node:url"; const {ensureFixtureServer}=await import(pathToFileURL(process.argv[1]).href); console.log(JSON.stringify(await ensureFixtureServer()))',
      resolve('config/scripts/component-fixtures/fixture-server-client.mjs')
    ],
    { encoding: 'utf8', timeout: 60_000 }
  )
  fixtureUrl = JSON.parse(output).url
})

async function renderTraePicker(page: Page, variant: string, theme: 'light' | 'dark') {
  await page.goto(`${fixtureUrl}/fixtures.html?worker=1`)
  await page.waitForFunction(() => Boolean(window.__orcaComponentFixtureHost))
  await page.evaluate(
    ([id, appearance]) => window.__orcaComponentFixtureHost!.render(id, appearance),
    [`native-chat/session/options/controls/NativeChatTraeModels:${variant}`, theme] as const
  )
  await expect(page.locator('html')).toHaveAttribute('data-fixture-state', 'ready')
}

for (const [width, variant] of [
  [320, 'narrow'],
  [390, 'medium'],
  [720, 'wide']
] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`Trae model information at ${width}px ${theme} @trae-model-metadata-golden`, async ({
      page
    }) => {
      await page.setViewportSize({ width, height: 900 })
      await renderTraePicker(page, variant, theme)
      const rows = page.locator('[cmdk-item]')
      const first = rows.filter({ hasText: 'GPT-6.1-Sol' })
      const second = rows.filter({ hasText: 'GPT-6-Astra' })
      await expect(first).toContainText('Model load: 52%')
      await expect(first).toContainText('7.5x')
      await expect(first).toContainText('85% used')
      await expect(second).toContainText('Model load: 352%')
      await expect(second).toContainText('45.0x')
      await expect(second).toContainText('30% used')
      const firstBox = await first.boundingBox()
      const secondBox = await second.boundingBox()
      expect(firstBox).not.toBeNull()
      expect(secondBox).not.toBeNull()
      expect(firstBox!.y + firstBox!.height).toBeLessThanOrEqual(secondBox!.y)
      await page.locator('[cmdk-input]').fill('GPT-6.1-Sol')
      await expect(rows.filter({ hasText: 'GPT-6.1-Sol' })).toContainText('Model load: 52%')
      await expect(rows.filter({ hasText: 'GPT-6.1-Sol' })).toContainText('7.5x')
      await page.locator('[cmdk-input]').fill('')
      await expect(second).toContainText('Model load: 352%')
      await expect(second).toContainText('45.0x')
      await second.click()
      await expect(
        page.locator('#component-fixture-frame').getByRole('button', { name: /GPT-6-Astra/ })
      ).toBeVisible()
      await page.keyboard.press('Escape')
    })
  }
}

test('Trae context choices carry through the chat model picker', async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 900 })
  await renderTraePicker(page, 'standardContext', 'light')
  const frame = page.locator('#component-fixture-frame')
  const context = page.getByRole('radiogroup', { name: 'Context' })
  const standard = context.getByRole('radio', { name: 'Standard' })
  const max = context.getByRole('radio', { name: 'Max' })
  await expect(standard).toBeChecked()
  await max.click()
  const maxPill = frame.getByRole('button', { name: /Large model.*Max/ })
  await expect(maxPill).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(context).toBeHidden()
  await maxPill.click()
  await expect(max).toBeChecked()
  await standard.click()
  await expect(frame.getByRole('button', { name: /Large model.*Standard/ })).toBeVisible()
})
