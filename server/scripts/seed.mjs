// Genera server/seed.sql con el catálogo actual de site/js/data.js (escuelas, cursos, clases, rutas y
// ajustes) y, si se pide, lo carga en la base de datos.
//   node server/scripts/seed.mjs                 → solo escribe server/seed.sql
//   node server/scripts/seed.mjs --local         → lo carga en la base local de wrangler dev
//   node server/scripts/seed.mjs --remote        → lo carga en la base de producción
//   --demo   agrega los cupones de demostración (BIENVENIDA10 y CAMPO5)
//   --reset  reemplaza lo que ya exista con el mismo identificador (sin --reset no pisa cambios del panel)
import { writeFileSync, existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { runWrangler } from './wrangler.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const args = new Set(process.argv.slice(2));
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
const lines = ['-- Generado por server/scripts/seed.mjs a partir de site/js/data.js. No editar a mano.'];
// Con --reset se actualizan las filas existentes (UPSERT). No se usa REPLACE porque borraría la fila
// y, en cascada, las clases y matrículas que dependen de ella.
const KEYS = { schools: 'id', courses: 'id', lessons: 'id', paths: 'id', settings: 'key', coupons: 'code', posts: 'id' };
function insert(table, row) {
    const columns = Object.keys(row);
    const values = `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${Object.values(row).map(q).join(', ')})`;
    const key = KEYS[table];
    lines.push(args.has('--reset')
        ? `${values} ON CONFLICT (${key}) DO UPDATE SET ${columns.filter((column) => column !== key).map((column) => `${column} = excluded.${column}`).join(', ')};`
        : `${values} ON CONFLICT DO NOTHING;`);
}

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
    insert('courses', {
        id: course.id, topic: course.topic,
        status: sale?.status ?? (course.sample ? 'published' : 'coming_soon'),
        level: course.level ?? null,
        price_cents: cents(sale ? sale.price : course.price),
        early_price_cents: cents(sale?.early_price),
        launch_date: sale?.launch_date ?? null,
        image: course.image, title_es: course.title, title_en: english[0],
        description_es: course.description, description_en: english[1],
        audience_es: course.audience?.[0] ?? '', audience_en: course.audience?.[1] ?? '',
        wave: course.wave ?? null,
        position: example ? index : 100 + (course.number ?? index)
    });
    course.lessons.forEach(([title, summary], lessonIndex) => {
        const file = `${course.id}-${lessonIndex + 1}.mp4`;
        const hasVideo = example && existsSync(join(root, 'site', 'media', file));
        insert('lessons', {
            id: `${course.id}-${lessonIndex + 1}`, course_id: course.id, position: lessonIndex + 1,
            title_es: title, title_en: english[2]?.[lessonIndex]?.[0] ?? title,
            summary_es: summary, summary_en: english[2]?.[lessonIndex]?.[1] ?? summary,
            video_key: hasVideo ? `static:${file}` : null, is_preview: 0,
            duration_s: hasVideo ? mp4Duration(join(root, 'site', 'media', file)) : null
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

if (args.has('--demo')) {
    for (const coupon of data.discountCodes) {
        insert('coupons', {
            code: coupon.code, kind: coupon.percent ? 'percent' : 'amount', value: coupon.percent ?? Math.round(coupon.amount * 100),
            label_es: coupon.label[0], label_en: coupon.label[1], active: 1
        });
    }
}

const file = join(root, 'server', 'seed.sql');
writeFileSync(file, `${lines.join('\n')}\n`);
console.log(`Escrito ${file} (${lines.length - 1} filas).`);

if (args.has('--local') || args.has('--remote')) {
    runWrangler(['d1', 'execute', 'solara', args.has('--remote') ? '--remote' : '--local', '--file', file]);
}
