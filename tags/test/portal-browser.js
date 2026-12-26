import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
mkdirSync('../.local', { recursive: true })
const dir = mkdtempSync('../.local/portal-ui-')
const base = 'http://127.0.0.1:3978/'
const server = spawn(process.execPath, ['server/app.js', '--preview'], {
  env: { PATH: process.env.PATH, PORT: '3978', HOST: '127.0.0.1', DATA_DIR: dir },
  stdio: 'inherit',
})
let browser, admin, staff, entry
console.log(dir)
try {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(base + 'health')).ok) break
    } catch {}
    await wait(150)
  }
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--disable-dev-shm-usage'],
  })
  const context = await browser.newContext({ viewport: { width: 1360, height: 900 } })
  const errors = []
  context.on('page', (p) => {
    p.setDefaultTimeout(6000)
    p.on('pageerror', (e) => {
      console.log(e)
      errors.push(e)
    })
    p.on('response', (r) => {
      if (r.status() >= 400) console.log(r.status(), r.url())
    })
  })
  admin = await context.newPage()
  staff = await context.newPage()
  entry = await context.newPage()
  const button = (p, name) => p.getByRole('button', { name, exact: true }).first()
  const label = (p, name) => p.getByLabel(name, { exact: true })
  const see = (p, txt) => p.getByText(txt, { exact: true }).first().waitFor()
  const snap = async (p, name) => {
    await p.evaluate(() => document.fonts.ready)
    await p.screenshot({ path: dir + '/' + name + '.png', fullPage: true })
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, name)
  }
  const slug = 'genz-agri-expo-2027',
    password = 'A test password 1234'
  const activate = async (p) => {
    await see(admin, 'Private setup link')
    const href = await label(admin, 'One-time link').inputValue()
    await button(admin, 'Done').click()
    await p.goto(href)
    await see(p, 'Set your password')
    await p.locator('input[name="password"]').fill(password)
    await label(p, 'Confirm password').fill(password)
    await button(p, 'Activate and sign in').click()
  }
  await admin.goto(base + '#access')
  await see(admin, 'Portal logins')
  await staff.setViewportSize({ width: 375, height: 820 })
  await staff.goto(base + 'stalls/' + slug + '/register')
  await see(staff, 'Register your stall')
  await snap(staff, 'registration')
  for (const [field, value] of Object.entries({
    name: 'Stall Tester',
    email: 'stall@example.test',
    phone: '0000000001',
    number: 'C-7',
    companyName: 'Erode Farm Supply',
  }))
    await staff.locator('[name="' + field + '"]').fill(value)
  await button(staff, 'Submit request').click()
  await see(staff, 'Request received')
  await button(admin, 'Refresh').click()
  await button(admin, 'Review').waitFor()
  await snap(admin, 'requests')
  await button(admin, 'Review').click()
  await button(admin, 'Approve & create link').click()
  await activate(staff)
  await see(staff, 'Stall dashboard')
  await snap(staff, 'stall')
  await button(admin, 'Add counter login').click()
  await label(admin, 'Full name').fill('Counter Tester')
  await label(admin, 'Login email').fill('gate@example.test')
  await admin.locator('input[name=counter]').fill('Gate 2')
  await button(admin, 'Create setup link').click()
  await activate(entry)
  await see(entry, 'Scan visitor ticket')
  await see(entry, 'Gate 2')
  await entry.setViewportSize({ width: 360, height: 780 })
  await snap(entry, 'entry')
  await staff.reload()
  await see(staff, 'Stall dashboard')
  await button(staff, 'Sign out').click()
  await label(staff, 'Email address').waitFor()
  await staff.setViewportSize({ width: 1280, height: 800 })
  await snap(staff, 'login')
  await label(staff, 'Email address').fill('stall@example.test')
  await label(staff, 'Password').fill(password)
  await button(staff, 'Sign in').click()
  await see(staff, 'Stall dashboard')
  await button(staff, 'Scan visitor').click()
  await see(staff, 'Lead scanner')
  await entry.reload()
  await see(entry, 'Gate 2')
  await admin.reload()
  await see(admin, 'Stall Tester')
  await see(admin, 'Counter Tester')
  await snap(admin, 'admin')
  await admin.setViewportSize({ width: 375, height: 812 })
  await snap(admin, 'admin-mobile')
  await button(admin, 'Add stall login').click()
  await label(admin, 'Full name').fill('New Stall Tester')
  await label(admin, 'Login email').fill('new@example.test')
  await admin.locator('dialog select').first().selectOption({ label: 'C-7 · Erode Farm Supply' })
  await button(admin, 'Create setup link').click()
  await see(admin, 'Private setup link')
  await button(admin, 'Done').click()
  await see(admin, 'New Stall Tester')
  assert.equal(errors.length, 0)
  console.log(
    'Registration, approval, setup, simultaneous portal logins, logout, sign-in and existing stall invite passed'
  )
} catch (e) {
  for (const [key, p] of Object.entries({ admin, staff, entry }))
    if (p) {
      console.log(key, (await p.locator('body').innerText()).slice(-580))
      await p.screenshot({ path: dir + '/' + key + '-err.png' })
    }
  throw e
} finally {
  await browser?.close()
  server.kill()
}
