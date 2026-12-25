// Panel: el botón que trabaja, el aviso al salir de un campo, la equis del buscador, el menú que nace de su botón y las cifras.
import { test, expect } from '@playwright/test';

async function open(page, hash, { calm = false } = {}) {
    await page.emulateMedia({ reducedMotion: calm ? 'reduce' : 'no-preference' });
    await page.addInitScript(() => localStorage.setItem('solara-language', 'es'));
    await page.goto('/admin.html?demo=admin');
    await expect(page.locator('#school-numbers')).toBeVisible();
    if (hash !== 'panel') await page.evaluate((value) => { location.hash = `#/${value}`; }, hash);
    await expect(page.locator('#school-numbers')).toHaveCount(hash === 'panel' ? 1 : 0);
    await expect(page.locator('#adm-main h1')).toBeVisible();
    await expect(page.locator('#adm-main .adm-skeleton')).toHaveCount(0);
}

test('un botón trabajando lo dice en el momento y vuelve igual, con su ícono y su foco; el de una fila no cambia de ancho', async ({ page }) => {
    await open(page, 'pedidos');
    const found = await page.evaluate(async () => {
        const { busy } = await import('/admin/core/ui.js');
        const box = document.getElementById('adm-main');
        box.insertAdjacentHTML('beforeend', '<button class="adm-btn" id="big" type="button"><svg width="10" height="10"></svg>Guardar curso</button><button class="adm-btn sm" id="small" type="button">Ver</button>');
        const results = [];
        for (const id of ['big', 'small']) {
            const button = document.getElementById(id);
            const [html, width] = [button.innerHTML, button.offsetWidth];
            button.focus();
            let go;
            const done = busy(button, () => new Promise((resolve) => { go = resolve; }));
            results.push({ text: button.textContent, off: button.disabled, busy: button.getAttribute('aria-busy'), wider: button.offsetWidth - width });
            go();
            await done;
            results.push({ same: button.innerHTML === html, off: button.disabled, focus: document.activeElement === button, busy: button.hasAttribute('aria-busy') });
        }
        return results;
    });
    expect(found[0].text).toMatch(/^(Guardando|Saving)…$/);
    expect(found[0]).toMatchObject({ off: true, busy: 'true' });
    expect(found[2].text).toMatch(/(Un momento|One moment)…$/);
    expect(found[2]).toMatchObject({ off: true, busy: 'true', wider: 0 });
    for (const after of [found[1], found[3]]) expect(after).toEqual({ same: true, off: false, focus: true, busy: false });
});

test('al salir de un campo mal escrito se avisa ahí, sin mover el cursor, y se quita al corregirlo', async ({ page }) => {
    await open(page, 'ajustes');
    const email = page.locator('form[data-key="discountContactEmail"] [name="email"]');
    const note = page.locator('.adm-field-wrong');
    await email.fill('');
    await email.pressSequentially('ana@');
    await expect(note, 'mientras se escribe no se reclama').toHaveCount(0);
    await page.keyboard.press('Tab');
    await expect(note).toBeVisible();
    await expect(email).toHaveAttribute('aria-invalid', 'true');
    await expect(email).not.toBeFocused();
    await email.fill('ana@ejemplo.test');
    await expect(note).toHaveCount(0);
    await expect(email).not.toHaveAttribute('aria-invalid');
});

test('salir de un campo tocando «Cancelar» no hace perder el toque, aunque aparezca el aviso', async ({ page }) => {
    await open(page, 'cupones');
    await page.locator('#adm-main .adm-head .adm-btn').last().click();
    const dialog = page.locator('#adm-dialog');
    await dialog.locator('[name="max_uses"]').click();
    await page.keyboard.type('0');
    await dialog.locator('[data-close]').click();
    await expect(page.locator('.ask')).toBeVisible();
});

test('buscador: la equis sale al escribir, lo vacía y quita la búsqueda ya puesta', async ({ page }) => {
    await open(page, 'pedidos');
    const search = page.locator('#adm-main input[name="q"]');
    const clear = page.locator('[data-search-clear]');
    await expect(clear).toBeHidden();
    await search.fill('ana');
    await search.press('Enter');
    await expect(page).toHaveURL(/q=ana/);
    await expect(clear).toBeVisible();
    await clear.click();
    await expect(page).not.toHaveURL(/q=ana/);
    await expect(search).toHaveValue('');
    await expect(search).toBeFocused();
});

