// Página «Organizaciones»: el recorrido por pasos, los planes, el resumen para quien aprueba y lo que todavía está en preparación.
import { test, expect } from '@playwright/test';
import { PLANS } from '../../site/js/organization-plans.js';

const PAID = ['essential', 'professional', 'institutional'];
const open = async (page, language = 'en') => {
    await page.addInitScript((lang) => localStorage.setItem('solara-language', JSON.stringify([lang])), language);
    await page.goto('/organizations.html');
    await expect(page.locator('#org-tour')).toHaveClass(/is-ready/);
};

test('los cuatro pasos se recorren con clic y con el teclado, uno a la vez', async ({ page }) => {
    await open(page);
    const tabs = page.getByRole('tab');
    const panel = page.getByRole('tabpanel');
    await expect(tabs).toHaveCount(4);
    await expect(panel).toHaveCount(1);
    await tabs.nth(1).click();
    await expect(panel).toContainText('Invite your team');
    await page.keyboard.press('ArrowDown');
    await expect(tabs.nth(2)).toBeFocused();
    await expect(panel).toContainText('Assign a track');
    await page.keyboard.press('End');
    await expect(panel).toContainText('Your team’s progress');
    await page.keyboard.press('ArrowDown');
    await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
});

test('planes: los asientos son los del sistema, las cuentas cuadran y pagar por año cambia los tres precios', { tag: '@esencial' }, async ({ page }) => {
    await open(page);
    const number = (text) => Number(text.replace(/[^\d.]/g, ''));
    const month = {};
    for (const [index, id] of PAID.entries()) {
        const plan = page.locator('.org-plan').nth(index);
        await expect(plan.locator('h3')).toHaveText(PLANS[id].en);
        await expect(plan.locator('.org-points li').first()).toHaveText(`Up to ${PLANS[id].seats} people`);
        month[id] = number(await plan.locator('.org-price:visible strong').textContent());
        await expect(plan.locator('.org-bill:visible')).toHaveText(`Paid every 3 months: $${month[id] * 3} USD`);
        await expect(plan.locator('.org-points li').nth(1)).toContainText(`$${(month[id] / PLANS[id].seats).toFixed(2)} USD per person`);
    }
    await page.getByRole('radio', { name: 'By year, for less' }).check();
    for (const [index, id] of PAID.entries()) {
        const plan = page.locator('.org-plan').nth(index);
        const year = number(await plan.locator('.org-price:visible strong').textContent());
        await expect(plan.locator('.org-bill:visible')).toContainText(`You save $${month[id] * 12 - year} USD`);
    }
});

test('«Preguntar por» un plan llega al formulario con el plan escrito, y no pisa lo que ya se escribió', async ({ page }) => {
    await open(page, 'es');
    const note = page.locator('#org-form [name="note"]');
    const ask = (plan) => page.getByRole('link', { name: `Preguntar por ${plan}` }).click();
    await ask('Professional');
    await expect(page.locator('#org-form [name="interest"][value="training"]')).toBeChecked();
    await expect(note).toHaveValue('Nos interesa el plan Professional, por trimestre.');
    await ask('Essential');
    await expect(note).toHaveValue('Nos interesa el plan Essential, por trimestre.');
    await note.evaluate((field) => { field.value = 'Somos 12.'; });
    await ask('Institutional');
    await expect(note).toHaveValue('Somos 12.');
});

test('el resumen para quien aprueba lleva los precios que se ven y no promete una acreditación', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await open(page);
    await page.locator('#org-copy').click();
    await expect(page.locator('#org-copy-status')).toContainText('Copied');
    const text = await page.evaluate(() => navigator.clipboard.readText());
    for (const said of ['Professional: $89 USD a month', 'Up to 25 people', 'Paid every 3 months: $267 USD', '90-day pilot', 'not an official accreditation', 'stays with the camp']) expect(text).toContain(said);
});

test('lo que no está listo lo dice, y los cursos salen del catálogo con su estado', async ({ page }) => {
    await open(page);
    await expect(page.locator('.org-roster')).toContainText('Sample view');
    // El registro de quien se va y el informe ya existen en el campus de quien dirige: nada de la memoria de equipo está por hacerse.
    await expect(page.locator('.org-memory .org-pill')).toHaveCount(0);
    await expect(page.locator('.org-memory .org-keeps')).toContainText('The record stays');
    await expect(page.locator('.org-extras li')).toHaveCount(6);
    await expect(page.locator('#org-courses li')).toHaveCount(7);
    await expect(page.locator('#org-courses li').first()).toContainText('Open now');
    // Cada curso lleva su foto, y las filas de cuatro quedan completas: con siete, el primero ocupa dos lugares.
    await expect(page.locator('#org-courses img')).toHaveCount(7);
    await expect(page.locator('#org-courses .is-wide')).toHaveCount(1);
    await page.locator('#org-courses a').first().click();
    await expect(page.locator('#course-title')).toContainText('Fieldwork fundamentals');
});

