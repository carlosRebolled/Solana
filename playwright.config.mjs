// Pruebas del sitio estático `site/` con Playwright: npm run test:site
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
    testDir: 'tests/e2e',
    timeout: 30_000,
    fullyParallel: true,
    reporter: [['list']],
    // El sitio abre en inglés si la persona no eligió idioma. Casi todas las pruebas revisan los textos
    // en español, así que empiezan con el español elegido; las de inglés usan test.use({ storageState: … }).
    // La ventana «Invita y gana» de la portada no sale (taparía la portada); se prueba aparte en credits.spec.mjs.
    use: {
        baseURL: 'http://127.0.0.1:8875', trace: 'off',
        storageState: { cookies: [], origins: [{ origin: 'http://127.0.0.1:8875', localStorage: [{ name: 'solara-language', value: '["es"]' }, { name: 'solara-referral-off', value: 'pruebas' }] }] }
    },
    webServer: { command: 'node scripts/serve-site.mjs 8875', url: 'http://127.0.0.1:8875', reuseExistingServer: true },
    projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }]
});
