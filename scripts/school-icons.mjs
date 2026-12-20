// Dibuja las formas de las escuelas (site/js/ui.js → shapes) como logos PNG en site/media/iconos/,
// para que se puedan ver y cambiar en el panel («Logos»). Círculo verde Solara con la forma en lima.
//   node scripts/school-icons.mjs
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const source = readFileSync(new URL('../site/js/ui.js', import.meta.url), 'utf8');
const block = source.slice(source.indexOf('const shapes = {'), source.indexOf('};', source.indexOf('const shapes = {')));
const shapes = Object.fromEntries([...block.matchAll(/^\s+(\w+): '(.*)',?$/gm)].map((match) => [match[1], match[2]]));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 256, height: 256 } });
for (const [name, markup] of Object.entries(shapes)) {
    const art = markup.replaceAll('#F3F5ED', '#005044');
    await page.setContent(`<html><body style="margin:0;background:transparent"><svg width="256" height="256" viewBox="0 0 256 256" style="color:#D9EE92;display:block">
        <circle cx="128" cy="128" r="128" fill="#005044"/><g transform="translate(56 56) scale(1.2)">${art}</g></svg></body></html>`);
    await page.screenshot({ path: `site/media/iconos/${name}.png`, omitBackground: true });
    console.log(`site/media/iconos/${name}.png`);
}
await browser.close();
