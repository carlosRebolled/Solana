// Escuela de prueba para las tareas de los cursos: personas, un curso abierto y otros que no, y peticiones a la API de verdad.
import worker from '../../src/index.js';
import { createEnv, seed } from './fakes.mjs';
import { createSession } from '../../src/lib/auth.js';

export const one = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).first();
export const all = async (env, sql, ...binds) => (await env.DB.prepare(sql).bind(...binds).all()).results;
export const run = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).run();

export async function school() {
    const env = createEnv();
    await seed(env, {
        schools: [{ id: 'campo', topic: 'campo' }],
        courses: [{ id: 'campo', topic: 'campo', title: 'Diseño de campo' }, { id: 'otro', topic: 'campo', title: 'Otro' }, { id: 'pronto', topic: 'campo', status: 'coming_soon', launch_date: '2099-01-01', title: 'Pronto' }],
        lessons: [{ id: 'c1', course: 'campo', position: 1 }, { id: 'c2', course: 'campo', position: 2 }, { id: 'o1', course: 'otro', position: 1 }],
        users: [{ id: 'ana', name: 'Ana Mora' }, { id: 'beto', name: 'Beto Ruiz' }, { id: 'nadie', name: 'Sin Curso' }, { id: 'jefa', role: 'admin', name: 'Marta Jefa' }, { id: 'edi', role: 'editor', name: 'Edi Colabora' }]
    });
    for (const [user, course] of [['ana', 'campo'], ['beto', 'campo'], ['ana', 'pronto'], ['nadie', 'otro']]) await run(env, "INSERT INTO enrollments (user_id, course_id, source) VALUES (?, ?, 'purchase')", user, course);
    return env;
}

const cookies = new WeakMap();
export async function send(env, user, method, path, body, headers = {}) {
    if (!cookies.has(env)) cookies.set(env, {});
    const known = cookies.get(env);
    if (user) known[user] ??= (await createSession(env, new Request('http://localhost/'), user)).split(';')[0];
    const raw = body instanceof Uint8Array;
    return worker.fetch(new Request(`http://localhost${path}`, { method, headers: { Origin: 'http://localhost', 'X-Solara': '1', 'Content-Type': 'application/json', Cookie: user ? known[user] : '', ...(raw ? { 'Content-Length': String(body.length) } : {}), ...headers }, body: raw ? body : body && JSON.stringify(body) }), env, {});
}
export async function api(...args) {
    const response = await send(...args);
    const { error, ...body } = await response.json();
    return { ...body, ...(error ? { error: error.code, message: error.message, details: error.details } : {}), status: response.status };
}

const bytes = (...parts) => new Uint8Array(Buffer.concat(parts.map((part) => Buffer.from(part))));
export const PDF = bytes('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF');
export const PNG = bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 'resto');
// Un ZIP con el índice que tendría de verdad (sin comprimir y con archivos vacíos).
export function zip(...names) {
    const [locals, index] = [[], []];
    let at = 0;
    for (const name of names) {
        const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(name.length, 26);
        const entry = Buffer.alloc(46); entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(name.length, 28); entry.writeUInt32LE(at, 42);
        locals.push(local, Buffer.from(name)); index.push(entry, Buffer.from(name)); at += 30 + name.length;
    }
    const size = index.reduce((total, part) => total + part.length, 0);
    const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(names.length, 8); end.writeUInt16LE(names.length, 10); end.writeUInt32LE(size, 12); end.writeUInt32LE(at, 16);
    return bytes(...locals, ...index, end);
}

export const QUIZ = {
    kind: 'quiz', status: 'published', title_es: 'Quiz del cuaderno', title_en: 'Notebook quiz', questions: [
        { id: 'a', type: 'single', text_es: '¿Qué va primero?', text_en: 'What goes first?', points: 1, options: [{ id: 'x', text_es: 'El contexto', text_en: 'The context', correct: true }, { id: 'y', text_es: 'Lo demás', text_en: 'The rest' }], explain_es: 'PISTA-EXPLICACIÓN', explain_en: 'EXPLAIN-CLUE' },
        { id: 'b', type: 'short', text_es: '¿Con qué escribes?', text_en: 'What do you write with?', points: 1, accepted: ['RESPUESTA-SECRETA'] }
    ]
};
export const OPEN = { id: 'o', type: 'open', text_es: 'Explica', text_en: 'Explain', points: 2 };
export const WORK = { kind: 'written', status: 'published', title_es: 'Tu primera página', title_en: 'Your first page', lesson_id: 'c2' };
let turn = 0;
export const key = () => `prueba-${(turn += 1).toString().padStart(6, '0')}`;
export const create = async (env, data, course = 'campo') => (await api(env, 'jefa', 'POST', `/api/admin/courses/${course}/assignments`, data)).id;
export const submit = (env, user, id, data = {}) => api(env, user, 'POST', `/api/me/assignments/${id}/submit`, { client_id: key(), ...data });
export const upload = (env, user, id, name, body = PDF, headers) => api(env, user, 'POST', `/api/me/assignments/${id}/files?filename=${encodeURIComponent(name)}`, body, headers);
export const detail = (env, user, id) => api(env, user, 'GET', `/api/me/assignments/${id}`);
export const list = (env, user) => api(env, user, 'GET', '/api/me/assignments');
export const grade = (env, staff, id, data) => api(env, staff, 'PUT', `/api/admin/submissions/${id}/grade`, data);
export const inbox = (env, user) => all(env, 'SELECT n.kind, n.title_es, n.title_en, n.body_es, n.link FROM notifications n JOIN notification_recipients r ON r.notification_id = n.id WHERE r.user_id = ? ORDER BY n.id', user);
