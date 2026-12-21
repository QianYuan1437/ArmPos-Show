import { strict as assert } from 'node:assert'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

export async function checkQA(browser, url) {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const wait = (selector) =>
    page.waitForSelector(selector, { visible: true, timeout: 60000 })
  const click = async (selector) => {
    await wait(selector)
    await page.click(selector)
  }
  const shot = async (name) => {
    await page.evaluate(() => document.fonts.ready)
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({
      path: join(tmpdir(), 'armpos-' + name + '.png'),
      fullPage: true,
    })
  }
  const fits = async () =>
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    )
  await page.setViewport({ width: 1360, height: 950 })
  await page.goto(url + '#qa', {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  })
  await wait('[data-id=A1]')
  assert.equal((await page.$$('.qa-item[open]')).length, 0)
  await click('[data-id=A1] summary')
  await wait('[data-id=A1] p .katex')
  await click('[data-id=A1] [data-mark=known]')
  await click('[data-id=A2] summary')
  await click('[data-id=A2] [data-mark=review]')
  await click('[data-id=A2] summary')
  await shot('qa')
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 })
  await wait('[data-id=A1]')
  assert.equal(await page.$eval('#qa progress', (p) => p.value), 1)
  await click('.qa-menu [href="#qa/review"]')
  await wait('#qa-clear, .qa-menu [aria-current][href="#qa/review"]')
  assert.equal((await page.$$('.qa-item')).length, 1)
  await click('#qa-toggle')
  await click('[data-id=A2] [data-mark=known]')
  await wait('.qa-empty')
  await click('#qa-clear')
  await wait('[data-id=A1]')
  await page.type('#qa-search', 'MPC')
  await page.select('#qa-level', '1')
  await wait('[data-id=D3]')
  assert.equal((await page.$$('.qa-item .l2')).length, 0)
  const filtered = await page.$$eval('.qa-item', (items) =>
    items.map((i) => i.dataset.id),
  )
  assert.ok(filtered.length > 1)
  let last
  for (let i = 0; i < 3; i++) {
    await click('#qa-random')
    const id = await page.$eval('.qa-item', (item) => item.dataset.id)
    assert.ok(filtered.includes(id))
    assert.notEqual(id, last)
    last = id
    assert.equal((await page.$$('.qa-item')).length, 1)
    assert.equal((await page.$$('.qa-item[open]')).length, 0)
  }
  await click('#qa-list')
  assert.equal((await page.$$('.qa-item')).length, filtered.length)
  await click('a[href="#qa/map"]')
  await wait('.qa-map .katex')
  assert.equal((await page.$$('.qa-map .katex')).length, 8)
  await click('.qa-map [href="#qa/F"]')
  await wait('[data-id=F4]')
  await page.setViewport({ width: 390, height: 844, isMobile: true })
  await click('[data-id=F4] summary')
  await fits()
  await shot('qa-mobile')
  await click('[data-id=F4] .prior a')
  await wait('[data-id=F2]')
  await page.waitForFunction(
    () => document.querySelectorAll('.qa-item').length === 1,
  )
  await page.select('#qa-chapter', 'D')
  await click('[data-id=D3] summary')
  await click('[data-id=D3] a[href="#guide/mpc"]')
  await click('.paper a[href="#qa/method/mpc"]')
  await wait('[data-id=D3]')
  await click('#qa-toggle')
  await fits()
  await click('[data-id=D3] a[href="#compare/mpc"]')
  await wait('#summary tbody tr')
  assert.equal(await page.$eval('#task', (e) => e.value), 'step')
  await click('nav a[href="#qa"]')
  await wait('[data-id=A1]')
  await page.setViewport({ width: 340, height: 750, isMobile: true })
  for (const id of 'ABCDEFGH') {
    await page.select('#qa-chapter', id)
    await wait('[data-id=' + id + '1]')
    await click('#qa-toggle')
    await page.evaluate(() => document.fonts.ready)
    await fits()
    await click('#qa-toggle')
    assert.equal((await page.$$('.qa-item[open]')).length, 0)
  }
  assert.deepEqual(errors, [])
  await page.close()
  console.log('Q&A checks passed', url)
}
