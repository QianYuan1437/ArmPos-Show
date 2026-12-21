import { checkQA } from './qa-browser.mjs'
import { PerspectiveCamera, Vector3 } from 'three'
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
  await checkQA(browser, url)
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
  const inputValue = async (selector, value, event = 'input') =>
    page.$eval(
      selector,
      (el, { value, event }) => {
        el.value = value
        el.dispatchEvent(new Event(event, { bubbles: true }))
      },
      { value, event },
    )
  const horizon = () => page.$eval('#time', (e) => +e.max)
  const enterDuration = async (value) => {
    await page.click('#duration', { clickCount: 3 })
    await page.keyboard.down('Control')
    await page.keyboard.press('a')
    await page.keyboard.up('Control')
    await page.keyboard.type(value)
    await page.keyboard.press('Enter')
  }
  await seek(500)
  await page.click('#extend')
  assert.equal(await horizon(), 1000)
  assert.equal(await page.$eval('#time', (e) => +e.value), 500)
  assert.equal(await page.$eval('#play', (e) => e.textContent), '▶ 播放')
  await page.select('#rate', '4×')
  await page.click('#play')
  await page.waitForFunction(() => +document.querySelector('#time').value > 500)
  await page.click('#rewind')
  await page.select('#rate', '1×')
  await enterDuration('9.75')
  assert.equal(await horizon(), 975)
  await enterDuration('2')
  assert.equal(await horizon(), 975)
  assert.equal(
    await page.$eval('#duration', (e) => e.getAttribute('aria-invalid')),
    'true',
  )
  await page.click('#autoDuration')
  assert.equal(await horizon(), 500)
  await page.click('#multi')
  await inputValue('[data-key="damping"]', '.125')
  await page.select('#tuneChoice', 'qp')
  assert.equal(
    await page.$eval('[data-key="damping"]', (e) => e.value),
    '0.035',
  )
  await page.click('#series [data-run="dls"]')
  assert.equal(
    await page.$eval('[data-key="damping"]', (e) => e.value),
    '0.125',
  )
  await page.click('#resetMethod')
  await enterDuration('16')
  const metrics = () =>
    page.$$eval('#summary tbody tr', (rows) => rows.map((r) => r.textContent))
  const before = await metrics()
  await page.click('[data-key="damping"]')
  const after = await metrics()
  assert.notEqual(before[0], after[0])
  assert.deepEqual(before.slice(1), after.slice(1))
  await page.click('#resetMethod')
  assert.deepEqual(await metrics(), before)
  await page.click('#autoDuration')
  await page.click('#single')
  await page.click('#dragMode')
  const drag = async () => {
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    )
    const bounds = await page.$eval('#viewer canvas', (c) =>
      c.getBoundingClientRect().toJSON(),
    )
    const camera = new PerspectiveCamera(
      40,
      bounds.width / bounds.height,
      0.01,
      50,
    )
    camera.up.set(0, 0, 1)
    camera.position.set(1.49, -1.3, 0.95)
    camera.lookAt(0.26, 0, 0.39)
    camera.updateMatrixWorld()
    const target = await page.$eval('#targetReadout', (e) => e.textContent)
    const pt = new Vector3(
      ...target.match(/-?[0-9.]+/g).map((n) => Number(n) / 1000),
    ).project(camera)
    const x = bounds.x + (bounds.width * (pt.x + 1)) / 2,
      y = bounds.y + (bounds.height * (1 - pt.y)) / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x - 35, y + 22, { steps: 7 })
    await page.mouse.up()
    assert.notEqual(
      await page.$eval('#targetReadout', (e) => e.textContent),
      target,
    )
  }
  await drag()
  await page.waitForFunction(
    () => Number(document.querySelector('#time').max) > 100,
  )
  await page.screenshot({
    path: join(tmpdir(), 'armpos-drag.png'),
    fullPage: true,
  })
  const captured = await horizon()
  await page.click('#extend')
  assert.equal(await horizon(), captured + 500)
  await page.click('#autoDuration')
  assert.equal(await horizon(), captured)
  await page.click('#clearDrag')
  await page.click('#customMode')
  await drag()
  await page.click('#addPoint')
  assert.equal((await page.$$('#waypoints button')).length, 3)
  await inputValue('#pointValues label:last-child input', '1.5', 'change')
  assert.equal(await page.$eval('#time', (x) => x.max), '650')
  await enterDuration('8.25')
  assert.equal(await horizon(), 825)
  await page.click('#autoDuration')
  assert.equal(await horizon(), 650)
  const saved = await page.evaluate(async () => {
    const create = URL.createObjectURL
    const click = HTMLAnchorElement.prototype.click
    let blob
    URL.createObjectURL = (b) => {
      blob = b
      return create(b)
    }
    HTMLAnchorElement.prototype.click = () => {}
    document.querySelector('#savePath').click()
    HTMLAnchorElement.prototype.click = click
    URL.createObjectURL = create
    return blob.text()
  })
  assert.equal(JSON.parse(saved).points.length, 3)
  await page.click('#pathReset')
  assert.equal((await page.$$('#waypoints button')).length, 2)
  await page.evaluate((data) => {
    const transfer = new DataTransfer()
    transfer.items.add(
      new File([data], 'path.json', { type: 'application/json' }),
    )
    const file = document.querySelector('#filePath')
    file.files = transfer.files
    file.dispatchEvent(new Event('change'))
  }, saved)
  await page.waitForFunction(
    () => document.querySelectorAll('#waypoints button').length === 3,
  )
  await page.click('#waypoints button:nth-child(2)')
  await page.click('#earlier')
  await page.click('#later')
  await page.click('#removePoint')
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({
    path: join(tmpdir(), 'armpos-path.png'),
    fullPage: true,
  })
  await page.click('#joint')
  await page.click('#customMode')
  assert.equal((await page.$$('#pointValues input')).length, 8)
  await inputValue('#pointValues input', '450', 'change')
  assert.ok(
    await page.$eval('#pathError', (e) => e.textContent.includes('范围')),
  )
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
  await enterDuration('10')
  assert.equal(await horizon(), 1000)
  assert.equal(await page.$eval('#time', (e) => +e.value), 189)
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
  assert.equal(count, 1 + 5 * 1001)
  await page.click('#compare')
  await page.waitForSelector('#rows button', { visible: true })
  assert.equal((await page.$$('#rows tr')).length, 6)
  await page.click('#rows button')
  await page.waitForSelector('#lab', { visible: true })
  assert.equal(await horizon(), 500)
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
  await enterDuration('12.25')
  assert.equal(await horizon(), 1225)
  await seek(587)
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
  for (const link of await page.$$eval('article a[href^="#guide/"]', (links) =>
    links.map((a) => a.hash),
  )) {
    await page.evaluate((h) => (location.hash = h), link)
    await page.waitForFunction(
      (h) => document.querySelector('.contents .active')?.hash === h,
      {},
      link,
    )
    await page.evaluate(() => document.fonts.ready)
    assert.ok(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          document.querySelector('.paper p .katex') !== null,
      ),
      link,
    )
  }
  assert.deepEqual(errors, [])
  console.log('Browser checks passed', url)
} finally {
  await browser.close()
  server?.httpServer.close()
}
