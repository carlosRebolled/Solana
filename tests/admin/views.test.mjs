// Vistas del panel (site/admin/views/): reciben datos y devuelven HTML, así que se prueban sin navegador.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coursesPage, coursePage, newCourseForm } from '../../site/admin/views/courses.js';
import { usersPage, userPage } from '../../site/admin/views/users.js';
import { ordersPage, refundForm, couponsPage } from '../../site/admin/views/sales.js';
import { dashboardPage, warnings, mailStat } from '../../site/admin/views/dashboard.js';
import { feedbackPage, auditPage, settingsPage } from '../../site/admin/views/site.js';
import { blogPage, postForm, imageLine, insertParagraph } from '../../site/admin/views/blog.js';
import { courseFields, lessonForm, lessonFiles, MAX_LESSON_FILES } from '../../site/admin/views/courses.js';
import { navigation, loginForm } from '../../site/admin/views/layout.js';
import { money, esc } from '../../site/admin/core/format.js';
import { pager } from '../../site/admin/core/html.js';

const evil = '<img src=x onerror=alert(1)>';
const course = (extra = {}) => ({ id: 'campo', title_es: 'Campo', status: 'published', price: 39, image: 'field', lesson_count: 2, video_count: 1, enrollment_count: 3, wave: null, ...extra });

test('todo texto que viene de la base se escapa (no se puede inyectar HTML)', () => {
    assert.equal(esc(evil), '&lt;img src=x onerror=alert(1)&gt;');
    const pages = [
        coursesPage({ courses: [course({ title_es: evil })], filter: '' }),
        usersPage({ data: { users: [{ id: 'u', name: evil, email: 'a@b.c', role: 'student', status: 'active', courses: 0, spent: 0 }], total: 1, page: 1, pageSize: 50 }, q: evil, role: '', exportUrl: '/x' }),
        feedbackPage({ data: { feedback: [{ id: 'f', kind: 'queja', message: evil, name: evil, status: 'new', created_at: '2026-01-01' }], total: 1, page: 1, pageSize: 50 }, status: 'new', exportUrl: '/x' }),
        auditPage({ data: { entries: [{ at: '2026-01-01', full_name: evil, action: 'course.update', target: evil, detail: evil }], pageSize: 50 }, page: 1 }),
        blogPage({ posts: [{ id: 'p', title_es: evil, author_name: evil, topic: 'campo', status: 'draft' }], me: { id: 'x', role: 'admin' } }),
        postForm({ id: 'p', title_es: evil, excerpt_es: evil, body_es: evil, status: 'draft' }, { images: ['field'], courses: [{ id: 'c', title_es: evil }] })
    ];
    for (const html of pages) assert.equal(html.includes('<img src=x'), false);
});

test('cursos: filtro por estado y contadores', () => {
    const html = coursesPage({ courses: [course(), course({ id: 'b', status: 'draft' })], filter: 'draft' });
    assert.match(html, /Todos \(2\)/);
    assert.match(html, /Borrador \(1\)/);
    assert.equal(html.includes('href="#/cursos/campo"'), false, 'el publicado queda fuera del filtro');
});

test('ficha del curso: botones de orden en los extremos desactivados y enlace al video', () => {
    const lessons = [
        { id: 'l1', position: 1, title_es: 'Uno', video_key: 'static:campo-1.mp4', duration_s: 75 },
        { id: 'l2', position: 2, title_es: 'Dos', video_key: null }
    ];
    const html = coursePage({ course: course(), lessons, enrollments: 3, completions: [{ position: 1, total: 4 }] }, { schools: [{ topic: 'campo', title_es: 'Campo' }], images: ['field'] });
    assert.match(html, /data-move="-1" disabled/);
    assert.match(html, /1:15/);
    assert.match(html, /4 la completaron/);
    assert.match(html, /\.\/media\/campo-1\.mp4/);
    assert.match(html, /Ver en el sitio/);
    assert.match(newCourseForm({ schools: [], images: [] }), /name="id"/);
});

test('la propia cuenta no puede cambiar su rol ni desactivarse ni borrarse', () => {
    const data = { user: { id: 'yo', name: 'Admin', email: 'a@b.c', role: 'admin', status: 'active' }, enrollments: [], orders: [], sessions: [], progress: [], feedback: [] };
    const mine = userPage({ data, courses: [], self: true });
    assert.match(mine, /name="role" disabled/);
    assert.equal(mine.includes('delete-user'), false);
    assert.equal(userPage({ data, courses: [], self: false }).includes('delete-user'), true);
});

