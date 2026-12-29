// Direcciones en inglés: los enlaces de antes llevan a la de ahora, y el código lee las dos igual (site/js/addresses.js).
import './es.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PAGES, adminAddress, adminRead, campusAddress, campusRead, linkAddress, movedPage, searchAddress } from '../../site/js/addresses.js';

test('campus: la dirección sale en inglés y se lee con el nombre de la sección', () => {
    const cases = { '#cursos': '#courses', '#curso/campo/2': '#course/campo/2', '#chat/curso/campo': '#chat/course/campo', '#salidas/nueva': '#outings/new', '#organizacion/abc': '#organization/abc', '#tareas/todos/quiz': '#assignments/all/quiz', '#': '#', '': '', '#chat': '#chat' };
    for (const [old, now] of Object.entries(cases)) {
        assert.equal(campusAddress(old), now);
        assert.equal(campusAddress(now), now, 'la nueva no cambia');
        assert.equal(campusRead(now), old);
    }
});

test('panel: secciones, partes, filtros y sus valores; lo que viene de los datos no se traduce', () => {
    const cases = {
        '#/organizaciones': '#/organizations', '#/cursos/campo/tareas/nueva?tipo=quiz': '#/courses/campo/assignments/new?type=quiz', '#/cursos/campo/estudiantes?avance=avanzando': '#/courses/campo/students?progress=in-progress',
        '#/chat/c1?estado=sin-responder': '#/chat/c1?status=unanswered', '#/textos?pagina=organizaciones': '#/texts?on-page=organizations', '#/archivos?tipo=logos&carpeta=portada': '#/media?type=logos&folder=portada',
        '#/personas?q=todas&curso=campo&page=2': '#/people?q=todas&course=campo&page=2', '#/llamadas?ver=horario': '#/calls?view=hours', '#/ajustes?seccion=pagos': '#/settings?section=payments', '#/mensajes?estado=organizaciones': '#/messages?status=organizations'
    };
    for (const [old, now] of Object.entries(cases)) {
        assert.equal(adminAddress(old), now);
        assert.equal(adminAddress(now), now, 'la nueva no cambia');
        assert.equal(adminRead(now), old);
        assert.equal(adminRead(old), old, 'un enlace de antes se lee igual');
    }
});

// Un valor en inglés que ya usaba el código no puede confundirse con la traducción de otro del mismo filtro.
test('panel: los valores que ya eran en inglés se leen como se escribieron', () => {
    const own = {
        orden: ['oldest', 'total', 'name', 'progress', 'seen', 'spent', 'courses'], parte: ['not_started', 'active', 'stalled', 'finished'], tipo: ['quiz', 'questionnaire', 'written', 'field', 'videos', 'logos'],
        estado: ['paid', 'unfinished', 'review', 'partial', 'refunded', 'failed', 'cancelled', 'new', 'read', 'resolved', 'published', 'scheduled', 'draft', 'coming_soon', 'presale', 'archived', 'active', 'disabled', 'paused', 'pilot', 'ended'],
        curso: ['none', 'campo'], acceso: ['never', '30'], rol: ['student', 'team', 'editor', 'admin'], falta: ['video']
    };
    for (const [name, values] of Object.entries(own)) for (const value of values) assert.equal(adminRead(adminAddress(`#/x?${name}=${value}`)), `#/x?${name}=${value}`);
});

test('páginas, parámetros y enlaces guardados: cambian los del sitio y nada más', () => {
    assert.equal(movedPage('/organizaciones'), '/organizations');
    assert.equal(movedPage('/Solana/catalogo.html'), '/Solana/catalog.html');
    assert.equal(movedPage('/blog'), null);
    assert.equal(searchAddress('?curso=campo&utm_source=correo&ruta=b'), '?course=campo&utm_source=correo&path=b');
    assert.equal(searchAddress(`?volver=${encodeURIComponent('./curso.html?curso=campo')}`), `?next=${encodeURIComponent('./course.html?course=campo')}`);
    assert.equal(searchAddress('?aviso=clave'), '?notice=password');
    assert.equal(linkAddress('./campus.html#cursos'), './campus.html#courses');
    assert.equal(linkAddress('./campus.html#chat/clase/campo/2'), './campus.html#chat/lesson/campo/2');
    assert.equal(linkAddress('./login.html#crear'), './login.html#sign-up');
    assert.equal(linkAddress('./index.html#preguntas'), './index.html#questions');
    for (const same of ['https://otro.test/cursos?curso=1', './campus.html', './blog.html?post=aves', '#', null]) assert.equal(linkAddress(same), same);
});

test('cada página de antes existe y dice adónde ir', () => {
    for (const [old, now] of Object.entries(PAGES)) {
        const read = (name) => readFileSync(new URL(`../../site/${name}.html`, import.meta.url), 'utf8');
        assert.match(read(old), new RegExp(`data-moved="${now}\\.html"[^]*noindex`));
        assert.doesNotMatch(read(now), /data-moved/);
    }
});
