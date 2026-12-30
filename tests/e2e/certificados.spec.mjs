// Certificados: el código QR, el archivo PDF y lo que se puede hacer con ellos en el campus.
import { test, expect } from '@playwright/test';
import { qrMatrix, correction } from '../../site/js/qr.js';
import { buildPdf } from '../../site/js/pdf.js';
import { readFileSync } from 'node:fs';
import { mockServer, owned, paid, certificate, progress } from './micampus-server.mjs';

// Lector de QR escrito aparte del generador: si los dos estuvieran mal de la misma forma, no se entenderían.
const DATA_BLOCKS = { 1: [16], 2: [28], 3: [44], 4: [32, 32], 5: [43, 43], 6: [27, 27, 27, 27], 7: [31, 31, 31, 31] };
const FORMATS_M = ['101010000010010', '101000100100101', '101111001111100', '101101101001011', '100010111111001', '100000011001110', '100111110010111', '100101010100000'];
function readQr(grid) {
    const size = grid.length;
    const version = (size - 17) / 4;
    const at = (x, y) => (grid[y][x] ? 1 : 0);
    const format = [[0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8], [7, 8], [8, 8], [8, 7], [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0]].map(([x, y]) => at(x, y)).join('');
    const mask = FORMATS_M.indexOf(format);
    const flip = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => ((y >> 1) + Math.floor(x / 3)) % 2, (x, y) => (x * y) % 2 + (x * y) % 3, (x, y) => ((x * y) % 2 + (x * y) % 3) % 2, (x, y) => ((x * y) % 3 + (x + y) % 2) % 2][mask];
    const corner = version > 1 ? size - 7 : -9;
    const reserved = (x, y) => x === 6 || y === 6 || (x < 9 && y < 9) || (x < 9 && y >= size - 8) || (y < 9 && x >= size - 8)
        || (Math.abs(x - corner) <= 2 && Math.abs(y - corner) <= 2)
        || (version >= 7 && ((y < 6 && x >= size - 11) || (x < 6 && y >= size - 11) || [[6, 22], [22, 6], [22, 22], [22, 38], [38, 22]].some(([a, b]) => Math.abs(x - a) <= 2 && Math.abs(y - b) <= 2)));
    const bits = [];
    let up = true;
    for (let x = size - 1; x > 0; x -= 2) {
        if (x === 6) x -= 1;
        for (let step = 0; step < size; step++) for (const column of [x, x - 1]) { const y = up ? size - 1 - step : step; if (!reserved(column, y)) bits.push(at(column, y) ^ (flip(column, y) === 0 ? 1 : 0)); }
        up = !up;
    }
    const words = Array.from({ length: Math.floor(bits.length / 8) }, (_, index) => parseInt(bits.slice(index * 8, index * 8 + 8).join(''), 2));
    const sizes = DATA_BLOCKS[version];
    const blocks = sizes.map(() => []);
    for (let index = 0, next = 0; index < Math.max(...sizes); index++) for (const [block, length] of sizes.entries()) if (index < length) blocks[block].push(words[next++]);
    const stream = blocks.flat().map((word) => word.toString(2).padStart(8, '0')).join('');
    const length = parseInt(stream.slice(4, 12), 2);
    return { mask, mode: stream.slice(0, 4), text: new TextDecoder().decode(Uint8Array.from({ length }, (_, index) => parseInt(stream.slice(12 + index * 8, 20 + index * 8), 2))) };
}

