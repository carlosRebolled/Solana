// Organizaciones en el panel: vistas (con todo el texto escapado) y la demostración, con las mismas reglas que la API real.
import './es.mjs';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const memory = new Map();
globalThis.localStorage = { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)), removeItem: (key) => memory.delete(key) };
globalThis.location = { origin: 'https://demo.test', pathname: '/Solana/admin.html' };

const { organizationsPage, organizationForm, organizationDetail, inviteResult } = await import('../../site/admin/views/organizations.js');
const { demoRequest: call, startSession } = await import('../../site/admin/models/demo/server.js');
const store = await import('../../site/admin/models/demo/store.js');

const evil = '<img src=x onerror=alert(1)>';
const camp = (extra = {}) => ({ id: 'o1', name: `Roble ${evil}`, contact: evil, plan: 'pilot', seats: 15, used: 3, people: 4, directors: 1, active: true, ends_at: null, notes: evil, ...extra });
const COURSES = [{ id: 'campo', title_es: 'Campo', title_en: 'Field', status: 'published' }, { id: 'pronto', title_es: 'Pronto', title_en: 'Soon', status: 'coming_soon' }, { id: 'viejo', title_es: `Viejo ${evil}`, title_en: `Old ${evil}`, status: 'archived' }];
const PLAN = { name: 'Campamento Cedro', plan: 'essential', seats: 10 };

beforeEach(() => { store.reset(); store.endSession(); });

test('lista: plan, asientos, estado y aviso si falta quien dirija, sin HTML ajeno', () => {
    const html = organizationsPage({ organizations: [camp(), camp({ id: 'o2', used: 15, directors: 0 }), camp({ id: 'o3', active: false }), camp({ id: 'o4', ends_at: '2020-01-01T00:00:00Z' })] });
    assert.doesNotMatch(html, /<img/);
    for (const text of ['Piloto de 90 días', '3 / 15', 'Sin asientos', 'Inactivo', 'Vencido', 'Sin director']) assert.match(html, new RegExp(text));
    assert.match(organizationsPage({ organizations: [] }), /Todavía no hay organizaciones/);
    assert.equal((organizationsPage({ organizations: [camp(), camp({ id: 'o2', active: false })], state: 'inactive' }).match(/data-organization=/g)).length, 1);
});

test('formulario, equipo y enlace de invitación', () => {
    assert.match(organizationForm(), /name="director"/);
    const form = organizationForm(camp());
    assert.doesNotMatch(form, /<img|name="director"/);
    const detail = organizationDetail({ organization: camp(), members: [{ user_id: 'u1', full_name: evil, email: 'a@b.co', role: 'director', joined_at: '2026-12-19T10:00:00Z' }], invitations: [{ email: evil, role: 'staff', expires_at: '2026-12-29T10:00:00Z' }] });
    assert.doesNotMatch(detail, /<img/);
    assert.match(detail, /3 de 15 asientos en uso/);
    assert.match(inviteResult({ email: 'a@b.co', sent: false, link: 'https://x.test/#organizacion/1' }), /No salió ningún correo/);
    assert.match(inviteResult({ email: 'a@b.co', sent: true, link: 'x' }), /Se la enviamos/);
});

test('ruta: solo se ofrecen cursos abiertos, y los que ya tenía se conservan con su estado', () => {
    const boxes = (organization) => [...organizationForm(organization, COURSES).matchAll(/data-track-course value="([^"]+)" (checked)?/g)].map((match) => [match[1], Boolean(match[2])]);
    assert.deepEqual(boxes(), [['campo', false]]);
    assert.deepEqual(boxes(camp({ courses: ['viejo', 'borrado'] })), [['viejo', true], ['borrado', true], ['campo', false]]);
    assert.doesNotMatch(organizationForm(camp({ courses: ['viejo'] }), COURSES), /<img/);
    assert.match(organizationForm(camp({ courses: ['borrado'] }), COURSES), /Curso borrado/);
    const detail = organizationDetail({ organization: camp({ courses: ['campo', 'viejo'] }), members: [], invitations: [] }, COURSES);
    assert.match(detail, /Campo · Viejo/);
    assert.doesNotMatch(detail, /<img/);
    assert.match(organizationsPage({ organizations: [camp({ courses: [] })] }), /Sin ruta de cursos/);
    assert.doesNotMatch(organizationsPage({ organizations: [camp({ courses: ['campo'] })] }), /Sin ruta de cursos/);
});

