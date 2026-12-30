// Pruebas del sitio estático `site/` con Playwright: npm run test:site
import { defineConfig, devices } from '@playwright/test';

// Otro puerto (por ejemplo, para probar dos copias a la vez): SITE_TEST_PORT=8876 npm run test:site
const port = Number(process.env.SITE_TEST_PORT ?? 8875);
const origin = `http://127.0.0.1:${port}`;

export default defineConfig({
    testDir: 'tests/e2e',
    timeout: 30_000,
    fullyParallel: true,
    // En GitHub, una prueba que falla se repite una vez: un tropiezo del servidor no frena la publicación y un error de verdad falla las dos.
    retries: process.env.CI ? 1 : 0,
    reporter: [['list']],
    // El sitio abre en inglés si la persona no eligió idioma. Casi todas las pruebas revisan los textos
    // en español, así que empiezan con el español elegido; las de inglés usan test.use({ storageState: … }).
    // La ventana «Invita y gana» de la portada no sale (taparía la portada); se prueba aparte en credits.spec.mjs.
    use: {
        baseURL: origin, trace: 'off',
        storageState: { cookies: [], origins: [{ origin, localStorage: [{ name: 'solara-language', value: '["es"]' }, { name: 'solara-referral-off', value: 'pruebas' }] }] }
    },
    webServer: { command: `node scripts/serve-site.mjs ${port}`, url: origin, reuseExistingServer: process.env.SITE_TEST_REUSE === '1' },
    projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }]
});
