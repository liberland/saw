import { expect, test } from '@playwright/test'

test('mobilní rozhraní: KPI, karty, navigace a archiv bez vodorovného posouvání stránky', async ({ page }) => {
  await page.goto('/#/vydaje')
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(page.getByTestId('kpi-annual')).toBeVisible()
  await page.getByTestId('load-demo').click()
  await expect(page.getByTestId('kpi-annual')).toHaveText('+122 mil. Kč')
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(1)
  await page.getByRole('link', { name: /Stavební archiv/ }).click()
  await page.getByTestId('archive-search').fill('vlastník pozemku')
  await page.getByRole('button', { name: 'Hledat' }).click()
  await expect(page.getByTestId('archive-results').locator('mark').first()).toBeVisible()
})

test('žádná stránka na mobilu nepřetéká do strany', async ({ page }) => {
  await page.goto('/#/vydaje')
  await page.getByTestId('load-demo').click()
  // Rozbalená karta s editorem je nejširší obsah aplikace; tabulka se musí posouvat uvnitř karty.
  await page.getByRole('button', { name: 'Rozbalit detail: Národní sportovní agentura' }).click()
  for (const id of ['vydaje', 'automatizace', 'nemovitosti', 'archiv', 'metodika']) {
    await page.goto(`/#/${id}`)
    await expect(page.locator('a[aria-current=page]')).toHaveAttribute('href', `#/${id}`)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow, id).toBeLessThanOrEqual(0)
  }
})
