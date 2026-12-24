// Formato del texto de los artículos (el mismo que se escribe en el panel → Blog) y artículos de ejemplo.
import './es.mjs';
import { test } from 'node:test';
import { deepEqual, equal, ok } from 'node:assert/strict';
import { parseBody, parseSources, blockText, staticPosts, topics } from '../../site/js/posts.js';
import { checkItems, checkKeys } from '../../site/js/checklist.js';

test('parseBody: párrafos, subtítulos, listas, pasos numerados y notas', () => {
    const sections = parseBody([
        'Introducción en dos',
        'líneas.',
        '',
        '## Qué llevar',
        '',
        '- Agua',
        '- Lápiz',
        '',
        '## Pasos',
        '1. Primero',
        '2) Segundo',
        '',
        '> Consejo: anota la hora.',
        '',
        'Texto con <b>etiquetas</b> que no se interpretan.'
    ].join('\r\n'));
    deepEqual(sections, [
        ['', ['Introducción en dos líneas.']],
        ['Qué llevar', [{ list: 'ul', items: ['Agua', 'Lápiz'] }]],
        ['Pasos', [{ list: 'ol', items: ['Primero', 'Segundo'] }, { note: 'Consejo: anota la hora.' }, 'Texto con <b>etiquetas</b> que no se interpretan.']]
    ]);
    equal(blockText({ list: 'ul', items: ['a', 'b'] }), 'a b');
    equal(blockText({ note: 'n' }), 'n');
    // Un año al inicio de un párrafo no lo vuelve una lista.
    deepEqual(parseBody('2026. Fue un buen año.'), [['', ['2026. Fue un buen año.']]]);
    // Texto viejo (solo párrafos y subtítulos) se lee igual que antes.
    deepEqual(parseBody('## Uno\n\nA\n\nB'), [['Uno', ['A', 'B']]]);
    deepEqual(parseBody(''), []);
});

test('parseBody: listas que se marcan', () => {
    deepEqual(parseBody('- [ ] Agua\n- [x] Lápiz\n- [] Abrigo\n- Una viñeta normal\n- [enlace] tampoco'), [['', [
        { list: 'check', items: ['Agua', 'Lápiz', 'Abrigo'] },
        { list: 'ul', items: ['Una viñeta normal', '[enlace] tampoco'] }
    ]]]);
    // Para contar palabras y buscar, solo cuenta el texto: ni los corchetes ni la marca.
    equal(blockText(parseBody('- [ ] Agua\n- [ ] Lápiz')[0][1][0]), 'Agua Lápiz');
});

test('listas que se marcan: cada punto tiene una clave que resiste el cambio de idioma y cambia con su texto', () => {
    const post = staticPosts.find(({ id }) => id === 'salida-de-campo-segura');
    const [es, en] = [checkItems(parseBody(post.es[2])), checkItems(parseBody(post.en[2]))];
    equal(es.length, 16);
    const keys = checkKeys(es, en);
    deepEqual(checkKeys(en, es), keys);
    equal(new Set(keys).size, keys.length);
    // Si se corrige un punto, solo ese pierde su marca.
    const changed = checkKeys(['Otra cosa', ...es.slice(1)], en);
    ok(changed[0] !== keys[0]);
    deepEqual(changed.slice(1), keys.slice(1));
    // Con distinta cantidad de puntos por idioma cada lista va por su lado, y dos puntos iguales no comparten marca.
    deepEqual(checkKeys(['a', 'b'], ['a']), checkKeys(['a', 'b']));
    equal(new Set(checkKeys(['a', 'a', 'b'])).size, 3);
});

