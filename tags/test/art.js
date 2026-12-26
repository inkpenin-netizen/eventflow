import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--disable-dev-shm-usage'],
})
const page = await browser.newPage({ viewport: { width: 4096, height: 410 } })
await page.setContent(
  '<style>body{margin:0}</style>' +
    readFileSync('docs/reference.svg', 'utf8').replace(
      'expo-logo.webp',
      'data:image/webp;base64,' + readFileSync('../public/assets/expo-logo.webp').toString('base64')
    )
)
await page.screenshot({ path: 'server/reference.png' })
await browser.close()
