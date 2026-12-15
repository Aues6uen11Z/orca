import { expect, type Page } from '@stablyai/playwright-test'

export async function startHiddenRendererFrameCapture(page: Page): Promise<() => Promise<void>> {
  const cdp = await page.context().newCDPSession(page)
  let stopped = false
  let hasFrame = false
  const acknowledgeFrame = (frame: { sessionId: number }): void => {
    hasFrame = true
    void cdp.send('Page.screencastFrameAck', { sessionId: frame.sessionId }).catch(() => {})
  }
  const handlePageClose = (): void => {
    void stop().catch(() => {})
  }
  const stop = async (): Promise<void> => {
    if (stopped) {
      return
    }
    stopped = true
    try {
      await cdp.send('Page.stopScreencast')
    } finally {
      page.off('close', handlePageClose)
      cdp.off('Page.screencastFrame', acknowledgeFrame)
      await cdp.detach()
    }
  }
  cdp.on('Page.screencastFrame', acknowledgeFrame)
  page.once('close', handlePageClose)
  try {
    await cdp.send('Page.enable')
    await cdp.send('Page.startScreencast', {
      format: 'jpeg',
      quality: 20,
      maxWidth: 640,
      maxHeight: 480
    })
    // A screenshot starts compositing without showing the hidden native window.
    void cdp
      .send('Page.captureScreenshot', { format: 'jpeg', quality: 1 })
      .then(() => {
        hasFrame = true
      })
      .catch(() => {})
    await expect.poll(() => hasFrame, { timeout: 45_000 }).toBe(true)
    return stop
  } catch (error) {
    await stop().catch(() => {})
    throw error
  }
}