test('parseBody: imágenes dentro del texto', () => {
    deepEqual(parseBody('Antes.\n\n[imagen: field | Un sendero al amanecer]\n[Image: Forest-2]\n\nDespués.'), [['', [
        'Antes.',
        { image: 'field', caption: 'Un sendero al amanecer' },
        { image: 'forest-2', caption: '' },
        'Después.'
    ]]]);
    equal(blockText({ image: 'field', caption: 'Pie' }), 'Pie');
    equal(blockText({ image: 'field', caption: '' }), '');
    // Solo nombres de imagen: nada de rutas, direcciones ni comillas; eso queda como texto normal.
    for (const line of ['[imagen: ../secreto]', '[imagen: https://malo.example/x]', '[imagen: a"b]', '[imagen: ]', 'Mira [imagen: field] aquí']) {
        deepEqual(parseBody(line), [['', [line]]], line);
    }
});

test('parseSources: una fuente por línea y solo las direcciones http o https como enlaces', () => {
    const text = 'Autora (2020). Guía. https://ejemplo.org/a?b=1&c=2.\r\n\r\n- Libro sin enlace\n2) (ver http://ejemplo.org/x)\n1998. Informe anual';
    deepEqual(parseSources(text), [
        ['Autora (2020). Guía. ', { url: 'https://ejemplo.org/a?b=1&c=2' }, '.'],
        ['Libro sin enlace'],
        ['(ver ', { url: 'http://ejemplo.org/x' }, ')'],
        ['1998. Informe anual']
    ]);
    // El paréntesis que la dirección abre es suyo; dos direcciones en una línea son dos enlaces.
    deepEqual(parseSources('https://ejemplo.org/Tangara_(ave), HTTPS://ejemplo.org/b'), [[{ url: 'https://ejemplo.org/Tangara_(ave)' }, ', ', { url: 'HTTPS://ejemplo.org/b' }]]);
    // Nada más se vuelve enlace, y las etiquetas siguen siendo texto (quien lo muestra las escapa).
    for (const line of ['javascript:alert(1)', 'ftp://ejemplo.org', 'www.ejemplo.org', 'https://', '<a href="x">y</a>']) deepEqual(parseSources(line), [[line]], line);
    deepEqual(parseSources('https://ejemplo.org/"onclick="x'), [[{ url: 'https://ejemplo.org/' }, '"onclick="x']]);
    for (const empty of ['', ' \n ', null, undefined]) deepEqual(parseSources(empty), []);
});

test('artículos de ejemplo: completos en los dos idiomas, con fecha, índice, listas y consejo', () => {
    ok(staticPosts.length >= 6);
    const ids = new Set();
    let previous = '9999';
    for (const post of staticPosts) {
        ok(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(post.id), post.id);
        ok(!ids.has(post.id), `repetido: ${post.id}`);
        ids.add(post.id);
        ok(topics[post.topic], post.id);
        ok(/^\d{4}-\d{2}-\d{2}$/.test(post.date) && post.date < previous, `${post.id}: fechas del más reciente al más antiguo`);
        previous = post.date;
        const [es, en] = [parseBody(post.es[2]), parseBody(post.en[2])];
        // Misma estructura en español e inglés: subtítulos y tipos de bloque.
        deepEqual(en.map(([, blocks]) => blocks.map((block) => typeof block === 'string' ? 'p' : block.list ?? 'note')),
            es.map(([, blocks]) => blocks.map((block) => typeof block === 'string' ? 'p' : block.list ?? 'note')), post.id);
        ok(es.filter(([heading]) => heading).length >= 4, `${post.id}: al menos 4 subtítulos`);
        ok(es.some(([, blocks]) => blocks.some((block) => block.list)), `${post.id}: tiene una lista`);
        ok(es.some(([, blocks]) => blocks.some((block) => block.note)), `${post.id}: tiene un consejo`);
        for (const [title, excerpt, body] of [post.es, post.en]) {
            ok(title.length <= 160 && excerpt.length <= 400 && body.length <= 20000, post.id);
            ok(body.split(/\s+/).length >= 350, `${post.id}: artículo completo`);
            ok(!/[<>]/.test(body.replace(/^> /gm, '')), `${post.id}: sin HTML`);
        }
    }
});