test('demostración: la ruta solo acepta cursos abiertos y se conserva si no se manda', async () => {
    startSession('admin');
    const url = '/api/admin/organizations';
    const { courses } = await call('GET', '/api/admin/courses');
    const closed = courses.find((course) => course.status === 'coming_soon' && !course.launch_date) ?? courses.find((course) => course.status === 'draft');
    const { id } = await call('POST', url, { ...PLAN, courses: ['campo', 'campo'] });
    const track = async () => (await call('GET', `${url}/${id}`)).organization.courses;
    assert.deepEqual(await track(), ['campo']);
    await call('PUT', `${url}/${id}`, PLAN);
    assert.deepEqual(await track(), ['campo']);
    if (closed) await assert.rejects(call('PUT', `${url}/${id}`, { ...PLAN, courses: [closed.id] }), (error) => error.status === 409);
    await assert.rejects(call('PUT', `${url}/${id}`, { ...PLAN, courses: ['no-existe'] }), (error) => error.status === 404);
});

test('demostración: crear, validar, editar, invitar y borrar (o desactivar si ya tiene equipo)', async () => {
    startSession('admin');
    const url = '/api/admin/organizations';
    const fails = (status, ...request) => assert.rejects(call(...request), (error) => error.status === status);
    await fails(400, 'POST', url, { ...PLAN, seats: 0 });
    await fails(400, 'POST', url, { ...PLAN, plan: 'otro' });
    const { id } = await call('POST', url, PLAN);
    assert.match((await call('POST', `${url}/${id}/directors`, { email: 'dora@example.test' })).invited[0].link, /#organizacion\//);
    assert.equal((await call('GET', `${url}/${id}`)).invitations.length, 1);
    await call('PUT', `${url}/${id}`, { ...PLAN, seats: 20 });
    await fails(409, 'PUT', `${url}/demo-org1`, { ...PLAN, seats: 1 });
    const { organizations } = await call('GET', url);
    assert.deepEqual(organizations.map((row) => [row.id, row.seats, row.used, row.directors]), [[id, 20, 0, 0], ['demo-org1', 15, 2, 1]]);
    assert.deepEqual(await call('DELETE', `${url}/${id}`), { ok: true });
    assert.deepEqual(await call('DELETE', `${url}/demo-org1`), { ok: true, disabled: true });
    await fails(409, 'POST', `${url}/demo-org1/directors`, { email: 'dora@example.test' });
    startSession('editor');
    await fails(403, 'GET', url);
});

test('los enlaces salen en la lista y en el equipo, escapados y con botón de copiar', async () => {
    const list = organizationsPage({ organizations: [camp({ director_link: `https://x.test/${evil}`, join_link: 'https://x.test/equipo' })] });
    assert.doesNotMatch(list, /<img/);
    for (const text of ['Enlace para quien dirige', 'data-copy="https://x.test/equipo"']) assert.match(list, new RegExp(text));
    assert.doesNotMatch(organizationsPage({ organizations: [camp({ director_link: null, join_link: 'x' })] }), /Enlace para quien dirige/);
    const invitations = [{ email: 'a@b.co', role: 'director', expires_at: '2026-12-29T10:00:00Z', link: 'https://x.test/uno' }, { email: 'c@d.co', role: 'staff', expires_at: '2020-12-29T10:00:00Z', link: null }];
    const detail = organizationDetail({ organization: camp({ join_link: 'https://x.test/equipo' }), members: [], invitations });
    for (const text of ['data-copy="https://x.test/uno"', 'data-copy="https://x.test/equipo"', 'invita otra vez a ese correo']) assert.match(detail, new RegExp(text));
    startSession('admin');
    const { invited: [{ link }] } = await call('POST', '/api/admin/organizations/demo-org1/directors', { email: 'dora@example.test' });
    assert.equal((await call('GET', '/api/admin/organizations')).organizations[0].director_link, link);
});
