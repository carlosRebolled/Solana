// Entorno aislado para las pruebas unitarias: una base D1 en memoria (SQLite de Node con las mismas
// migraciones) y un bucket R2 mínimo. Nunca toca la base de `wrangler dev` ni la de producción.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const migrations = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'migrations');

// Imita la parte de la API de D1 que usa el servidor: prepare/bind/first/all/run y batch atómico.
export function createD1() {
    const sqlite = new DatabaseSync(':memory:');
    sqlite.exec('PRAGMA foreign_keys = ON');
    for (const file of readdirSync(migrations).filter((name) => name.endsWith('.sql')).sort()) sqlite.exec(readFileSync(join(migrations, file), 'utf8'));

    const plain = (row) => (row ? { ...row } : null);
    class Statement {
        constructor(sql, params = []) { this.sql = sql; this.params = params; }
        bind(...params) { return new Statement(this.sql, params); }
        async first() { return plain(sqlite.prepare(this.sql).get(...this.params)); }
        async all() { return { results: sqlite.prepare(this.sql).all(...this.params).map(plain), meta: {} }; }
        async run() { return this.execute(); }
        execute() {
            const statement = sqlite.prepare(this.sql);
            if (statement.columns().length) return { results: statement.all(...this.params).map(plain), meta: { changes: 0 } };
            const info = statement.run(...this.params);
            return { results: [], meta: { changes: Number(info.changes) } };
        }
    }
    return {
        sqlite,
        prepare: (sql) => new Statement(sql),
        async batch(statements) {
            sqlite.exec('BEGIN');
            try {
                const results = statements.map((statement) => statement.execute());
                sqlite.exec('COMMIT');
                return results;
            } catch (error) {
                sqlite.exec('ROLLBACK');
                throw error;
            }
        }
    };
}

export function createBucket() {
    const objects = new Map();
    // Lo que R2 trae con cada archivo (streaming.js lo copia a las cabeceras).
    const details = (value) => ({ size: value?.byteLength ?? value?.length ?? 0, httpEtag: '"prueba"', writeHttpMetadata() {} });
    return {
        objects,
        async put(key, value) { objects.set(key, value); },
        // Con `range` se lee solo esa parte, como en R2.
        async get(key, { range } = {}) {
            if (!objects.has(key)) return null;
            const value = objects.get(key);
            const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : new Uint8Array(value ?? 0);
            return { ...details(value), body: value, arrayBuffer: async () => (range ? bytes.slice(range.offset ?? 0, (range.offset ?? 0) + range.length) : bytes).buffer };
        },
        async head(key) { return objects.has(key) ? details(objects.get(key)) : null; },
        async delete(keys) { for (const key of [].concat(keys)) objects.delete(key); }
    };
}

// Por defecto, entorno de desarrollo (como .dev.vars). Las pruebas de producción pasan APP_ENV: 'production'.
export const createEnv = (vars = {}) => ({ DB: createD1(), FILES: createBucket(), APP_ENV: 'development', DEMO_PAYMENTS: 'false', ...vars });

// Petición mínima para los controladores y validadores que leen la URL o las cabeceras.
export const fakeRequest = (url = 'https://solara.test/', init = {}) => new Request(url, init);

// Datos de prueba directos en la base, sin pasar por la API.
export async function seed(env, { users = [], schools = [], courses = [], lessons = [] } = {}) {
    const db = env.DB;
    for (const school of schools) {
        await db.prepare('INSERT INTO schools (id, topic, title_es, title_en) VALUES (?, ?, ?, ?)').bind(school.id, school.topic, school.title ?? school.id, school.title ?? school.id).run();
    }
    for (const course of courses) {
        await db.prepare('INSERT INTO courses (id, topic, status, price_cents, early_price_cents, launch_date, image, title_es, title_en, wave, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
            .bind(course.id, course.topic, course.status ?? 'published', course.price_cents === undefined ? 3900 : course.price_cents, course.early_price_cents ?? null, course.launch_date ?? null, course.image ?? 'forest', course.title ?? course.id, course.title ?? course.id, course.wave ?? null, course.position ?? 0).run();
    }
    for (const lesson of lessons) {
        await db.prepare('INSERT INTO lessons (id, course_id, position, title_es, title_en, video_key, is_preview) VALUES (?, ?, ?, ?, ?, ?, ?)')
            .bind(lesson.id, lesson.course, lesson.position, lesson.title ?? lesson.id, lesson.title ?? lesson.id, lesson.video_key ?? null, lesson.is_preview ?? 0).run();
    }
    for (const user of users) {
        await db.prepare('INSERT INTO users (id, email, password_hash, full_name, role, status) VALUES (?, ?, ?, ?, ?, ?)')
            .bind(user.id, user.email ?? `${user.id}@example.test`, user.password_hash ?? 'disabled$x', user.name ?? user.id, user.role ?? 'student', user.status ?? 'active').run();
    }
}
