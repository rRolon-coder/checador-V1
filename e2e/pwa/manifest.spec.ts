import { expect, test } from './fixtures';

type ManifestIcon = { src: string; sizes: string; type: string };
type AppManifest = {
  name: string;
  short_name: string;
  start_url: string;
  scope: string;
  display: string;
  background_color: string;
  theme_color: string;
  icons: ManifestIcon[];
};

test('expone un manifest coherente y recursos de iconos accesibles', async ({ page, request }) => {
  await page.goto('/');
  const manifestLink = page.locator('link[rel="manifest"]');
  await expect(manifestLink).toHaveCount(1);
  const manifestHref = await manifestLink.getAttribute('href');
  if (!manifestHref) throw new Error('La aplicación no referencia un manifest.');

  const pageOrigin = new URL(page.url()).origin;
  const manifestUrl = new URL(manifestHref, page.url());
  expect(manifestUrl.origin).toBe(pageOrigin);
  expect(manifestUrl.pathname).toBe('/manifest.webmanifest');
  expect(manifestUrl.search).toBe('');
  expect(manifestUrl.hash).toBe('');
  const manifestResponse = await request.get(manifestUrl.toString(), { maxRedirects: 0 });
  expect(manifestResponse.status()).toBe(200);
  expect(manifestResponse.headers()['content-type']).toMatch(/application\/(manifest\+json|json)/);
  const manifest = await manifestResponse.json() as AppManifest;

  expect(manifest.name).toBe('ON TIME');
  expect(manifest.short_name).toBe('ON TIME');
  expect(manifest.start_url).toBe('/');
  expect(manifest.scope).toBe('/');
  expect(manifest.display).toBe('standalone');
  expect(manifest.background_color).toBe('#f7faff');
  expect(manifest.theme_color).toBe('#2e59a9');
  expect(manifest.icons).toHaveLength(2);

  for (const icon of manifest.icons) {
    const iconUrl = new URL(icon.src, manifestUrl);
    expect(iconUrl.origin).toBe(pageOrigin);
    expect(iconUrl.pathname).toMatch(/^\/icons\//);
    expect(iconUrl.search).toBe('');
    expect(iconUrl.hash).toBe('');
    const iconResponse = await request.get(iconUrl.toString(), { maxRedirects: 0 });
    expect(iconResponse.status()).toBe(200);
    expect(iconResponse.headers()['content-type']).toContain(icon.type);
  }
});
