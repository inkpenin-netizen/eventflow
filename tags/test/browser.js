import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
mkdirSync('../.local', { recursive: true })
const dir = mkdtempSync('../.local/browser-'),
  url = 'http://127.0.0.1:3961/'
const host = spawn(process.execPath, ['server/app.js', '--preview'], {
  env: { PATH: process.env.PATH, PORT: 3961, DATA_DIR: dir, HOST: '127.0.0.1' },
  stdio: 'inherit',
})
let browser, page
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--disable-dev-shm-usage'],
  })
  page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => {
    console.log(e)
    errors.push(e)
  })
  page.on('response', (r) => {
    if (r.status() >= 400) console.log(r.status(), r.url())
  })
  page.setDefaultTimeout(7500)
  for (let i = 0; i < 70; i++) {
    try {
      await fetch(url)
      break
    } catch {
      await new Promise((r) => setTimeout(r, 200))
    }
  }
  await page.goto(url, { waitUntil: 'networkidle' })
  const txt = (t) => page.getByText(t, { exact: true }).first(),
    button = (t) => page.getByRole('button', { name: t, exact: true }).first()
  await txt('QR tag generation').waitFor()
  for (const width of [1440, 1280, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 850 })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert.equal(overflow, 0, 'Width ' + width)
  }
  await page.setViewportSize({ width: 1366, height: 900 })
  await button('Configure').click()
  await page.getByLabel('Paper size').selectOption('A4')
  await button('Apply layout').click()
  await txt('A4').waitFor()
  await button('Edit template').click()
  await page.locator('input[type=file]').setInputFiles('server/reference.png')
  await page.waitForResponse((r) => r.url().includes('/art/') && !r.url().endsWith('reference'))
  await button('Save new version').click()
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await page.getByRole('textbox', { name: 'Tag quantity' }).fill('3')
  await page.route('**/api/v1/batches', (r) => r.abort(), { times: 1 })
  await button('Generate tags').click()
  await button('Generate 3 tags').click()
  await button('Prepare PDF').click()
  await page.getByRole('dialog').getByText('Prepare PDF', { exact: true }).click()
  const down = page.waitForEvent('download')
  await txt('Download PDF').click()
  const file = await down
  assert.equal(await file.failure(), null)
  console.log('Upload, version, layout, generation, PDF download ✓')
  const open = async (hash) => {
    await page.goto(url + '#' + hash)
    await page.waitForTimeout(240)
  }
  await page.setViewportSize({ width: 375, height: 800 })
  await open('entry')
  await txt('Scan visitor ticket').click()
  await page.getByText('Camera unavailable.', { exact: false }).waitFor()
  await button('Walk-in').click()
  await page.getByLabel('Full name').fill('Test Visitor')
  await page.getByLabel('Mobile number').fill('9876543211')
  await page.getByLabel('WhatsApp number').fill('9876543211')
  await page.getByLabel('Email address').fill('test@example.test')
  await page.getByRole('checkbox').first().check()
  await page.getByRole('checkbox').last().check()
  await button('Register and continue').click()
  await txt('test@example.test').waitFor()
  await txt('+919876543211').first().waitFor()
  await page.getByPlaceholder('Scan or enter code').fill('AGR27-VIS-000001')
  await button('Verify').click()
  await button('Assign, lock & admit').click()
  await txt('Admitted').waitFor()
  const state = await (await fetch(url + 'api/v1/state?event=genz-agri-expo-2027')).json()
  assert.equal(state.batches.length, 1)
  const pdf = dir + '/' + state.jobs[0].id + '.pdf'
  const extract = spawn('pdftoppm', [
    '-singlefile',
    '-r',
    '220',
    '-W',
    '222',
    '-H',
    '1818',
    '-png',
    pdf,
    dir + '/printed',
  ])
  await new Promise((resolve, reject) =>
    extract.on('exit', (n) => (n ? reject(new Error('Rasterization failed')) : resolve()))
  )
  console.log('Mobile denied camera, walk-in and assignment ✓')
  await open('entry')
  await page.locator('input[type=file]').setInputFiles(dir + '/printed.png')
  await txt('Linked visitor').waitFor()
  await txt('test@example.test').waitFor()
  await txt('+919876543211').waitFor()
  await button('Start over').click()
  await open('exhibitors')
  await button('Add exhibitor').click()
  await page.getByLabel('Company name').fill('Expo Test')
  await button('Save changes').click()
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await open('stalls')
  await button('Add stall').click()
  await page.getByLabel('Stall number').fill('A-01')
  await button('Save changes').click()
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await open('scan')
  await page.locator('input[type=file]').setInputFiles(dir + '/printed.png')
  await txt('Lead captured').waitFor()
  await txt('test@example.test').waitFor()
  await txt('+919876543211').waitFor()
  assert.equal(await txt('WhatsApp number').count(), 0)
  await page.getByLabel('Add a note').fill('Product information')
  await button('Save lead').click()
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  for (const name of [
    'overview',
    'events',
    'registrations',
    'templates',
    'batches',
    'inventory',
    'entry',
    'exhibitors',
    'stalls',
    'access',
    'leads',
    'contacts',
    'reports',
    'audit',
    'settings',
    'help',
  ]) {
    await open(name)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    if (overflow) console.log(name, 'overflow', overflow)
    assert.equal(overflow, 0, name)
  }
  console.log('Lead management and responsive routes ✓')
  await page.setViewportSize({ width: 1280, height: 860 })
  await page.goto(url + 'portal', { waitUntil: 'networkidle' })
  await txt('Smart tags').waitFor()
  await page.goto(url + 'register/genz-agri-expo-2027', { waitUntil: 'networkidle' })
  await page.locator('input').first().waitFor({ state: 'attached' })
  assert.equal(errors.length, 0)
  console.log('Original organizer and registration pages ✓')
} catch (e) {
  if (page) {
    console.log((await page.locator('body').innerText()).slice(-1300))
    await page.screenshot({ path: dir + '/error.png' })
    console.log(dir)
  }
  throw e
} finally {
  await browser?.close()
  host.kill()
}