test('menú de una fila: nace de su botón y queda en su lugar; sin animaciones, no se mueve', async ({ page }) => {
    await open(page, 'cursos');
    for (const calm of [false, true]) {
        await page.emulateMedia({ reducedMotion: calm ? 'reduce' : 'no-preference' });
        const dots = page.locator('#adm-main .adm-dots').first();
        await dots.click();
        const menu = page.locator('.adm-menu:popover-open');
        await expect(menu).toHaveClass(/fx-drop/);
        expect(await menu.evaluate((node) => getComputedStyle(node).animationName)).toBe(calm ? 'none' : 'd-nace');
        await menu.evaluate((node) => Promise.all(node.getAnimations().map((move) => move.finished)));
        const [button, box] = [await dots.boundingBox(), await menu.boundingBox()];
        expect(Math.abs(box.x + box.width - button.x - button.width)).toBeLessThan(2);
        await page.keyboard.press('Escape');
    }
});

test('menú de una fila: al elegir algo que tarda, gira su «⋯» y después queda igual', async ({ page }) => {
    await open(page, 'cupones');
    const dots = page.locator('#adm-main .adm-dots').first();
    const before = await dots.innerHTML();
    await page.evaluate(async () => {
        const { busy } = await import('/admin/core/ui.js');
        document.querySelector('#adm-main .adm-menu [data-copy-coupon]').addEventListener('click', (event) => {
            event.stopPropagation();
            busy(event.currentTarget, () => new Promise((resolve) => { window.finish = resolve; }));
        });
    });
    await dots.click();
    await page.locator('.adm-menu:popover-open [data-copy-coupon]').click();
    await expect(dots).toHaveAttribute('aria-busy', 'true');
    await expect(dots).toBeDisabled();
    await page.evaluate(() => window.finish());
    await expect(dots).toBeEnabled();
    expect(await dots.innerHTML()).toBe(before);
    await expect(dots).toBeFocused();
});

test('clase: quitar subtítulos, quitar una pregunta y ordenarlas dicen que están trabajando', async ({ page }) => {
    await open(page, 'cursos/campo');
    // Las tres respuestas esperan a que la prueba las suelte.
    await page.evaluate(async () => {
        const { Learning } = await import('/admin/models/learning.js');
        for (const name of ['removeCaptions', 'removeQuestion', 'reorderQuestions']) {
            const real = Learning[name];
            Learning[name] = async (...given) => { await new Promise((resolve) => { window.finish = resolve; }); return real(...given); };
        }
    });
    await page.locator('[data-id="campo-1"] [data-edit]').click();
    const questions = page.locator('[data-learn="questions"] li');
    await expect(questions.first()).toBeVisible();
    await page.locator('[data-cc="es"] [data-captions]').click();
    const sheet = page.locator('dialog.adm-dialog:not(#adm-dialog)');
    await sheet.locator('[name="text"]').fill('1\n00:00:01,000 --> 00:00:05,000\nHola\n');
    await sheet.locator('[type="submit"]').click();
    await expect(sheet).toHaveCount(0);

    const waits = async (button) => { await expect(button).toHaveAttribute('aria-busy', 'true'); await expect(button).toBeDisabled(); await page.evaluate(() => window.finish()); };
    const confirm = () => page.locator('.ask').getByRole('button', { name: /^(Quitar|Remove)$/ }).click();
    const uncaption = page.locator('[data-cc="es"] [data-uncaption]');
    await uncaption.click();
    await confirm();
    await waits(uncaption);
    await expect(uncaption).toHaveCount(0);
    const [total, first] = [await questions.count(), await questions.first().getAttribute('data-question')];
    const down = page.locator(`[data-question="${first}"] [data-shift="1"]`);
    await down.click();
    await waits(down);
    await expect(questions.nth(1)).toHaveAttribute('data-question', first);
    await expect(down).not.toHaveAttribute('aria-busy');
    const remove = page.locator(`[data-question="${first}"] [data-unquestion]`);
    await remove.click();
    await confirm();
    await waits(remove);
    await expect(questions).toHaveCount(total - 1);
});

test('cifras: al cambiar el periodo queda el número nuevo, como texto simple', async ({ page }) => {
    await open(page, 'panel');
    await page.locator('#school-period [data-days="7"]').click();
    await expect(page.locator('#school-numbers')).toContainText('7');
    await expect(page.locator('#school-numbers .adm-stat > strong > span')).toHaveCount(0);
});

for (const theme of ['dark', 'light', 'black', 'brown']) test(`tarjetas (${theme}): sombra suave y borde; crece solo en las que son enlace`, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem('solara-theme', value), theme);
    await open(page, 'panel', { calm: true });
    const shadow = (node) => node.evaluate((card) => getComputedStyle(card).boxShadow);
    const [plain, link] = [page.locator('div.adm-stat').first(), page.locator('a.adm-stat').first()];
    const before = await shadow(plain);
    expect(before).toContain('2px 4px 12px');
    expect(await plain.evaluate((card) => getComputedStyle(card).borderTopWidth)).toBe('1px');
    await plain.hover();
    expect(await shadow(plain)).toBe(before);
    await link.hover();
    await expect.poll(() => shadow(link)).toContain('2px 4px 16px');
});
