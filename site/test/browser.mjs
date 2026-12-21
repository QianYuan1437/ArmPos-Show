import puppeteer from 'puppeteer-core'
import { preview } from 'vite'
import { strict as assert } from 'node:assert'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const executablePath = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((path) => path && existsSync(path))
if (!executablePath) throw Error('Set CHROME_PATH to a Chromium executable')
const browser = await puppeteer.launch({
  executablePath,
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
})
let server
try {
  const url =
    process.env.SITE_URL ??
    (server = await preview({ preview: { host: '127.0.0.1' } })).resolvedUrls
      .local[0]
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message)
  })
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(msg.text())
      console.log(msg.text())
    }
  })
  await page.setViewport({ width: 1360, height: 1030 })
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 })
  const ready = () =>
    page.waitForFunction(
      () =>
        document.querySelector('#loading').hidden &&
        document.querySelector('#viewer canvas'),
      { timeout: 60000 },
    )
  await ready()
  const seek = async (n) =>
    page.$eval(
      '#time',
      (e, n) => {
        e.value = n
        e.dispatchEvent(new Event('input'))
      },
      n,
    )
  await seek(229)
  await page.evaluate(
    () =>
      new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  )
  await page.screenshot({
    path: join(tmpdir(), 'armpos-desktop.png'),
    fullPage: true,
  })
  await page.click('#play')
  await page.waitForFunction(
    () => Number(document.querySelector('#time').value) > 229,
  )
  await page.click('#rewind')
  await page.click('#joint')
  await page.select('#task', 'bias')
  await page.select('#method', 'mpc')
  await page.click('#sliders input')
  const csv = await page.evaluate(async () => {
    let blob
    const create = URL.createObjectURL
    URL.createObjectURL = (b) => {
      blob = b
      return create(b)
    }
    HTMLAnchorElement.prototype.click = () => {}
    document.querySelector('#export').click()
    return blob.text()
  })
  assert.equal(csv.split('\n').length, 502)
  assert.ok(csv.startsWith('t_s,q_rad_1'))
  await page.click('#multi')
  await page.click('#all')
  assert.equal((await page.$$('#summary tbody tr')).length, 6)
  await seek(189)
  await page.click('#series [data-run="ff"]')
  assert.equal(await page.$eval('#time', (x) => x.value), '189')
  assert.equal(await page.$eval('#method', (x) => x.value), 'ff')
  await page.click('#choices input[value="ff"]')
  assert.notEqual(await page.$eval('#method', (x) => x.value), 'ff')
  const count = await page.evaluate(async () => {
    let blob
    const create = URL.createObjectURL
    URL.createObjectURL = (b) => {
      blob = b
      return create(b)
    }
    document.querySelector('#export').click()
    return (await blob.text()).split('\n').length
  })
  assert.equal(count, 1 + 5 * 501)
  await page.click('#compare')
  await page.waitForSelector('#rows button', { visible: true })
  assert.equal((await page.$$('#rows tr')).length, 6)
  await page.click('#rows button')
  await page.waitForSelector('#lab', { visible: true })
  await page.click('nav a[href="#guide"]')
  await page.waitForSelector('article button', { visible: true })
  assert.equal((await page.$$('article')).length, 13)
  await page.click('article a[href="#guide/mpc"]')
  await page.waitForSelector('.paper .katex-display', { visible: true })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: join(tmpdir(), 'armpos-mpc.png') })
  await page.click('#tryPair')
  await page.waitForSelector('#lab', { visible: true })
  assert.equal((await page.$$('#summary tbody tr')).length, 3)
  assert.equal(await page.$eval('#task', (x) => x.value), 'step')
  await page.select('#task', 'movej')
  await page.click('#log')
  assert.ok(
    await page.$eval('#caveat', (e) => e.textContent.includes('对数轴')),
  )
  await seek(238)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({
    path: join(tmpdir(), 'armpos-comparison.png'),
    fullPage: true,
  })
  await page.click('nav a[href="#guide"]')
  await page.waitForSelector('article button', { visible: true })
  await page.click('article button')
  await page.waitForSelector('#lab', { visible: true })
  await page.setViewport({ width: 390, height: 844, isMobile: true })
  await page.select('#arm', 'sr3')
  await ready()
  await page.click('#cart')
  await page.select('#method', 'qp')
  await page.select('#task', 'singular')
  await seek(187)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({
    path: join(tmpdir(), 'armpos-mobile.png'),
    fullPage: true,
  })
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  )
  await page.click('#multi')
  await page.click('#all')
  assert.equal((await page.$$('#series button')).length, 7)
  await page.select('#task', 'pose')
  await page.select('#metric', 'angle')
  assert.equal(await page.$eval('#unit', (x) => x.textContent), '°')
  await page.select('#task', 'line')
  assert.equal(await page.$eval('#metric', (x) => x.value), 'error')
  await page.click('#read')
  await page.waitForSelector('.paper .katex-display', { visible: true })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({
    path: join(tmpdir(), 'armpos-lesson-mobile.png'),
    fullPage: true,
  })
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  )
  assert.deepEqual(errors, [])
  console.log('Browser checks passed', url)
} finally {
  await browser.close()
  server?.httpServer.close()
}