test('código QR: se lee de vuelta el mismo enlace, en cada tamaño', () => {
    // Ejemplo publicado del estándar (versión 1, nivel M).
    expect(correction([32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17], 10)).toEqual([196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
    for (const text of ['SFS-7K3Q', 'https://solara.example/a', 'http://localhost:8787/certificate.html', 'http://localhost:8787/certificate.html?folio=SFS-7K3Q-X9M2', 'https://solarafieldschool.com/certificate.html?folio=SFS-7K3Q-X9M2', 'https://carlosrebolled.github.io/Solana/certificate.html?folio=SFS-7K3Q-X9M2&idioma=ñ', `https://solara.example/${'a'.repeat(95)}`]) {
        expect(readQr(qrMatrix(text)), text).toMatchObject({ mode: '0100', text });
    }
    expect(() => qrMatrix('x'.repeat(214))).toThrow('demasiado largo');
});

test('PDF: cada objeto está donde dice la tabla, con su página, su texto y sus enlaces', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
    const page = { jpeg, pixels: [30, 20], size: [792, 612], texts: [{ text: 'Ana María Solís Nguyễn 李', x: 100, y: 200, size: 20 }], links: [{ url: 'https://solara.example/certificate.html?folio=SFS-(1)', x: 10, y: 20, width: 30, height: 40 }] };
    const text = Buffer.from(buildPdf([page, page], { title: 'Certificado · Ñandú 李', subject: 'Campo', language: 'es', created: new Date('2026-12-23T10:00:00Z') })).toString('latin1');
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    const table = Number(text.match(/startxref\n(\d+)\n%%EOF\n$/)[1]);
    expect(text.slice(table, table + 5)).toBe('xref\n');
    const starts = [...text.slice(table).matchAll(/^(\d{10}) 00000 n $/gm)].map(([, start]) => Number(start));
    starts.forEach((start, index) => expect(text.slice(start, start + `${index + 1} 0 obj`.length)).toBe(`${index + 1} 0 obj`));
    expect(text).toContain(`/Size ${starts.length + 1} /Root 1 0 R /Info 3 0 R`);
    expect(text.match(/\/MediaBox \[0 0 792 612\]/g)).toHaveLength(2);
    for (const [, length, body] of text.matchAll(/\/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/g)) expect(body.length).toBe(Number(length));
    // El título va completo (UTF-16) y el texto invisible deja fuera solo lo que esa letra no tiene.
    expect(text).toContain(`/Title <feff${[...'Certificado · Ñandú 李'].map((letter) => letter.charCodeAt(0).toString(16).padStart(4, '0')).join('')}>`);
    expect(text).toContain(`3 Tr\n/F 20 Tf 100 Tz 1 0 0 1 100 412 Tm <${Buffer.from('Ana María Solís Nguyen ', 'latin1').toString('hex')}> Tj`);
    expect(text).toContain('/Rect [10 552 40 592] /A << /S /URI /URI (https://solara.example/certificate.html?folio=SFS-\\(1\\)) >>');
});

// ── En el campus ─────────────────────────────────────────────────────────────────────────

// Texto que lleva el PDF (va invisible sobre el dibujo) y cuántas páginas tiene.
async function readPdf(download) {
    const text = readFileSync(await download.path()).toString('latin1');
    return { pages: text.match(/\/Type \/Page\b/g).length, text: [...text.matchAll(/<([0-9a-f]+)> Tj/g)].map(([, hex]) => Buffer.from(hex, 'hex').toString('latin1')).join('\n'), links: [...text.matchAll(/\/URI \((.+?)\) >>/g)].map(([, url]) => url) };
}
const downloadBy = async (page, click) => { const [download] = await Promise.all([page.waitForEvent('download'), click()]); return download; };
const toasts = (page) => page.locator('.campus-toast');
async function openCampus(page, hash, options) {
    const server = await mockServer(page, options);
    await page.goto(`/campus.html${hash}`);
    await expect(page.locator('#view-title')).toBeVisible();
    return server;
}

test('certificado: se descarga en PDF con el nombre, el curso, el folio y el enlace para verificarlo', { tag: '@esencial' }, async ({ page }) => {
    await openCampus(page, '#certificates', { state: progress('campo:0', 'campo:1'), certificates: [certificate('campo')] });
    const card = page.locator('.campus-cert');
    await expect(card.locator('.cert-state')).toContainText('Emitido y verificable');
    const file = await downloadBy(page, () => card.locator('[data-certificate-pdf="campo"]').click());
    expect(file.suggestedFilename()).toBe('solara-certificado-sfs-7k3q-x9m2.pdf');
    const pdf = await readPdf(file);
    expect(pdf.pages).toBe(1);
    for (const part of ['Certificado de finalización', certificate('campo').name, certificate('campo').titleEs, 'SFS-7K3Q-X9M2']) expect(pdf.text, part).toContain(part);
    expect(pdf.links[0]).toMatch(/certificate\.html\?folio=SFS-7K3Q-X9M2$/);
    await expect(toasts(page).last()).toContainText('Certificado descargado en PDF.');
    // Con uno solo no se ofrece «todos».
    await expect(page.locator('[data-certificate-pdf="todos"]')).toHaveCount(0);
});

test('certificado: el botón dice qué está haciendo, no se puede tocar dos veces y vuelve a quedar igual', async ({ page }) => {
    await openCampus(page, '#certificates', { state: progress('campo:0', 'campo:1'), certificates: [certificate('campo')] });
    const button = page.locator('.campus-cert [data-certificate-pdf="campo"]');
    const before = await button.innerHTML();
    // Todo lo que dice el botón, desde que se toca.
    await button.evaluate((node) => { window.said = []; new MutationObserver(() => window.said.push([node.textContent.trim(), node.disabled].join())).observe(node, { childList: true, characterData: true, subtree: true }); });
    await downloadBy(page, () => button.click());
    await expect(button).toBeEnabled();
    expect(await page.evaluate(() => window.said[0])).toBe('Creando el PDF…,true');
    expect(await button.innerHTML()).toBe(before);
});

test('certificado en grande: se elige el idioma, se guarda como imagen y el aviso queda por encima de la ventana', async ({ page }) => {
    await openCampus(page, '#certificates', { state: progress('campo:0', 'campo:1'), certificates: [certificate('campo')] });
    await page.locator('[data-certificate="campo"]').click();
    const dialog = page.locator('#certificate-dialog');
    await expect(dialog.locator('.certificate-course')).toHaveText(certificate('campo').titleEs);
    await dialog.locator('[data-diploma-language="en"]').click();
    await expect(dialog.locator('.certificate-course')).toHaveText(certificate('campo').titleEn);
    await expect(dialog.locator('[data-diploma-language="en"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(dialog.locator('[data-diploma-language="en"]')).toBeFocused();
    const pdf = await downloadBy(page, () => dialog.locator('#certificate-pdf').click());
    expect(pdf.suggestedFilename()).toBe('solara-certificate-sfs-7k3q-x9m2.pdf');
    expect((await readPdf(pdf)).text).toContain('Certificate of completion');
    const image = await downloadBy(page, () => dialog.locator('#certificate-image').click());
    expect(image.suggestedFilename()).toMatch(/\.png$/);
    expect(readFileSync(await image.path()).subarray(1, 4).toString()).toBe('PNG');
    // El aviso está dentro de la ventana: se ve y se puede cerrar. Al cerrarla vuelve a la página.
    await expect(dialog.locator('.campus-toast').last()).toContainText('Imagen descargada.');
    await dialog.locator('.campus-toast').last().locator('.toast-close').click();
    await expect(dialog.locator('.campus-toast', { hasText: 'Imagen descargada.' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page.locator('body > #campus-toasts')).toHaveCount(1);
    // El campus sigue en español.
    await expect(page.locator('#view-title')).toHaveText('Certificados');
});

test('certificado por ganar: dice que también hay que aprobar el examen, si el curso lo tiene', async ({ page }) => {
    await page.addInitScript(() => { for (const store of [localStorage, sessionStorage]) store.setItem('solara-demo-session', JSON.stringify({ account: 'demo' })); });
    await page.goto('/campus.html#certificates');
    await expect(page.locator('.campus-cert-next small').first()).toHaveText(/ y aprueba su examen para desbloquear tu certificado de finalización\.$/);
});

test('varios certificados: se descargan juntos en un PDF, sin los anulados', async ({ page }) => {
    await openCampus(page, '#certificates', { certificates: [certificate('campo'), certificate('aves', { folio: 'SFS-AAAA-BBBB', titleEs: 'Aves del bosque', titleEn: 'Forest birds' }), certificate('rio', { folio: 'SFS-CCCC-DDDD', titleEs: 'Ríos y quebradas', titleEn: 'Rivers', revoked: true, revokedAt: '2026-12-01T10:00:00.000Z' })] });
    await expect(page.locator('.campus-cert')).toHaveCount(3);
    const file = await downloadBy(page, () => page.locator('[data-certificate-pdf="todos"]').click());
    expect(file.suggestedFilename()).toBe('solara-certificados.pdf');
    const pdf = await readPdf(file);
    expect(pdf.pages).toBe(2);
    expect(pdf.text).toContain('Aves del bosque');
    expect(pdf.text).not.toContain('Ríos y quebradas');
});

test('recibo: se descarga en PDF con sus cursos y el total', { tag: '@esencial' }, async ({ page }) => {
    await openCampus(page, '#billing', { enrollments: [owned('campo'), owned('biodiversidad')], purchases: [paid('campo', { amount: 33.15 }), paid('biodiversidad', { amount: 28.47 })] });
    await page.locator('[data-receipt="SOL-0001"]').first().click();
    const file = await downloadBy(page, () => page.locator('#receipt-pdf').click());
    expect(file.suggestedFilename()).toBe('solara-recibo-SOL-0001.pdf');
    const { text } = await readPdf(file);
    for (const part of ['Recibo de pago', 'SOL-0001', 'Fundamentos de trabajo de campo', '61,62', 'No es una factura fiscal']) expect(text, part).toContain(part);
    expect(text).not.toContain('Demostración');
});

// Dónde quedó cada texto del PDF, en unidades de la hoja (100 por pulgada): el texto invisible mide lo mismo que el dibujo.
async function placed(page, download) {
    const raw = readFileSync(await download.path()).toString('latin1');
    const height = Number(raw.match(/\/MediaBox \[0 0 [\d.]+ ([\d.]+)\]/)[1]);
    const texts = [...raw.matchAll(/\/F ([\d.]+) Tf ([\d.]+) Tz 1 0 0 1 ([\d.]+) ([\d.]+) Tm <([0-9a-f]+)> Tj/g)]
        .map(([, size, stretch, x, y, hex]) => ({ size: size / 0.72, stretch: stretch / 100, x: x / 0.72, y: (height - y) / 0.72, text: Buffer.from(hex, 'hex').toString('latin1') }));
    return page.evaluate((list) => {
        const ctx = document.createElement('canvas').getContext('2d');
        return list.map((item) => { ctx.font = `400 ${item.size}px Helvetica, Arial, sans-serif`; return { ...item, right: item.x + ctx.measureText(item.text).width * item.stretch }; });
    }, texts);
}
const longName = (letters) => 'María Fernanda de los Ángeles Villalobos Rodríguez Montenegro Castellanos Etcheverría de la Fuente Santamaría Bustamante y Arce'.slice(0, letters - 1).trimEnd().padEnd(letters, 'z');

test('nombres largos: en los PDF no se salen del marco ni se enciman con otro dato, y uno normal queda como siempre', async ({ page }) => {
    const server = await openCampus(page, '#certificates', { state: progress('campo:0', 'campo:1'), certificates: [certificate('campo')] });
    const diploma = async (name) => {
        server.certificates = [certificate('campo', { name })];
        server.user.name = name;
        await page.goto('/campus.html#certificates');
        await page.reload();
        return placed(page, await downloadBy(page, () => page.locator('[data-certificate-pdf="campo"]').click()));
    };
    const parts = (texts, name) => texts.filter(({ text }) => text.length > 2 && name.includes(text));
    const [normal] = parts(await diploma('Ana Solís'), 'Ana Solís');
    expect([Math.round(normal.size), Math.round(normal.y)]).toEqual([66, 384]);
    for (const [letters, rows] of [[40, 1], [80, 2], [120, 2]]) {
        const name = longName(letters);
        const found = parts(await diploma(name), name);
        expect(found.map(({ text }) => text).join(' '), `${letters} letras`).toBe(name);
        expect(found, `${letters} letras`).toHaveLength(rows);
        for (const row of found) {
            expect(row.x, `${letters} letras`).toBeGreaterThanOrEqual(149);
            expect(row.right, `${letters} letras`).toBeLessThanOrEqual(951);
            expect(row.size).toBeGreaterThan(15);
        }
        // Historial: cada dato en su columna (la segunda empieza en 425) y sin bajar hasta el dato siguiente.
        await page.goto('/campus.html#record');
        const facts = await placed(page, await downloadBy(page, () => page.locator('#record-pdf').click()));
        const mine = parts(facts, name).filter(({ y }) => y < 250);
        expect(mine.map(({ text }) => text).join(' '), `${letters} letras`).toBe(name);
        for (const row of mine) expect(row.right, `${letters} letras`).toBeLessThan(425);
        const email = facts.find(({ text }) => text === 'ana@example.com');
        expect([Math.round(email.x), Math.round(email.size)]).toEqual([425, 14]);
    }
});

// ── Avisos emergentes ────────────────────────────────────────────────────────────────────

test('avisos: el tiempo se detiene mientras se leen, el mismo no se repite y nunca hay más de tres', async ({ page }) => {
    await openCampus(page, '#home', {});
    const show = (options) => page.evaluate(async (value) => { const { showToast } = await import('/js/toasts.js'); showToast(document.getElementById('campus-toasts'), value); }, options);
    await show({ html: 'Uno', seconds: 1 });
    await toasts(page).first().hover();
    await page.waitForTimeout(1500);
    await expect(toasts(page), 'con el ratón encima no se va').toHaveCount(1);
    await page.mouse.move(5, 400);
    await expect(toasts(page)).toHaveCount(0, { timeout: 3000 });
    for (const html of ['Dos', 'Dos', 'Tres', 'Cuatro', 'Cinco']) await show({ html, seconds: 20 });
    await expect(toasts(page)).toHaveText(['Tres', 'Cuatro', 'Cinco']);
    // El más nuevo se ve arriba y ninguno se sale de la pantalla.
    const boxes = await toasts(page).evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().top));
    expect(boxes).toEqual([...boxes].sort((a, b) => b - a));
    await page.setViewportSize({ width: 320, height: 640 });
    const last = await toasts(page).last().boundingBox();
    expect([last.x >= 0, last.x + last.width <= 320]).toEqual([true, true]);
});
