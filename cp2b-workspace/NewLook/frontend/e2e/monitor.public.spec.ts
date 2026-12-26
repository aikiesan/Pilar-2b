/**
 * Accessibility of the Biomass Monitor in a real browser: axe's WCAG 2.0, 2.1
 * and 2.2 A and AA rules in the views a reader meets, both themes, on a laptop
 * and on a phone.
 *
 * The page is a 404 until its switch is on, so these are skipped on a server
 * without it. No database is needed, the captured samples answer (with an API,
 * leave the second variable out and the municipal views are checked too):
 *
 *   NEXT_PUBLIC_MONITOR_ENABLED=1 NEXT_PUBLIC_MONITOR_FIXTURES=1 \
 *     npx playwright test --project=public e2e/monitor.public.spec.ts
 *
 * What a pass means: none of the failures axe can find by itself. It cannot
 * judge keyboard operation, focus order, whether the map has a text
 * alternative, or most of WCAG 2.2, so a pass is not conformance.
 */
import { test, expect, type Page } from '@playwright/test';
import { axeViolations } from './axe';
import { MONITOR_ENABLED, MONITOR_FIXTURES } from '../src/features/monitor/flags';

const VIEWS = {
  'satellite area by state': 'crop=soybean&source=mapbiomas&year=2024&level=uf',
  'one state open': 'crop=soybean&source=mapbiomas&year=2024&level=uf&area=MT',
  'declared area by region': 'crop=soybean&source=pam&year=2024&level=rgint',
  // The samples have no municipal outlines, so these need a server with the API.
  ...(MONITOR_FIXTURES
    ? {}
    : {
        'satellite area by municipality': 'crop=soybean&source=mapbiomas&year=2024&level=municipality',
        'ratio of the two sources': 'crop=soybean&source=ratio&year=2024&level=municipality',
        'one municipality open':
          'crop=soybean&source=mapbiomas&year=2024&level=municipality&area=5102504',
      }),
};

const SCREENS = { laptop: { width: 1280, height: 720 }, phone: { width: 375, height: 812 } };

/**
 * The view has its data: a loading or an error note in place of a figure would
 * pass axe and say nothing about the page.
 */
async function drawn(page: Page, query: string) {
  await expect(page.locator('.leaflet-container')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#monitor-plates')).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: /^Loading$/ })).toHaveCount(0, { timeout: 30_000 });
  // On a laptop the legend folds away while a unit is open.
  const legend = page.getByRole('group', { name: 'Show or hide each class on the map' });
  await expect(legend.or(page.getByRole('button', { name: 'Legend', exact: true }))).toBeVisible();
  // The figure over time, and the open unit's own chart. The samples have no series for Brazil.
  const charts = query.includes('area=') ? 2 : MONITOR_FIXTURES ? 0 : 1;
  await expect.poll(() => page.locator('svg[role="img"]').count()).toBeGreaterThanOrEqual(charts);
}

test.skip(!MONITOR_ENABLED, 'NEXT_PUBLIC_MONITOR_ENABLED is not 1: the Monitor answers 404');

for (const colorScheme of ['light', 'dark'] as const) {
  for (const [screen, viewport] of Object.entries(SCREENS)) {
    test.describe(`Monitor, WCAG 2.2 AA: ${colorScheme} theme, ${screen}`, () => {
      test.use({ colorScheme, viewport });
      test.beforeEach(async ({ page }) => {
        await page.addInitScript((theme) => localStorage.setItem('pilar2b-theme', theme), colorScheme);
      });

      for (const [view, query] of Object.entries(VIEWS)) {
        test(view, async ({ page }) => {
          await page.goto(`/en/monitor?${query}`, { waitUntil: 'domcontentloaded' });
          await drawn(page, query);
          expect(await axeViolations(page)).toEqual([]);
        });
      }
    });
  }
}
