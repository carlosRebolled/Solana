// Genera server/seed.sql con el catálogo actual de site/js/data.js (escuelas, cursos, clases, rutas, artículos de
// ejemplo y ajustes) y, si se pide, lo carga en la base de datos.
//   node server/scripts/seed.mjs                 → solo escribe server/seed.sql
//   node server/scripts/seed.mjs --local         → lo carga en la base local de wrangler dev
//   node server/scripts/seed.mjs --remote        → lo carga en la base de producción
//   --demo   agrega los cupones de demostración (BIENVENIDA10 y CAMPO5)
//   --reset  reemplaza lo que ya exista con el mismo identificador (sin --reset no pisa cambios del panel). De cada
//            clase conserva el video, la duración y el orden, y no repite avisos del campus. Con --remote pide confirmar.
// Volver a sembrar crea otra vez lo de ejemplo que se haya borrado en el panel (por ejemplo, un artículo del blog).
import { writeFileSync, existsSync, readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { runWrangler } from './wrangler.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const data = await import(pathToFileURL(join(root, 'site', 'js', 'data.js')).href);
const blog = await import(pathToFileURL(join(root, 'site', 'js', 'posts.js')).href);

// Duración en segundos de un MP4 (caja «mvhd»), para no tener que abrir el video en el navegador.
function mp4Duration(file) {
    const bytes = readFileSync(file);
    const at = bytes.indexOf('mvhd');
    if (at < 0) return null;
    const version = bytes[at + 4];
    const scale = version === 1 ? bytes.readUInt32BE(at + 24) : bytes.readUInt32BE(at + 16);
    const length = version === 1 ? Number(bytes.readBigUInt64BE(at + 28)) : bytes.readUInt32BE(at + 20);
    return scale ? Math.round(length / scale) : null;
}

const q = (value) => (value === null || value === undefined ? 'NULL' : typeof value === 'number' ? String(value) : `'${String(value).replace(/'/g, "''")}'`);
const KEYS = { schools: 'id', courses: 'id', lessons: 'id', paths: 'id', settings: 'key', coupons: 'code', posts: 'id' };
// Lo que cambia en el panel al subir un video o mover una clase, y cuándo se avisó cada cosa en el campus: --reset no lo
// toca, para no desconectar videos ni repetir avisos.
const KEPT = { courses: ['open_notice_at'], lessons: ['position', 'video_key', 'duration_s', 'announced_at'] };

// SQL de una fila. Con `reset` primero actualiza la que ya exista y después agrega la que falte. No se usa REPLACE
// porque borraría la fila y, en cascada, las clases y matrículas que dependen de ella; ni un UPSERT, porque falla si
// en el panel se cambió el orden de las clases.
function rowSql(table, row, reset) {
    const columns = Object.keys(row);
    const key = KEYS[table];
    const insert = `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${Object.values(row).map(q).join(', ')}) ON CONFLICT DO NOTHING;`;
    if (!reset) return insert;
    const replaced = columns.filter((column) => column !== key && !KEPT[table]?.includes(column));
    return `UPDATE ${table} SET ${replaced.map((column) => `${column} = ${q(row[column])}`).join(', ')} WHERE ${key} = ${q(row[key])};\n${insert}`;
}

// Devuelve el SQL de cada fila de la siembra.
export function seedRows({ demo = false, reset = false } = {}) {
    const rows = [];
    const now = new Date().toISOString();
    const insert = (table, row) => rows.push(rowSql(table, row, reset));

    data.schools.forEach((school, position) => insert('schools', {
        id: school.id, topic: school.topic, title_es: school.title[0], title_en: school.title[1],
        description_es: school.description[0], description_en: school.description[1],
        image: school.image, color: school.color, shape: school.shape, position
    }));

    const cents = (price) => (price === null || price === undefined ? null : Math.round(price * 100));
    data.courses.forEach((course, index) => {
        const english = data.englishCourses[course.id] ?? [course.title, course.description, course.lessons];
        // Los cursos de ejemplo traen su estado de venta en `sale` (el mismo de la demostración); se guarda tal
        // cual, sin calcularlo con la fecha de hoy.
        const sale = course.sale;
        const example = Boolean(sale);
        const status = sale?.status ?? (course.sample ? 'published' : 'coming_soon');
        insert('courses', {
            id: course.id, topic: course.topic,
            status,
            level: course.level ?? null,
            price_cents: cents(sale ? sale.price : course.price),
            early_price_cents: cents(sale?.early_price),
            launch_date: sale?.launch_date ?? null,
            image: course.image, title_es: course.title, title_en: english[0],
            description_es: course.description, description_en: english[1],
            audience_es: course.audience?.[0] ?? '', audience_en: course.audience?.[1] ?? '',
            wave: course.wave ?? null,
            position: example ? index : 100 + (course.number ?? index),
            // Ya nace abierto: sin esta fecha, la tarea diaria le avisaría «ya abrió» a quien lo compre el primer día.
            open_notice_at: status === 'published' ? now : null
        });
        course.lessons.forEach(([title, summary], lessonIndex) => {
            const file = `${course.id}-${lessonIndex + 1}.mp4`;
            const hasVideo = example && existsSync(join(root, 'site', 'media', file));
            insert('lessons', {
                id: `${course.id}-${lessonIndex + 1}`, course_id: course.id, position: lessonIndex + 1,
                title_es: title, title_en: english[2]?.[lessonIndex]?.[0] ?? title,
                summary_es: summary, summary_en: english[2]?.[lessonIndex]?.[1] ?? summary,
                video_key: hasVideo ? `static:${file}` : null, is_preview: 0,
                duration_s: hasVideo ? mp4Duration(join(root, 'site', 'media', file)) : null,
                announced_at: hasVideo && status === 'published' ? now : null
            });
        });
    });

    data.paths.forEach((path, position) => insert('paths', {
        id: path.id, school_id: path.school ?? null, title_es: path.title[0], title_en: path.title[1],
        description_es: path.description[0], description_en: path.description[1],
        requires: JSON.stringify(path.requires ?? []), course_ids: JSON.stringify(path.courses), position
    }));

    // Artículos de ejemplo del blog, publicados (se pueden editar o borrar desde el panel → Blog).
    blog.staticPosts.forEach((post) => insert('posts', {
        ...(post.alt && { image_alt_es: post.alt[0], image_alt_en: post.alt[1] }),
        id: post.id, status: 'published', topic: post.topic, image: post.image, course_id: post.course ?? null,
        title_es: post.es[0], title_en: post.en[0], excerpt_es: post.es[1], excerpt_en: post.en[1],
        body_es: post.es[2], body_en: post.en[2],
        published_at: `${post.date}T14:00:00.000Z`
    }));

    const settings = {
        // Las cifras de ejemplo (alumnos y calificación) no se copian: en producción empiezan en cero y
        // se ponen las reales desde el panel → Ajustes.
        salesPage: {
            ...data.salesPage,
            students: data.salesPage.students.demo ? { value: 0, demo: false } : data.salesPage.students,
            rating: data.salesPage.rating.demo ? { value: 0, reviews: 0, demo: false } : data.salesPage.rating,
            guarantee: { ...data.salesPage.guarantee, demo: false }
        },
        contactInfo: data.contactInfo,
        access: data.access,
        // El correo de prueba de data.js no se copia: se configura el real desde el panel.
        discountContactEmail: /prueba|example/.test(data.discountContactEmail) ? '' : data.discountContactEmail
    };
    for (const [key, value] of Object.entries(settings)) insert('settings', { key, value: JSON.stringify(value) });

    if (demo) {
        for (const coupon of data.discountCodes) {
            insert('coupons', {
                code: coupon.code, kind: coupon.percent ? 'percent' : 'amount', value: coupon.percent ?? Math.round(coupon.amount * 100),
                label_es: coupon.label[0], label_en: coupon.label[1], active: 1
            });
        }
    }
    return rows;
}

// Pregunta en la terminal. Si no hay quién responda (la entrada está cerrada), la respuesta es vacía.
const askInTerminal = (question) => new Promise((done) => {
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    prompt.on('close', () => done(''));
    prompt.question(question, (answer) => { done(answer); prompt.close(); });
});

// En producción, --reset borra lo que se haya cambiado en el panel, así que hay que escribir una palabra.
export async function confirmRemoteReset(ask = askInTerminal) {
    console.log('Vas a reemplazar en PRODUCCIÓN los textos, precios y estados de venta de los cursos de ejemplo, sus clases, las escuelas, las rutas, los artículos de ejemplo y los ajustes del sitio (contacto, portada y vista previa).');
    console.log('Se pierde lo que se haya cambiado de eso en el panel. Haz antes un respaldo (server/README.md → «Respaldo y reversión»).');
    return (await ask('Escribe «reemplazar» para continuar: ')).trim().toLowerCase() === 'reemplazar';
}

async function main() {
    const args = new Set(process.argv.slice(2));
    if (args.has('--reset') && args.has('--remote') && !(await confirmRemoteReset())) {
        console.error('No se cambió nada.');
        process.exit(1);
    }
    const rows = seedRows({ demo: args.has('--demo'), reset: args.has('--reset') });
    const file = join(root, 'server', 'seed.sql');
    writeFileSync(file, `-- Generado por server/scripts/seed.mjs a partir de site/js/data.js. No editar a mano.\n${rows.join('\n')}\n`);
    console.log(`Escrito ${file} (${rows.length} filas).`);
    if (args.has('--local') || args.has('--remote')) {
        runWrangler(['d1', 'execute', 'solara', args.has('--remote') ? '--remote' : '--local', '--file', file]);
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) await main();