test('pedidos: solo los pagados se pueden reembolsar; «Solo registrar» solo con PayPal', () => {
    const order = { id: 'SOL-1', user_id: 'u', full_name: 'Ana', email: 'a@b.c', items: 'Campo', status: 'paid', provider: 'demo', total: 39, currency: 'USD', created_at: '2026-01-01' };
    const html = ordersPage({ data: { orders: [order, { ...order, id: 'SOL-2', status: 'refunded' }], total: 2, page: 1, pageSize: 50 }, q: '', status: '', exportUrl: '/x' });
    assert.equal(html.match(/data-refund/g).length, 1);
    assert.equal(refundForm(order).includes('recordOnly'), false);
    assert.equal(refundForm({ ...order, provider: 'paypal' }).includes('recordOnly'), true);
});

test('cupones: porcentaje o monto, usos y vencimiento', () => {
    const html = couponsPage({ coupons: [{ code: 'DIEZ', kind: 'percent', value: 10, active: 1, used: 2, max_uses: 5, label_es: '' }, { code: 'CINCO', kind: 'amount', value: 5, active: 0, used: 0, label_es: '' }] });
    assert.match(html, /10 %/);
    assert.match(html, /USD 5/);
    assert.match(html, /2 \/ 5/);
    assert.match(html, /Inactivo/);
    assert.match(html, /Nunca/);
});

test('inicio: avisa de PayPal, pagos de demostración y clases sin video; ventas solo para quien puede verlas', () => {
    const stats = { courses: { published: 2 }, lessons: { total: 10, withVideo: 7 }, newFeedback: 1, completedLessons: 0 };
    const settings = { paypal: { enabled: false }, demoPayments: true, settings: { contactInfo: {} } };
    const pending = warnings(stats, settings);
    assert.equal(pending.length, 4);
    assert.match(pending.join(' '), /3 clases todavía no tienen video/);
    const editorView = dashboardPage({ name: 'Eva Editora', stats, pending: [] });
    assert.match(editorView, /Hola, Eva/);
    assert.equal(editorView.includes('Ingresos'), false);
});

