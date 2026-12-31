// Una foto que no carga: en su lugar queda el aviso en inglés con el nombre, no el ícono roto del navegador.
import { test, expect } from '@playwright/test';
import { mockServer, owned } from './micampus-server.mjs';

const shown = (image) => image.evaluate((node) => decodeURIComponent(node.src));

test('una foto que no carga muestra el aviso y el nombre del curso en inglés, con los colores del modo', { tag: '@esencial' }, async ({ page }) => {
    await page.route('**/media/**', (route) => (/gente-|field|forest|trail|biodiversity/.test(route.request().url()) ? route.abort() : route.continue()));
    await mockServer(page, { enrollments: [owned('campo')] });
    await page.goto('/campus.html#courses');
    const image = page.locator('.campus-card-media img').first();
    await expect(image).toHaveAttribute('data-missing', '');
    const text = await shown(image);
    expect(text).toContain('Image not available');
    expect(text).toContain('Fieldwork fundamentals'); // también con el campus en español
    expect(await image.evaluate((node) => node.complete && node.naturalWidth > 0 && node.clientHeight > 60)).toBe(true);
    await page.evaluate(() => { document.documentElement.dataset.theme = 'brown'; });
    await expect.poll(() => shown(image)).not.toBe(text);
    // Al volver la conexión se intenta otra vez.
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.evaluate(() => dispatchEvent(new Event('online')));
    await expect(image).not.toHaveAttribute('data-missing', '');
    await expect.poll(() => image.evaluate((node) => node.currentSrc.includes('/media/') && node.naturalWidth > 0)).toBe(true);
});
