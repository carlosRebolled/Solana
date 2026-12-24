// Reglas de la revisión del código que se comprueban leyendo los archivos: qué sale de un solo lugar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const JS = new URL('../../site/js/', import.meta.url);
const scripts = readdirSync(JS).filter((name) => name.endsWith('.js')).map((name) => [name, readFileSync(new URL(name, JS), 'utf8')]);
const having = (pattern) => scripts.filter(([, code]) => pattern.test(code)).map(([name]) => name);

// La hora de la escuela se calculaba en cinco archivos, cada uno con su resta de seis horas.
test('el día en Costa Rica se calcula en un solo lugar y es el mismo con texto, Date o milisegundos', async () => {
    const [time, calls, work, sale, server] = await Promise.all(['site/js/school-time.js', 'site/js/call-rules.js', 'site/js/coursework-rules.js', 'site/js/course-sale.js', 'server/src/lib/courseSale.js'].map((file) => import(`../../${file}`)));
    for (const own of [calls.schoolDay, work.schoolDay, sale.schoolToday, server.schoolToday]) assert.equal(own, time.schoolDay);
    assert.equal(work.addDays, calls.plusDays);
    for (const moment of ['2026-08-03T05:59:59.000Z', new Date('2026-08-03T05:59:59.000Z'), Date.parse('2026-08-03T05:59:59.000Z')]) assert.equal(time.schoolDay(moment), '2026-08-02');
    assert.equal(time.schoolDay('2026-08-03T06:00:00.000Z'), '2026-08-03');
    assert.equal(time.schoolTime('2026-08-03T15:30:00.000Z'), '09:30');
    assert.equal(time.schoolMoment('2026-08-03', '09:30'), '2026-08-03T15:30:00.000Z');
    assert.equal(time.plusDays('2026-12-31', 1), '2027-01-01');
});

test('si hay que quitar el movimiento lo dice solo motion.js, que mira el sistema y «Detener animaciones»', () => {
    assert.deepEqual(having(/prefers-reduced-motion/), ['motion.js']);
});

test('ningún desplazamiento suave se pide sin preguntarle antes a calm()', () => {
    const loose = scripts.flatMap(([name, code]) => code.split('\n').filter((line) => line.includes("behavior: 'smooth'")).map((line) => `${name}: ${line.trim()}`));
    assert.deepEqual(loose, []);
});
