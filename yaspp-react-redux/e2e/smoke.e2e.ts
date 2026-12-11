// UI smoke test (zielbild-v2.md §5.4): the built app loads a season, shows
// tips, explains a match, plays the live view and runs the simulator.
// OpenLigaDB is replaced by fixed data (fixtures.ts); nothing goes online.
import { test, expect } from '@playwright/test'
import { respond } from './fixtures.ts'

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') return route.continue()
    if (url.hostname === 'api.openligadb.de') {
      const body = respond(url.pathname)
      if (body !== undefined) return route.fulfill({ json: body })
    }
    return route.fulfill({ status: 404, body: '' })
  })
})

test('matchday with tips, details and live view', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  const rows = page.locator('.match-row')
  await expect(rows.first()).toBeVisible({ timeout: 20000 })
  // current matchday (12) of the fixture: 9 open matches, each with a tip
  await expect(rows).toHaveCount(9)
  await expect(page.getByText('12. Spieltag').first()).toBeVisible()
  await expect(rows.first()).toContainText(/\d:\d/)

  await rows.first().click()
  await expect(page.locator('.why-hero')).toContainText('erwartete Tore')
  await expect(page.locator('.why-tipp-pill')).toContainText(/Tipp \d:\d/)

  await page.locator('.md-tab', { hasText: 'Live' }).click()
  const live = page.locator('.live')
  await expect(live).toContainText('So geht es aus')
  await live.getByRole('button', { name: /ein Tor mehr/ }).first().click()
  await live.getByRole('slider', { name: 'Spielminute' }).fill('15')
  await expect(live).toContainText('70. Minute')
  await expect(live.locator('.live-final').first()).toContainText(/[1-9]:\d/)
  expect(errors).toEqual([])
})

test('season simulation runs', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.goto('/')
  await expect(page.locator('.match-row').first()).toBeVisible({ timeout: 20000 })
  await page.getByTitle('Saison-Simulation').first().click()
  await page.locator('input[type=number][step="500"]').fill('500')
  await page.getByRole('button', { name: 'Starten' }).click()
  const results = page.locator('.sim-results-table')
  await expect(page.getByRole('button', { name: 'Starten' })).toBeVisible({ timeout: 30000 })
  expect(errors).toEqual([])
  await expect(results).toBeVisible()
  await expect(results.locator('tbody tr')).toHaveCount(18)
})

test('what if: set a result, see the changes and the key matches', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.goto('/')
  await expect(page.locator('.match-row').first()).toBeVisible({ timeout: 20000 })
  await page.getByTitle('Saison-Simulation').first().click()
  await page.locator('input[type=number][step="500"]').fill('1000')
  await page.getByRole('button', { name: 'Starten' }).click()
  await expect(page.getByRole('button', { name: 'Starten' })).toBeVisible({ timeout: 30000 })
  // key matches of the next matchday: all 9, each with a sentence
  const key = page.locator('.sim-key-item')
  await expect(key).toHaveCount(9)
  await expect(key.first()).toContainText(/Entscheidet vor allem|kaum etwas/)

  // set the first match to an away win: simulated again, changes shown
  await page.locator('.sim-whatif-row').first().getByRole('button', { name: '2' }).click()
  await expect(page.locator('.sim-whatif-row.fixed')).toHaveCount(1)
  await expect(page.getByText('1 Spiel festgesetzt')).toBeVisible({ timeout: 30000 })
  await expect(page.getByRole('button', { name: 'Starten' })).toBeVisible({ timeout: 30000 })
  await expect(page.locator('.sim-delta').first()).toBeVisible()
  // the set match no longer counts as a key match
  await expect(key).toHaveCount(8)

  // the match list shows it, and releases it
  await page.locator('.offcanvas .btn-close').click()
  const mark = page.locator('.wi-fixed')
  await expect(mark).toHaveCount(1)
  await expect(mark).toContainText('2')
  await mark.click()
  await expect(mark).toHaveCount(0)
  expect(errors).toEqual([])
})

test('season course and surprises', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.goto('/')
  await expect(page.locator('.match-row').first()).toBeVisible({ timeout: 20000 })
  await page.getByTitle('Saison-Simulation').first().click()

  // course: one point per played matchday (11 in the fixture), drawn as lines
  await page.getByRole('tab', { name: 'Verlauf' }).click()
  await expect(page.locator('.sr-course')).toHaveAttribute('data-status', 'done', { timeout: 30000 })
  const chart = page.locator('.sr-course .lc svg')
  await expect(chart).toBeVisible()
  await expect(page.locator('.sr-course .lc-line')).toHaveCount(18)
  await expect(page.locator('.lc-label').first()).toContainText('%')
  // hover shows the values of a matchday
  const box = (await chart.boundingBox())!
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2)
  await expect(page.locator('.lc-tip')).toContainText('Spieltag')
  // other goal, highlight one team
  await page.getByRole('button', { name: 'Abstieg' }).click()
  await page.locator('.lc-chip').first().click()
  await expect(page.locator('.lc-chip.active')).toHaveCount(1)

  // surprises: ten results, all teams above / below their xP
  await page.getByRole('tab', { name: 'Überraschungen' }).click()
  await expect(page.locator('.sr-match')).toHaveCount(10)
  await expect(page.locator('.sr-match').first()).toContainText(/\d:\d/)
  await expect(page.locator('.sr-teamrow')).toHaveCount(18)

  // back to the simulator
  await page.getByRole('tab', { name: 'Simulation' }).click()
  await expect(page.getByRole('button', { name: 'Starten' })).toBeVisible()
  expect(errors).toEqual([])
})

test('agents view draws its charts', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  await expect(page.locator('.match-row').first()).toBeVisible({ timeout: 20000 })
  await page.getByRole('button', { name: 'Open Agents view' }).click()
  await expect(page.getByText('sv', { exact: true }).first()).toBeVisible({ timeout: 20000 })
  // line charts: axes, direct labels, values on hover (zielbild-v3.md §3.6)
  for (const tab of ['Chart Details', 'Multi Season']) {
    await page.getByText(tab, { exact: true }).click()
    const chart = page.locator('.lc svg')
    await expect(chart).toBeVisible({ timeout: 20000 })
    await expect(page.locator('.lc-axis').filter({ hasText: /\d/ }).first()).toBeVisible()
    await expect(page.locator('.lc-label').first()).toBeVisible()
    // the chart is drawn again once all matches are loaded: hover until it holds
    await expect(async () => {
      const box = (await chart.boundingBox())!
      await chart.hover({ position: { x: box.width * 0.4, y: box.height / 2 } })
      await expect(page.locator('.lc-tip')).toBeVisible({ timeout: 1000 })
    }).toPass({ timeout: 20000 })
    // a click on a label highlights that line
    await page.locator('.lc-label').first().click()
    await expect(page.locator('.lc-label')).toHaveCount(1)
    await page.locator('.lc-label').first().click()
  }
  // running points: the race runs, hovering a bar shows its points
  await page.getByText('Running Points', { exact: true }).click()
  await page.getByRole('button', { name: 'Start animation' }).click()
  await expect(page.locator('#running-points-chart rect.bar').first()).toBeVisible({ timeout: 20000 })
  await page.locator('#running-points-chart rect.bar').first().hover()
  await expect(page.locator('.bcr-tip')).toContainText('Punkte')
  expect(errors).toEqual([])
})
