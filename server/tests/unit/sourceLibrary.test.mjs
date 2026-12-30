// Blog: biblioteca de fuentes con sus seis criterios y archivo de Search Console.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEnv } from '../support/fakes.mjs';
import { panelOf } from '../support/panel.mjs';
import { addCitation, advice, citation, isReady, readPerformance } from '../../../site/js/source-rules.js';
import { pastMonth, thisMonth, moveMonth } from '../../../site/js/months.js';
import { inEnglish } from '../../../site/js/server-messages.js';

const CHECKS = Object.fromEntries(['author', 'date', 'references', 'method', 'relevant', 'traceable'].map((key) => [`check_${key}`, true]));
const SOURCE = { title: 'Outdoor learning review', author: 'Ana Mora', year: '2023', url: 'https://doi.org/10.1/abc', origin: 'primary', topic: 'educacion', supports: 'Page 4', ...CHECKS };

test('una fuente se guarda una vez, dice qué criterios cumple y en qué artículos se usa', async () => {
    const env = createEnv();
    const call = await panelOf(env, 'editor');
    const { data } = await call('POST', '/api/admin/sources', SOURCE);
    const again = await call('POST', '/api/admin/sources', { ...SOURCE, title: 'Other name' });
    assert.deepEqual([again.code, again.field], [409, 'url']);
    assert.match(inEnglish(again.message), /already in the library: “Outdoor learning review”/);
    assert.equal((await call('POST', '/api/admin/sources', { ...SOURCE, url: 'http://sin-seguridad.org' })).field, 'url');
    assert.equal((await call('POST', '/api/admin/sources', { ...SOURCE, title: '' })).field, 'title');
    await call('POST', '/api/admin/posts', { title_en: 'Outside', status: 'draft', sources: citation({ ...SOURCE, year: 2023 }) });
    const [saved] = (await call('GET', '/api/admin/sources')).data.sources;
    assert.deepEqual([saved.year, isReady(saved), saved.posts.map((post) => post.id)], [2023, true, ['outside']]);
    assert.equal((await call('PUT', `/api/admin/sources/${data.id}`, { ...SOURCE, check_method: false, updated_at: 'otra' })).code, 409);
    assert.equal((await call('PUT', `/api/admin/sources/${data.id}`, { ...SOURCE, check_method: false, updated_at: saved.updated_at })).code, 200);
    assert.equal(isReady((await call('GET', '/api/admin/sources')).data.sources[0]), false);
    assert.match(await (await call.raw('GET', '/api/admin/export/sources?lang=en')).text(), /Outdoor learning review/);
    assert.equal((await call('DELETE', `/api/admin/sources/${data.id}`)).code, 200);
    assert.equal((await call('GET', '/api/admin/posts/outside')).data.sources, citation({ ...SOURCE, year: 2023 }), 'el artículo conserva su texto');
});

test('la cita se agrega una sola vez', () => {
    const line = 'Ana Mora (2023). Outdoor learning review. https://doi.org/10.1/abc';
    assert.equal(citation({ ...SOURCE, year: 2023 }), line);
    assert.equal(addCitation('Otra guía', { ...SOURCE, year: 2023 }), `Otra guía\n${line}`);
    assert.equal(addCitation(line, { ...SOURCE, year: 2023 }), line);
});

const FILE = '\uFEFFTop pages,Clicks,Impressions,CTR,Position\nhttps://solarafieldschool.com/article?post=outside,12,"1,000",1.2%,8\nhttps://solarafieldschool.com/articulo.html?post=outside,3,500,0.6%,14\nhttps://solarafieldschool.com/courses/campo,9,90,10%,3\nhttps://solarafieldschool.com/article?post=borrado,1,10,10%,2\n';

test('el archivo de Search Console se lee en los dos idiomas y junta las direcciones del mismo artículo', () => {
    assert.deepEqual(readPerformance(FILE).find((row) => row.post_id === 'outside'), { post_id: 'outside', clicks: 15, impressions: 1500, position: 10 });
    assert.equal(readPerformance('Páginas principales,Clics,Impresiones,CTR,Posición\nhttps://x.org/article?post=a,2,"1.200","0,2 %","9,5"')[0].impressions, 1200);
    assert.equal(readPerformance('Nombre,Correo\nAna,ana@x.org'), null);
    assert.deepEqual([advice({ clicks: 1, impressions: 500, position: 4 }), advice({ clicks: 5, impressions: 60, position: 12 }), advice({ clicks: 50, impressions: 500, position: 4 }), advice({ clicks: null, impressions: null })], ['title', 'close', '', '']);
});

test('cargar un mes otra vez no suma dos veces, y se ve el cambio contra el mes anterior', async () => {
    const env = createEnv();
    const call = await panelOf(env, 'editor');
    await call('POST', '/api/admin/posts', { title_en: 'Outside', status: 'draft' });
    await env.DB.prepare("UPDATE posts SET status = 'published', published_at = '2026-01-01T00:00:00.000Z'").run();
    const month = pastMonth();
    assert.equal((await call('PUT', '/api/admin/performance', { month: moveMonth(month, -1), file: FILE.replace(',12,', ',2,') })).code, 200);
    for (let turn = 0; turn < 2; turn += 1) assert.equal((await call('PUT', '/api/admin/performance', { month, file: FILE })).code, 200);
    const { data } = await call('GET', '/api/admin/performance');
    assert.deepEqual([data.month, data.months.length, data.posts[0].clicks, data.posts[0].clicks_before], [month, 2, 15, 5]);
    assert.equal((await call('PUT', '/api/admin/performance', { month: moveMonth(thisMonth(), 1), file: FILE })).field, 'month');
    for (const file of ['hola,mundo', 'Top pages,Clicks,Impressions,CTR,Position\nhttps://x.org/,1,1,1%,1']) {
        const answer = await call('PUT', '/api/admin/performance', { month, file });
        assert.equal(answer.field, 'file');
        assert.notEqual(inEnglish(answer.message), answer.message);
    }
});
