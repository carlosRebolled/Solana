// Comandos de la terminal (server/scripts/): cómo se llama a wrangler y qué conserva volver a sembrar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createD1 } from '../support/fakes.mjs';
import { wranglerCommand } from '../../scripts/wrangler.mjs';
import { seedRows, confirmRemoteReset } from '../../scripts/seed.mjs';
import { buildSite } from '../../scripts/deploy.mjs';

test('wrangler: se usa el del proyecto, sin consola, y cada argumento va entero aunque la carpeta tenga espacios', () => {
    const file = 'C:\\Users\\Ana Mora\\Solana\\server\\seed.sql';
    const [program, args] = wranglerCommand(['d1', 'execute', 'solara', '--local', '--file', file]);
    assert.equal(program, process.execPath);
    assert.match(args[0], /node_modules[\\/]wrangler[\\/]bin[\\/]wrangler\.js$/);
    assert.deepEqual(args.slice(1, 7), ['d1', 'execute', 'solara', '--local', '--file', file]);
    assert.match(args[args.indexOf('--config') + 1], /server[\\/]wrangler\.jsonc$/, 'nunca la configuración de la página de mantenimiento');
});

test('publicar: en la copia, cada script y estilo propio lleva la versión y se puede guardar un año', () => {
    const target = join(mkdtempSync(join(tmpdir(), 'solara-')), 'site');
    try {
        buildSite(target, 'v1');
        const files = readdirSync(target, { recursive: true }).map(String);
        const own = { '.html': /\s(?:src|href)="(\.{1,2}\/[^"]+\.(?:js|css)(?:\?[^"]*)?)"/g, '.js': /(?:\bfrom\s*|\bimport\s*\(?\s*)'(\.{1,2}\/[^']+\.js(?:\?[^']*)?)'/g };
        let links = 0;
        for (const [ending, pattern] of Object.entries(own)) {
            for (const file of files.filter((name) => name.endsWith(ending))) {
                for (const [, link] of readFileSync(join(target, file), 'utf8').matchAll(pattern)) {
                    links += 1;
                    assert.ok(link.endsWith('?v=v1'), `${file}: ${link}`);
                }
            }
        }
        assert.ok(links > 200, String(links));
        const headers = readFileSync(join(target, '_headers'), 'utf8');
        for (const path of ['/css/*', '/js/*', '/admin/*.js']) assert.ok(headers.includes(`\n${path}\n  Cache-Control: public, max-age=31536000, immutable\n`), path);
        assert.ok(headers.includes('Strict-Transport-Security'), 'conserva las cabeceras del sitio');
        assert.doesNotMatch(readFileSync(new URL('../../../site/_headers', import.meta.url), 'utf8'), /\/js\/\*/, 'site/ no cambia');
    } finally { rmSync(join(target, '..'), { recursive: true, force: true }); }
});

test('sembrar otra vez: sin --reset no pisa nada; con --reset vuelve a los datos del proyecto y conserva el video, la duración y el orden de cada clase', () => {
    const { sqlite } = createD1();
    const load = (options) => sqlite.exec(seedRows(options).join('\n'));
    const read = (sql) => sqlite.prepare(sql).all().map((row) => Object.values(row));
    load();
    const posts = read('SELECT id FROM posts').length;
    // Cambios del panel: título y precio, un video subido, las clases en otro orden y un artículo borrado.
    sqlite.exec(`UPDATE courses SET price_cents = 9900 WHERE id = 'campo';
        UPDATE lessons SET position = 100, title_es = 'Otro título', video_key = 'videos/campo/subido.mp4', duration_s = 1234 WHERE id = 'campo-1';
        UPDATE lessons SET position = 1 WHERE id = 'campo-2';
        UPDATE lessons SET position = 2 WHERE id = 'campo-1';
        DELETE FROM posts WHERE id = (SELECT id FROM posts LIMIT 1);`);
    const price = () => read("SELECT price_cents FROM courses WHERE id = 'campo'")[0][0];
    const lessons = () => read("SELECT id, title_es, video_key, duration_s FROM lessons WHERE course_id = 'campo' ORDER BY position");
    const video = ['videos/campo/subido.mp4', 1234];
    const other = lessons()[0];

    load();
    assert.equal(price(), 9900);
    assert.deepEqual(lessons(), [other, ['campo-1', 'Otro título', ...video]]);
    assert.equal(read('SELECT id FROM posts').length, posts, 'lo de ejemplo que se borró vuelve a crearse');

    // Las fechas en que ya se avisó tampoco cambian: si no, el campus avisaría otra vez (o nunca).
    sqlite.exec("UPDATE courses SET open_notice_at = '2026-01-01' WHERE id = 'campo'; UPDATE lessons SET announced_at = '2026-01-02' WHERE id = 'campo-1'");
    load({ reset: true });
    assert.deepEqual(read("SELECT c.open_notice_at, l.announced_at FROM courses c JOIN lessons l ON l.course_id = c.id WHERE l.id = 'campo-1'"), [['2026-01-01', '2026-01-02']]);
    assert.equal(price(), 3900);
    assert.deepEqual(lessons(), [other, ['campo-1', 'Antes de salir', ...video]]);
});

test('--reset en producción pide escribir «reemplazar»; cualquier otra respuesta, o ninguna, lo detiene', async () => {
    const log = console.log;
    console.log = () => {};
    try {
        for (const [answer, accepted] of [['reemplazar', true], [' Reemplazar ', true], ['si', false], ['', false]]) {
            assert.equal(await confirmRemoteReset(async () => answer), accepted, `«${answer}»`);
        }
    } finally { console.log = log; }
});

// La guía (server/README.md → «Respaldo y reversión») se copia y se pega en una base real: se prueba tal como está escrita.
for (const [last, added, what] of [['0012_indexes_and_details.sql', 28, '17 columnas y 11 índices'], ['0014_notifications.sql', 27, '2 tablas (22 columnas), 3 índices y 2 columnas'], ['0015_chat.sql', 33, '4 tablas (29 columnas), 3 índices y 1 columna'],
    ['0016_lesson_practice.sql', 24, '2 tablas (22 columnas), 1 índice y 1 columna'], ['0017_team_desk.sql', 41, '3 tablas (31 columnas), 9 índices y 1 columna'], ['0018_scheduled_notices.sql', 27, '1 tabla (23 columnas), 2 índices y 2 columnas'], ['0019_reviews.sql', 16, '1 tabla (14 columnas) y 2 índices'], ['0020_course_work.sql', 63, '4 tablas (56 columnas), 6 índices y 1 disparador'], ['0021_calls.sql', 32, '2 tablas (29 columnas) y 3 índices']]) test(`revertir la migración ${last.slice(0, 4)}: los pasos de la guía dejan la base como antes y se puede volver a aplicar`, () => {
    const folder = new URL('../../migrations/', import.meta.url);
    const sqlite = new DatabaseSync(':memory:');
    const apply = (file) => sqlite.exec(readFileSync(new URL(file, folder), 'utf8'));
    const shape = () => sqlite.prepare("SELECT m.type, m.name, c.name AS field, c.type AS kind, c.dflt_value FROM sqlite_schema m LEFT JOIN pragma_table_info(m.name) c WHERE m.name NOT LIKE 'sqlite_%' ORDER BY 1, 2, 3").all().map((row) => Object.values(row).join(' '));

    sqlite.exec('CREATE TABLE d1_migrations (name TEXT)');
    readdirSync(folder).filter((file) => file.endsWith('.sql') && file < last).sort().forEach(apply);
    const before = shape();
    apply(last);
    sqlite.prepare('INSERT INTO d1_migrations VALUES (?)').run(last);
    const after = shape();
    assert.equal(after.length - before.length, added, what);

    sqlite.exec(readFileSync(new URL('../../README.md', import.meta.url), 'utf8').split(`**Migración ${last.slice(0, 4)}**`)[1].match(/```sql\r?\n([\s\S]*?)```/)[1]);
    assert.deepEqual(shape(), before);
    assert.equal(sqlite.prepare('SELECT count(*) AS total FROM d1_migrations').get().total, 0);
    apply(last);
    assert.deepEqual(shape(), after);
});

test('revertir las tareas y las llamadas se lleva sus avisos, que en el sitio anterior no abrirían nada, y deja los demás', () => {
    const sqlite = new DatabaseSync(':memory:');
    const folder = new URL('../../migrations/', import.meta.url);
    sqlite.exec('CREATE TABLE d1_migrations (name TEXT)');
    readdirSync(folder).filter((file) => file.endsWith('.sql')).sort().forEach((file) => sqlite.exec(readFileSync(new URL(file, folder), 'utf8')));
    const kinds = ['assignment', 'assignment_due', 'assignment_graded', 'assignment_returned', 'call_today', 'call_confirmed', 'chat', 'notice'];
    for (const kind of kinds) sqlite.prepare("INSERT INTO notifications (id, event_key, kind, audience, title_es, title_en, created_at) VALUES (?1, ?1, ?1, 'all', 'x', 'x', '2026-12-23')").run(kind);
    for (const number of ['0020', '0021']) sqlite.exec(readFileSync(new URL('../../README.md', import.meta.url), 'utf8').split(`**Migración ${number}**`)[1].match(/```sql\r?\n([\s\S]*?)```/)[1]);
    assert.deepEqual(sqlite.prepare('SELECT kind FROM notifications ORDER BY kind').all().map((row) => row.kind), ['chat', 'notice']);
});