test('cada pantalla del producto responde una pregunta, y el certificado es el de verdad, marcado como muestra, en los dos idiomas', async ({ page }) => {
    await open(page);
    await expect(page.locator('.org-show')).toHaveCount(4);
    for (const show of await page.locator('.org-show').all()) {
        await expect(show.locator('h3')).toContainText('“');
        await expect(show.locator('.org-screen')).toBeVisible();
    }
    await page.locator('#org-show-certificate').scrollIntoViewIfNeeded();
    const paper = page.locator('#org-diploma canvas');
    await expect(paper).toHaveAttribute('aria-label', /Sample Solara certificate/);
    await expect(page.locator('.org-season')).toHaveCount(2);
    await expect(page.locator('.org-season').last()).toContainText('Track assigned');
    await open(page, 'es');
    await page.locator('#org-show-certificate').scrollIntoViewIfNeeded();
    await expect(paper).toHaveAttribute('aria-label', /Ejemplo de un certificado/);
});

test('no se sale del ancho, también a 320 px', async ({ page }) => {
    await open(page, 'es');
    for (const width of [320, 768, 1100, 1920]) {
        await page.setViewportSize({ width, height: 800 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width} px`).toBeLessThanOrEqual(0);
    }
});

test('el equipo de ejemplo dice el nombre y el puesto de 30 personas, en los dos idiomas, y avisa que son de ejemplo', { tag: '@esencial' }, async ({ page }) => {
    await open(page);
    const people = page.locator('.org-crew-list li');
    await expect(people).toHaveCount(30);
    // Cada persona con su propia foto, sin repetir ninguna.
    expect(new Set(await people.locator('img').evaluateAll((images) => images.map((image) => image.getAttribute('src')))).size).toBe(30);
    await page.getByRole('button', { name: /^Example 11: / }).click();
    await expect(people.last()).toBeInViewport();
    await expect.poll(() => people.locator('img').evaluateAll((images) => images.every((image) => image.complete && image.naturalWidth > 0))).toBe(true);
    for (const [name, en, es] of [['James Mitchell', 'Camp Director', 'Director de campamento'], ['Matthew Walker', 'Facilities & Operations Manager', 'Gerente de instalaciones y operaciones'], ['Jason Coleman', 'Camp Quality Assurance Manager', 'Gerente de calidad del campamento']]) {
        const role = people.filter({ hasText: name }).locator('small');
        await expect(role).toHaveText(en);
        await expect(role).toHaveAttribute('data-es', es);
    }
    await expect(page.locator('.org-crew .org-note')).toContainText('Sample names');
});

test('cursos en Organizaciones: aunque el catálogo tenga más, salen ocho y primero los abiertos', async ({ page }) => {
    await page.route('**/js/data.js*', async (route) => {
        const reply = await route.fetch();
        await route.fulfill({ contentType: 'text/javascript', body: `${await reply.text()}\nfor (let n = 0; n < 5; n++) { courses.push({ ...courses[0], id: 'extra-' + n }); englishCourses['extra-' + n] = englishCourses.campo; }` });
    });
    await page.goto('/organizations.html');
    await expect(page.locator('#org-courses li')).toHaveCount(8);
    await expect(page.locator('#org-courses [data-open]')).toHaveCount(6);
    await expect(page.locator('#org-courses .is-wide')).toHaveCount(0);
});

test('los ejemplos van en un carrusel: barritas, flechas y vuelta al principio, sin que se pierda ninguno', { tag: '@esencial' }, async ({ page }) => {
    await open(page);
    const slides = page.locator('.org-slide');
    const count = page.locator('.org-deck-count');
    await expect(slides).toHaveCount(11);
    await expect(page.locator('.org-deck-bars button')).toHaveCount(11);
    await expect(count).toHaveText('1 of 11');
    await page.locator('#org-deck').evaluate((deck) => deck.scrollIntoView({ block: 'end', behavior: 'instant' }));
    await page.getByRole('button', { name: 'Next example' }).click();
    await expect(count).toHaveText('2 of 11');
    await expect(slides.nth(1)).toBeInViewport({ ratio: .5 });
    await expect(slides.first()).not.toBeInViewport();
    await page.getByRole('button', { name: 'Example 7: “I don’t know what to teach first”' }).click();
    await expect(slides.nth(6).locator('.org-screen')).toBeInViewport({ ratio: .5 });
    await expect(page.locator('.org-deck-bars [aria-current]')).toHaveAttribute('data-go', '6');
    await page.getByRole('button', { name: /^Example 11: / }).click();
    await expect(count).toHaveText('11 of 11');
    await page.getByRole('button', { name: 'Next example' }).click();
    await expect(count).toHaveText('1 of 11');
    // Los precios, el piloto, las preguntas y el contacto siguen en la página, fuera del carrusel.
    for (const id of ['org-courses-title', 'org-plans-title', 'org-pilot-title', 'org-faq-title', 'org-contact-title']) await expect(page.locator(`.org-section #${id}`)).toBeVisible();
});

test('carrusel en el celular: toma el alto de cada ejemplo y las flechas no cambian de lugar', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, 'es');
    const next = page.getByRole('button', { name: 'Ejemplo siguiente' });
    await next.scrollIntoViewIfNeeded();
    const top = () => next.evaluate((button) => Math.round(button.getBoundingClientRect().top - document.getElementById('org-deck').getBoundingClientRect().top));
    const before = await top();
    for (let step = 2; step <= 4; step++) {
        await next.click();
        await expect(page.locator('.org-deck-count')).toHaveText(`${step} de 11`);
        await expect.poll(() => page.evaluate((index) => { const track = document.getElementById('org-track'); return Math.abs(track.offsetHeight - track.children[index].offsetHeight) + Math.abs(track.scrollLeft - index * track.clientWidth); }, step - 1)).toBeLessThanOrEqual(2);
        expect(await top()).toBe(before);
    }
});