test('menú, acceso, dinero y paginación', () => {
    const nav = navigation([{ id: 'panel', label: 'Resumen' }, { id: 'mensajes', label: 'Mensajes' }], 'mensajes', { mensajes: 3 });
    assert.match(nav, /href="#\/mensajes" aria-current="page"/);
    assert.match(nav, /3 nuevos/);
    assert.match(loginForm(evil), /&lt;img/);
    assert.equal(money(39), 'USD 39');
    assert.equal(money(70.2), 'USD 70,20');
    assert.equal(money(null), '—');
    assert.equal(pager({ total: 10, pageSize: 50, page: 1 }, '#/x'), '');
    assert.match(pager({ total: 120, pageSize: 50, page: 2 }, '#/x?q=a'), /#\/x\?q=a&page=3/);
});

test('el panel muestra el aviso del entorno y, sin servidor, ofrece las cuentas de demostración', async () => {
    const { environmentBanner, demoLogin } = await import('../../site/admin/views/layout.js');
    assert.equal(environmentBanner(null), '', 'en producción no hay aviso');
    assert.match(environmentBanner({ tone: 'dev', title: ['Entorno local', 'Local'], text: ['Base local', 'Local db'] }), /env-banner is-dev.*Entorno local/);
    assert.match(demoLogin(), /data-demo-role="admin"[\s\S]*admin@demo\.solara/);
    assert.match(demoLogin(), /data-demo-role="editor"[\s\S]*colaborador@demo\.solara/);
    assert.equal(demoLogin().includes('type="password"'), false, 'la demostración no pide contraseña');
    assert.match(demoLogin(evil), /&lt;img/);
});

test('inicio: correos enviados en 24 horas frente al límite diario', () => {
    const mail = { configured: true, provider: 'google', from: 'info@solarafieldschool.com', sent: 12, failed: 1, limit: 2000, remaining: 1988 };
    assert.match(mailStat(mail), /12 de 2\.000/);
    assert.match(mailStat(mail), /Quedan 1\.988/);
    assert.match(mailStat(mail), /1 no se pudieron enviar/);
    assert.equal(mailStat(mail).includes('is-warn'), false);
    assert.match(mailStat({ ...mail, sent: 1900, remaining: 100 }), /is-warn/, 'avisa cuando quedan menos del 10 %');
    assert.match(mailStat({ ...mail, configured: false }), /no está configurado/);
    assert.match(mailStat({ ...mail, limit: null, remaining: null }), /<strong>12<\/strong>/);
    assert.match(mailStat({ ...mail, from: evil }), /&lt;img/);
    assert.equal(mailStat(undefined), '', 'el colaborador no lo ve');
});

test('blog: el colaborador solo ve «Borrar» en sus artículos; los publicados tienen enlace al sitio', () => {
    const posts = [
        { id: 'mio', title_es: 'Mío', topic: 'campo', status: 'published', author_id: 'ed', published_at: '2026-12-01T00:00:00Z' },
        { id: 'ajeno', title_es: 'Ajeno', topic: 'educacion', status: 'draft', author_id: 'adm' }
    ];
    const html = blogPage({ posts, me: { id: 'ed', role: 'editor' } });
    const row = (id) => html.split(`data-post="${id}"`)[1].split('</tr>')[0];
    assert.match(row('mio'), /data-delete/);
    assert.doesNotMatch(row('ajeno'), /data-delete/);
    assert.match(row('mio'), /articulo\.html\?post=mio/);
    assert.doesNotMatch(row('ajeno'), /articulo\.html/, 'un borrador no se ve en el sitio');
    assert.match(blogPage({ posts: [], me: { id: 'a', role: 'admin' } }), /Todavía no hay artículos/);
    assert.match(postForm(null, { images: ['field'], courses: [] }), /name="id"/, 'el identificador solo se pide al crear');
    assert.doesNotMatch(postForm(posts[0], { images: ['field'], courses: [] }), /name="id"/);
});

test('blog: «Insertar imagen» ofrece las imágenes y no se guarda como campo del artículo', () => {
    const html = postForm(null, { images: ['field', 'mi-foto'], courses: [] });
    assert.match(html, /data-insert-image/);
    assert.match(html, /<option value="mi-foto">mi-foto<\/option>/);
    const tool = html.split('adm-insert-image')[1].split('</small></div>')[0];
    assert.doesNotMatch(tool, /name=/, 'sus campos no se envían con el formulario');
    assert.equal(imageLine('field', '  Un pie\ncon salto  '), '[imagen: field | Un pie con salto]');
    assert.equal(imageLine('field'), '[imagen: field]');
    assert.deepEqual(insertParagraph('', 0, 'X'), { text: 'X\n', cursor: 1 });
    assert.deepEqual(insertParagraph('Uno\n\nDos', 3, 'X'), { text: 'Uno\n\nX\n\nDos', cursor: 6 });
    assert.equal(insertParagraph('Uno dos', 3, 'X').text, 'Uno\n\nX\n\ndos', 'parte el párrafo donde está el cursor');
});

test('cursos: el colaborador ve el precio y la vista previa, pero no los puede cambiar', () => {
    const options = { schools: [{ topic: 'campo', title_es: 'Campo' }], images: ['field'] };
    assert.match(courseFields({ price: 39 }, { ...options, canPrice: false }), /name="price"[^>]*disabled/);
    assert.doesNotMatch(courseFields({ price: 39 }, options), /name="price"[^>]*disabled/);
    assert.doesNotMatch(lessonForm({ title_es: 'Uno', is_preview: 0 }, { canPrice: false }), /name="is_preview"/);
    assert.match(lessonForm({ title_es: 'Uno', is_preview: 0 }), /name="is_preview"/);
});

test('clase: guía para practicar y archivos adjuntos en el diálogo de edición', () => {
    const lesson = { id: 'l1', title_es: 'Uno', guide_es: 'Paso uno\nPaso dos', guide_en: '', files: [{ id: 'f1', name: evil + '.pdf', size: 2048 }] };
    const html = lessonForm(lesson);
    assert.match(html, /name="guide_es"[^>]*>Paso uno\nPaso dos<\/textarea>/);
    assert.match(html, /name="guide_en"/);
    assert.match(html, /data-file="f1"/);
    assert.match(html, /2 KB/);
    assert.ok(!html.includes(evil), 'el nombre del archivo se escapa');
    const picker = html.split('data-file-upload')[0].split('<label').pop();
    assert.doesNotMatch(picker, /name=/, 'el archivo no se envía con el formulario');
    assert.match(lessonForm(null), /Guarda la clase primero/);
    assert.doesNotMatch(lessonForm(null), /data-file-upload/);
    assert.match(lessonFiles({ files: [] }), /todavía no tiene archivos/);
    const full = lessonFiles({ files: Array.from({ length: MAX_LESSON_FILES }, (_, index) => ({ id: `f${index}`, name: 'a.pdf', size: 10 })) });
    assert.doesNotMatch(full, /data-file-upload/);
    assert.match(full, /máximo/);
});

test('ajustes: contacto del pie con Instagram y Facebook (vacíos no se muestran en el sitio)', () => {
    const settings = { contactInfo: { location: ['Cartago', 'Cartago'], instagram: 'https://www.instagram.com/solara"><b>', facebook: null }, salesPage: {}, access: {}, discountContactEmail: '' };
    const html = settingsPage({ settings, paypal: { enabled: false }, demoPayments: false, paths: [] });
    assert.match(html, /<h2>Contacto \(pie de página\)<\/h2>/);
    assert.match(html, /name="instagram"[^>]*value="https:\/\/www\.instagram\.com\/solara&quot;&gt;&lt;b&gt;"/);
    assert.match(html, /name="facebook"[^>]*value=""/);
    assert.match(html, /Vacío: el pie no muestra el ícono/);
});
