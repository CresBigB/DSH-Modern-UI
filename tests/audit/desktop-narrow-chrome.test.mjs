import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { afterAll, test } from 'vitest'
import { overlayTopMargin } from '../../packages/modern-ui/src/vendor/primitives/overlay-top-margin.ts'

const root = process.env.AUDIT_SOURCE_ROOT ?? path.resolve(import.meta.dirname, '../..')
const css = await Promise.all(
  ['layout/AppFrame.module.css', 'sidebar/client/SidebarRoot.module.css', 'primitives/ImageLightbox.module.css'].map(async file =>
    (await readFile(path.join(root, 'packages/modern-ui/src/vendor', file), 'utf8')).replace(/:global\(([^)]+)\)/g, '$1'),
  ),
)
const executablePath = process.env.MODERN_UI_BROWSER
const browser = await chromium.launch(executablePath ? { executablePath } : existsSync(chromium.executablePath()) ? {} : { channel: 'msedge' })
afterAll(() => browser.close())

test.each([
  ['darwin', 48, 0],
  ['win32', 40, 40],
  ['web', 0, 0],
])('%s keeps narrow navigation and its drawer clear of visible window chrome', async (platform, windowedTop, fullscreenTop) => {
  const page = await browser.newPage({ viewport: { width: 520, height: 640 } })
  try {
    await page.setContent(`<style>${css.join('\n')}html,body{height:100%;margin:0}</style>
      <div class="frame" data-mobile-layout style="grid-template-columns:0 1fr 0">
        <div class="sidebarCol"><nav class="mobileNavigation"><button>Open</button></nav>
          <aside class="root" data-mobile-drawer data-drawer-open></aside></div>
        <main class="centerCol"></main>
      </div>
      <div class="backdrop"><div class="stage"></div></div>`)
    await page.evaluate(platform => {
      const html = document.documentElement
      if (platform !== 'web') html.dataset.platform = platform
      if (platform === 'win32') {
        html.dataset.windowsTitlebar = ''
        html.style.setProperty('--dsh-windows-titlebar-height', '40px')
      }
    }, platform)
    for (const fullscreen of [false, true, false]) {
      await page.evaluate(value => document.documentElement.toggleAttribute('data-fullscreen', value), fullscreen)
      const top = fullscreen ? fullscreenTop : windowedTop
      const nav = await page.locator('nav').boundingBox()
      const drawer = await page.locator('aside').boundingBox()
      assert.equal(await page.evaluate(overlayTopMargin, 12), platform === 'web' ? 12 : top + 20)
      assert.equal(nav.y, top)
      assert.equal(drawer.y, top)
      assert.equal(drawer.y + drawer.height, 640)
      assert.equal((await page.locator('main').boundingBox()).y, nav.y + nav.height)
      assert.equal((await page.locator('.stage').boundingBox()).y, top)
    }
    if (platform === 'win32') {
      await page.setViewportSize({ width: 1280, height: 820 })
      await page.locator('.frame').evaluate(el => el.removeAttribute('data-mobile-layout'))
      for (const fullscreen of [false, true, false]) {
        await page.evaluate(value => document.documentElement.toggleAttribute('data-fullscreen', value), fullscreen)
        assert.equal((await page.locator('main').boundingBox()).y, 40)
        assert.equal((await page.locator('.stage').boundingBox()).y, 40)
      }
      await page.evaluate(() => document.documentElement.style.setProperty('--dsh-windows-titlebar-height', '0px'))
      assert.equal((await page.locator('.stage').boundingBox()).y, 0)
    }
  } finally {
    await page.close()
  }
})
