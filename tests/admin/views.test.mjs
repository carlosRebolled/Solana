// Vistas del panel (site/admin/views/): reciben datos y devuelven HTML, así que se prueban sin navegador.
import './es.mjs';
import { test } from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { coursesPage, coursePage, newCourseForm } from '../../site/admin/views/courses.js';
import { usersPage, userPage } from '../../site/admin/views/users.js';
import { ordersPage, orderDetail, removeAccessForm, removeAccessQuestion, refundForm, refundGuide, couponsPage, couponForm } from '../../site/admin/views/sales.js';
import { dashboardPage, warnings, mailStat, lastDays, salesChart, compared, todayLine } from '../../site/admin/views/dashboard.js';
import { auditPage, settingsPage, ACTIONS } from '../../site/admin/views/site.js';
import { messagesPage } from '../../site/admin/views/messages.js';
import { blogPage, postForm, imageLine, insertParagraph } from '../../site/admin/views/blog.js';
import { courseFields, lessonForm, lessonFiles, MAX_LESSON_FILES } from '../../site/admin/views/courses.js';
import { navigation, loginForm } from '../../site/admin/views/layout.js';
import { money, esc, businessDaysAfter } from '../../site/admin/core/format.js';
import { pager } from '../../site/admin/core/html.js';

const evil = '<img src=x onerror=alert(1)>';
const course = (extra = {}) => ({ id: 'campo', title_es: 'Campo', status: 'published', price: 39, image: 'field', lesson_count: 2, video_count: 1, enrollment_count: 3, wave: null, ...extra });

test('todo texto que viene de la base se escapa (no se puede inyectar HTML)', () => {
    assert.equal(esc(evil), '&lt;img src=x onerror=alert(1)&gt;');
    const pages = [
        coursesPage({ courses: [course({ title_es: evil })], filters: {} }),
        usersPage({ data: { users: [{ id: 'u', name: evil, email: 'a@b.c', role: 'student', status: 'active', courses: 0, spent: 0 }], total: 1, page: 1, pageSize: 50 }, q: evil, role: '', exportUrl: '/x' }),
        messagesPage({ data: { feedback: [{ id: 'f', kind: 'queja', message: evil, name: evil, status: 'new', created_at: '2026-01-01' }], total: 1, page: 1, pageSize: 50 }, filters: { estado: 'new' }, exportUrl: '/x' }),
        auditPage({ data: { entries: [{ at: '2026-01-01', full_name: evil, action: 'course.update', target: evil, detail: evil }], pageSize: 50 }, page: 1 }),
        blogPage({ posts: [{ id: 'p', title_es: evil, author_name: evil, topic: 'campo', status: 'draft' }], me: { id: 'x', role: 'admin' } }),
        postForm({ id: 'p', title_es: evil, excerpt_es: evil, body_es: evil, status: 'draft' }, { images: ['field'], courses: [{ id: 'c', title_es: evil }] })
    ];
    for (const html of pages) assert.equal(html.includes('<img src=x'), false);
});

test('cursos: filtro por estado y contadores', () => {
    const html = coursesPage({ courses: [course(), course({ id: 'b', status: 'draft' })], filters: { estado: 'draft' } });
    assert.match(html, /Todos \(2\)/);
    assert.match(html, /Borrador \(1\)/);
    assert.equal(html.includes('href="#/courses/campo"'), false, 'el publicado queda fuera del filtro');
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
    assert.match(coursePage({ course: course(), lessons, enrollments: 1, completions: [{ position: 1, total: 1 }] }, { schools: [], images: [] }), />1 persona la completó, de 1</);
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

test('mensajes: una solicitud sobre datos personales dice hasta cuándo se responde', () => {
    // Jueves por la noche en Costa Rica (ya viernes en UTC): cinco días hábiles llegan al jueves siguiente.
    assert.equal(businessDaysAfter('2026-12-11T04:30:00.000Z', 5), '2026-12-17');
    assert.equal(businessDaysAfter('2026-12-12T18:00:00.000Z', 5), '2026-12-18', 'un sábado empieza a contar el lunes');
    const card = (extra) => messagesPage({ data: { feedback: [{ id: 'f', kind: 'ayuda', topic: 'datos personales', message: 'Borren mis datos', status: 'new', created_at: '2026-01-05T15:00:00.000Z', ...extra }], total: 1, page: 1, pageSize: 50 }, filters: { estado: 'datos' }, exportUrl: '/x' });
    assert.match(card(), /Plazo vencido<\/span> Había que responder a más tardar el 12 ene 2026/);
    assert.match(card({ created_at: new Date().toISOString() }), /Con plazo<\/span> Responde a más tardar el /);
    assert.doesNotMatch(card({ status: 'resolved' }), /a más tardar/);
    assert.doesNotMatch(card({ topic: 'campo' }), /a más tardar/);
    assert.match(card(), /href="#\/messages\?status=personal-data" aria-current="true">Datos personales/);
});

test('pedidos: solo los pagados se pueden reembolsar; «Solo registrar» en los que cobraron dinero', () => {
    const order = { id: 'SOL-1', user_id: 'u', full_name: 'Ana', email: 'a@b.c', items: 'Campo', status: 'paid', provider: 'demo', total: 39, currency: 'USD', created_at: '2026-01-01' };
    const html = ordersPage({ data: { orders: [order, { ...order, id: 'SOL-2', status: 'refunded' }], total: 2, page: 1, pageSize: 50 }, q: '', status: '', exportUrl: '/x' });
    assert.equal(html.match(/data-refund/g).length, 1);
    assert.equal(refundForm({ ...order, total: 0 }).includes('recordOnly'), false);
    assert.equal(refundForm({ ...order, provider: 'paypal' }).includes('recordOnly'), true);
});

test('pedidos: lo pagado con créditos se ve aparte del cupón, en la lista y en el detalle', () => {
    const order = { id: 'SOL-1', user_id: 'u', full_name: 'Ana', email: 'a@b.c', items: 'Campo', status: 'paid', provider: 'demo', provider_capture_id: 'DEMO-SOL-1', subtotal: 39, discount: 12, coupon_code: 'TRES', credits_used: 900, credits_value: 9, total: 27, currency: 'USD', created_at: '2026-01-01', paid_at: '2026-01-01T12:00:00Z', terms_version: '1.0', terms_accepted_at: '2026-01-01T12:00:00Z' };
    const list = (extra) => ordersPage({ data: { orders: [{ ...order, ...extra }], total: 1, page: 1, pageSize: 50 }, q: '', status: '', exportUrl: '/x' });
    assert.match(list({}), /−\$3\sUSD TRES/);
    assert.match(list({}), /−\$9\sUSD con 900 créditos/);
    assert.match(list({ discount: 9, coupon_code: null }), /\$27\sUSD<\/span><br><span class="adm-muted adm-small adm-extra">−\$9\sUSD con 900 créditos<\/span><\/td>/, 'sin cupón, solo los créditos');
    assert.doesNotMatch(list({ discount: 0, credits_used: 0, credits_value: 0, coupon_code: null }), /−USD/);
    const detail = orderDetail({ order, items: [{ title: 'Campo', price: 39, lessons: 8, done: 1 }] });
    assert.match(detail, /Descuento TRES<\/span><span>−\$3\sUSD/);
    assert.match(detail, /Pagado con 900 créditos<\/span><span>−\$9\sUSD/);
    assert.match(detail, /Aceptó las condiciones \(versión 1\.0\)/);
    assert.doesNotMatch(detail, /PayPal/, 'un pago de prueba no se presenta como cobro de PayPal');
    assert.match(refundForm(order), /vuelven a su cuenta los 900 créditos/);
});

test('reembolso: días desde el pago y avance por curso junto a la garantía', () => {
    const order = { status: 'paid', total: 39, paid_at: '2026-12-10T18:00:00Z' };
    const items = [{ title: evil, lessons: 8, done: 1 }, { title: 'Dos', lessons: 4, done: 1 }, { title: 'Sin dato' }];
    const html = refundGuide(order, items, '2026-12-17');
    assert.match(html, /hace 7 días \(10 dic 2026\): está dentro de los 7 días/);
    assert.match(html, /1 de 8 clases completadas: <strong>12 %<\/strong> \(menos del 25 %\)/);
    assert.match(html, /1 de 4 clases completadas: <strong>25 %<\/strong> \(25 % o más\)/);
    assert.match(html, /No se pudo medir el avance/);
    assert.match(html, /el panel no reembolsa/);
    assert.doesNotMatch(html, /<img src=x/);
    assert.match(refundGuide(order, items, '2026-12-18'), /hace 8 días .*ya pasaron los 7 días/);
    // 11 de diciembre a las 3 a. m. UTC todavía es 10 en Costa Rica.
    assert.match(refundGuide({ ...order, paid_at: '2026-12-11T03:00:00Z' }, [], '2026-12-10'), /Se pagó hoy/);
    assert.equal(refundGuide({ ...order, status: 'refunded' }, items), '');
    assert.equal(refundGuide({ ...order, total: 0 }, items), '', 'un pedido gratis no tiene dinero que devolver');
});

test('cupones: «Activo» solo si se puede usar hoy; el día de vencimiento es el de Costa Rica', () => {
    const coupon = (extra) => couponsPage({ coupons: [{ code: 'X', kind: 'percent', value: 10, active: 1, used: 2, max_uses: null, label_es: '', expires_at: null, ...extra }] });
    assert.match(coupon({}), />Activo</);
    assert.match(coupon({ expires_at: '2020-01-01T05:59:59.000Z' }), />Vencido<[\s\S]*31 dic 2019/);
    assert.match(coupon({ max_uses: 2 }), />Sin usos</);
    assert.match(coupon({ active: 0 }), />Inactivo</);
    assert.match(couponForm({ code: 'X', kind: 'percent', value: 10, expires_at: '2027-01-01T05:59:59.000Z' }), /name="expires_at" type="date" value="2026-12-31"/);
});

test('cupones: porcentaje o monto, usos y vencimiento', () => {
    const html = couponsPage({ coupons: [{ code: 'DIEZ', kind: 'percent', value: 10, active: 1, used: 2, max_uses: 5, label_es: '' }, { code: 'CINCO', kind: 'amount', value: 5, active: 0, used: 0, label_es: '' }] });
    assert.match(html, /10 %/);
    assert.match(html, /\$5\sUSD/);
    assert.match(html, /2 \/ 5/);
    assert.match(html, /Inactivo/);
    assert.match(html, /Nunca/);
});

test('inicio: avisa de PayPal, pagos de demostración y clases sin video; ventas solo para quien puede verlas', () => {
    const stats = { courses: { published: 2 }, lessons: { total: 10, withVideo: 7 }, newFeedback: 1, completedLessons: 0 };
    const settings = { paypal: { enabled: false }, demoPayments: true, settings: { contactInfo: {} } };
    const pending = warnings(stats, settings);
    assert.equal(pending.length, 4);
    assert.match(pending.map((item) => item.text).join(' '), /3 clases todavía no tienen video/);
    assert.match(dashboardPage({ name: 'Ana', stats, pending }), /href="#\/settings\?section=payments">Ver los pasos/);
    const editorView = dashboardPage({ name: 'Eva Editora', stats, pending: [] });
    assert.match(editorView, /Hola, Eva/);
    assert.equal(editorView.includes('Ingresos'), false);
});

test('inicio: avisos por enviar a interesados, sin prometer que el sitio los manda', () => {
    const stats = { courses: {}, lessons: { total: 0, withVideo: 0 }, newFeedback: 0, completedLessons: 0 };
    const html = dashboardPage({ name: 'Ana', stats: { ...stats, pendingNotices: [{ course: 'campo', title: evil, total: 1 }] }, pending: [] });
    assert.match(html, /todavía no envía ese correo solo/);
    assert.match(html, /href="#\/waitlist\?course=campo"/);
    assert.match(html, /1 persona</);
    assert.doesNotMatch(html, /<img src=x/);
    assert.doesNotMatch(dashboardPage({ name: 'Ana', stats, pending: [] }), /Avisos por enviar/);
});

test('inicio: la gráfica trae todos los días, sus fechas, el mayor monto y una tabla con lo mismo', () => {
    const now = Date.parse('2026-12-22T15:00:00Z');
    const daily = [{ day: '2026-12-10', orders: 2, total: 50 }, { day: '2026-12-22', orders: 1, total: 20.5 }];
    const days = lastDays(daily, now);
    assert.equal(days.length, 30);
    assert.deepEqual([days[0], days.at(-1)], [{ day: '2026-11-23', orders: 0, total: 0 }, daily[1]]);
    assert.equal(lastDays([{ day: '2026-11-22', orders: 1, total: 5 }], now).length, 31, 'el primer día parcial sale si tuvo ventas');
    const html = salesChart(daily, now);
    assert.match(html, /\$70,50\sUSD en 3 pedidos\. El día más alto fue el 10 dic 2026, con \$50\sUSD\./);
    // Debajo va una fecha por semana, contada desde hoy.
    assert.deepEqual([...html.matchAll(/<small style="left:[^"]+">([^<]+)<\/small>/g)].map((found) => found[1]), ['24 nov', '1 dic', '8 dic', '15 dic', 'Hoy']);
    assert.equal(html.match(/<tr><td>/g).length, 2);
    assert.match(salesChart([], now), /Todavía no hay ventas/);
    assert.equal(salesChart(daily, now, 7).match(/data-point=/g).length, 7);
    const quarter = salesChart([...daily, { day: '2026-12-21', orders: 1, total: 9.5 }], now, 90);
    assert.equal(quarter.match(/data-point=/g).length, 13, 'con 90 días, una columna por semana');
    assert.match(quarter, /Del 16 dic 2026 al 22 dic 2026: \$30\sUSD en 2 pedidos/);
});

test('Resumen: compara con el periodo anterior en dólares o personas, y si antes no hubo nada lo dice', () => {
    const read = (recent, previous) => compared(recent, previous, 7, (value) => `USD ${value}`, 'ventas').replace(/<[^>]+>/g, '');
    assert.deepEqual([read(90, 40), read(40, 90), read(5, 5), read(5, 0), read(0, 0)], ['USD 50 más que en los 7 días anteriores', 'USD 50 menos que en los 7 días anteriores', 'Igual que en los 7 días anteriores', 'En los 7 días anteriores no hubo ventas', 'Tampoco hubo ventas en los 7 días anteriores']);
    const stats = { days: 7, courses: { published: 2 }, lessons: { total: 1, withVideo: 1 }, newFeedback: 0, completedLessons: 0, revenue: { orders: 1, total: 39, recent: 39, previous: 0 }, demoRevenue: { orders: 0, total: 0 }, students: { total: 3, recent: 1, previous: 3 }, enrollments: 2, access: { recent: 1, previous: 1 }, daily: [], recentOrders: [], topCourses: [], recent: [] };
    const html = dashboardPage({ name: 'Ana', stats, pending: [], today: '2026-12-22' });
    assert.match(html, /martes, 22 de diciembre de 2026/);
    assert.match(html, /Ingresos \(7 días\)/);
    assert.match(html, /data-days="7" aria-pressed="true"/);
    assert.equal(html.includes('%<'), false, 'nada de porcentajes');
});

test('Resumen: la frase de arriba dice lo que de verdad hay', () => {
    const line = (chats, open, extra = {}) => todayLine({ stats: extra, work: { chats: { total: chats }, messages: { counts: { open } }, courses: [{}] } });
    assert.equal(line(2, 1), '2 chats y 1 mensaje esperan respuesta. 1 curso tiene algo por completar.');
    assert.equal(line(1, 0), '1 chat espera respuesta. 1 curso tiene algo por completar.');
    assert.equal(line(0, 0, { revenue: {}, students: { recent: 0 } }), 'Nadie está esperando respuesta. Ninguna cuenta nueva de estudiante en 30 días.');
    const calls = (chats, open, waiting) => todayLine({ stats: {}, work: { chats: { total: chats }, messages: { counts: { open } }, calls: { counts: { waiting } } } });
    assert.equal(calls(2, 1, 3), '2 chats, 1 mensaje y 3 llamadas esperan respuesta.');
    assert.equal(calls(0, 0, 1), '1 llamada espera respuesta.');
});

test('ajustes: PayPal apagado se explica con calma y con los pasos que faltan', () => {
    const settings = { contactInfo: {}, salesPage: {}, access: {}, discountContactEmail: '' };
    const card = (paypal) => settingsPage({ settings, paypal, demoPayments: false, paths: [] }).split('id="payments"')[1].split('</section>')[0];
    const off = card({ enabled: false, env: 'sandbox', webhook: false, missing: ['client', 'secret', 'webhook'] });
    assert.match(off, /<span class="adm-badge">Apagado<\/span>/);
    assert.match(off, /apagado a propósito/);
    assert.match(off, /No es una falla/);
    assert.match(off, /<li>Cargar las claves reales de la cuenta de PayPal Business: pídeselo a quien da soporte técnico\.<\/li>/);
    assert.doesNotMatch(off, /Crear la cuenta/, 'la cuenta ya existe');
    assert.match(off, /npm\.cmd run server:paypal-keys/);
    assert.match(off, /Client ID\), la clave secreta \(Secret\) y el número del aviso automático \(Webhook ID\)/);
    assert.match(off, /Listo: los pagos se activan solos/);
    // El comando y los nombres técnicos quedan plegados: los pasos se entienden sin saber de computación.
    const [plain, technical] = off.split('<summary>Para soporte técnico</summary>');
    assert.doesNotMatch(plain, /npm|Client ID|Secret|webhook|README/i);
    assert.match(plain, /<li>Cargar las claves reales de la cuenta de PayPal Business: pídeselo a quien da soporte técnico\.<\/li>/);
    assert.match(technical, /secretos del servidor/);
    assert.doesNotMatch(off, /adm-badge (warn|bad)/, 'sin colores de error');
    // Claves de prueba en el sitio publicado.
    const test = card({ enabled: false, env: 'sandbox', webhook: true, missing: ['live'] });
    assert.match(test, /Cambiar las claves de prueba por las de la cuenta real/);
    assert.doesNotMatch(test, /Crear la cuenta/);
    const live = card({ enabled: true, env: 'live', webhook: true, missing: [] });
    assert.match(live, /Conectado · pagos reales/);
    assert.doesNotMatch(live, /<ol|a propósito/);
    assert.match(card({ enabled: true, env: 'live', webhook: false, missing: ['webhook'] }), /Lo que falta[\s\S]*<li>Conectar el aviso automático de PayPal: pídeselo/);
    assert.doesNotMatch(live, /soporte técnico/, 'sin nada pendiente no hay pasos');
    assert.match(warnings({ courses: {}, lessons: { total: 0, withVideo: 0 } }, { paypal: { enabled: false }, settings: { contactInfo: { email: 'a@b.c' } } })[0].text, /apagado hasta conectar la cuenta de la escuela con sus claves reales/);
});

test('registro: el detalle se lee sin datos técnicos', async () => {
    const { auditDetail } = await import('../../site/admin/views/site.js');
    assert.equal(auditDetail('{"price_cents":4900,"status":"published","early_price_cents":null}'), 'Precio: $49\u00a0USD · Estado: Publicado · Precio Early Bird: vacío');
    assert.equal(auditDetail('{"lesson":"1306d975","title":"Clima"}'), 'Nombre: Clima');
    assert.equal(auditDetail('{"guarantee":{"days":7},"raro":[1,2]}'), 'Garantía: (Días: 7) · raro: 1, 2');
    assert.deepEqual([auditDetail(null), auditDetail('"a@b.c"'), auditDetail('{"cortado":')], ['', 'a@b.c', '{"cortado":']);
    assert.equal(auditDetail('{"first_name":"Ana","last_name":"Mora"}'), 'Nombre: Ana · Apellidos: Mora');
});

test('«Buscar o ir a…»: los resultados se escapan y sin resultados lo dice', async () => {
    const { finderResults } = await import('../../site/admin/views/finder.js');
    assert.doesNotMatch(finderResults([{ icon: 'cursos', label: evil, kind: 'Curso', href: '#/courses/a' }]), /<img src=x/);
    assert.match(finderResults([]), /Nada coincide/);
});

test('correos: todo se escapa, avisa si no hay servicio y no promete un curso que no está a la venta', async () => {
    const { mailsPage, mailForm, mailDetail } = await import('../../site/admin/views/mails.js');
    const { leadMail } = await import('../../site/admin/views/leads.js');
    const status = { configured: true, from: 'info@x.test' };
    const mail = { id: 'm1', to_email: evil, to_name: evil, subject: evil, body: evil, sender: evil, created_at: '2026-12-01T10:00:00Z' };
    const html = mailsPage({ data: { mails: [mail], total: 1, page: 1, pageSize: 50, status }, q: evil }) + mailDetail(mail) + mailForm({ to: evil, name: evil, subject: evil, body: evil, quote: evil, title: evil, fixed: true, done: 'x', from: evil });
    assert.doesNotMatch(html, /<img src=x/);
    assert.match(mailsPage({ data: { mails: [], total: 0, page: 1, pageSize: 50, status: { configured: false } }, q: '' }), /id="new-mail" disabled[\s\S]*no está configurado/);
    const lead = { name: 'Eva Ruiz', course_title: 'Sendero', language: 'es' };
    assert.match(leadMail(lead, { onSale: true, link: 'https://x.test/c' }).body, /^Hola, Eva:[\s\S]*Ya lo puedes comprar[\s\S]*https:\/\/x\.test\/c$/);
    assert.doesNotMatch(leadMail(lead, { onSale: false }).body, /comprar/);
});

test('textos del sitio: uno repetido sale una vez con sus páginas, y todo se escapa', async () => {
    const { merge } = await import('../../site/admin/models/texts.js');
    const { textsPage, textForm, ALL } = await import('../../site/admin/views/texts.js');
    const menu = { key: 'Blog', es: 'Blog', soon: false };
    const items = merge([{ page: 'index', texts: [menu, menu, { key: evil, es: evil, soon: true }] }, { page: 'blog', texts: [menu] }], { [evil]: { es: evil, en: evil }, constructor: { es: 'x', en: 'x' } });
    assert.deepEqual(items.map((item) => [item.pages.length, Boolean(item.change)]), [[2, false], [1, true]]);
    const html = textsPage({ items, filters: { pagina: 'index' } }) + textForm(items[1]);
    assert.doesNotMatch(html, /<img src=x/);
    assert.match(html, /Volver al original/);
    assert.equal(textsPage({ items, filters: { pagina: ALL, estado: 'cambiados' } }).match(/data-edit /g).length, 1);
    assert.equal(textsPage({ items, filters: { pagina: 'blog' } }).match(/data-edit /g).length, 1);
});

test('textos del sitio: se avisa cuál sale solo en el celular; si además sale en la computadora, no', async () => {
    const { merge } = await import('../../site/admin/models/texts.js');
    const { textsPage, textForm } = await import('../../site/admin/views/texts.js');
    const [short, search] = [{ key: 'Short', es: 'Corto', soon: false, phone: true }, { key: 'Search', es: 'Buscar', soon: false }];
    const items = merge([{ page: 'index', texts: [short, { ...search, phone: true }, search] }], {});
    assert.equal(textsPage({ items, filters: { pagina: 'index' } }).match(/Solo en el celular/g).length, 1);
    assert.match(textForm(items[0]), /Solo sale en el celular/);
    assert.doesNotMatch(textForm(items[1]), /celular/);
});

test('buscador de listas: sin importar tildes, mayúsculas ni el orden de las palabras', async () => {
    const { matchesText } = await import('../../site/admin/core/ui.js');
    assert.ok(matchesText('Observación de Biodiversidad · Próximamente', 'biodiversidad observacion'));
    assert.ok(matchesText('lo que sea', '  '));
    assert.ok(!matchesText('Observación', 'campo'));
});

test('blog: la vista previa muestra el formato y nunca ejecuta lo escrito', async () => {
    const { postPreview } = await import('../../site/admin/views/blog.js');
    const html = postPreview({ image: 'field', title_es: '<b>Hola</b>', excerpt_es: 'Resumen', body_es: '## Antes\n\n- Uno\n- Dos\n\n> Consejo\n\n[imagen: trail | Pie]\n\n<script>x</script>', title_en: '', excerpt_en: '', body_en: '' });
    assert.match(html, /<h4>Antes<\/h4><ul><li>Uno<\/li><li>Dos<\/li><\/ul><p class="adm-preview-note">Consejo/);
    assert.match(html, /media\/trail\.jpg" alt=""><figcaption>Pie/);
    assert.doesNotMatch(html, /<script|<b>|Inglés/);
});

test('interesados: solo se copian los correos que faltan por avisar, sin repetir', async () => {
    const { pendingEmails } = await import('../../site/admin/views/leads.js');
    const lead = (email, extra) => ({ email, course_id: 'a', notified_at: null, enrolled: 0, ...extra });
    const leads = [lead('Ana@x.test'), lead('ana@x.test', { course_id: 'b' }), lead('luis@x.test', { notified_at: '2026-12-01' }), lead('eva@x.test', { enrolled: 1 }), lead('mar@x.test', { course_id: 'b' })];
    assert.deepEqual(pendingEmails(leads), ['ana@x.test', 'mar@x.test']);
    assert.deepEqual(pendingEmails(leads, 'a'), ['ana@x.test']);
});

test('ajustes: la portada dice qué campos todavía no se muestran en el sitio y los conserva', () => {
    const html = settingsPage({ settings: { contactInfo: {}, salesPage: {}, access: {} }, paypal: { enabled: false }, demoPayments: false, paths: [] });
    assert.match(html, /Todavía no se muestran en el sitio/);
    for (const name of ['introVideo', 'students', 'rating', 'reviews', 'guarantee']) assert.match(html, new RegExp(`name="${name}"`));
});

test('registro: cada acción que guarda el servidor tiene su texto, y se lee de qué se trata', () => {
    const dir = new URL('../../server/src/controllers/', import.meta.url);
    const files = readdirSync(dir, { recursive: true }).filter((name) => name.endsWith('.js'));
    const code = files.map((name) => readFileSync(new URL(name.replaceAll('\\', '/'), dir), 'utf8')).join('\n');
    const actions = new Set([...code.matchAll(/'((?:agreement|certificate|chat|coupon|course|credits|enrollment|feedback|lead|lesson|mail|media|notification|order|path|post|school|settings|setup|template|user)\.[a-z_.]+)'/g)].map((found) => found[1]));
    assert.ok(actions.size > 40, 'se encontraron las acciones en el código');
    assert.deepEqual([...actions].filter((action) => !ACTIONS[action]), []);
    const entry = (extra) => auditPage({ data: { entries: [{ at: '2026-01-01', full_name: null, user_label: 'luis@ejemplo.test (cuenta borrada)', target: 'a1', detail: null, ...extra }], pageSize: 50 }, page: 1 });
    assert.match(entry({ action: 'agreement.delete', detail: '{"institution":"Colegio Sol","code":"BECA-1"}' }), /Borró el convenio <strong>Colegio Sol<\/strong>/);
    assert.match(entry({ action: 'media.restore', target: 'images/bosque.jpg' }), /Volvió a la versión original de <strong>images\/bosque\.jpg/);
    assert.match(entry({ action: 'lead.update' }), /luis@ejemplo\.test \(cuenta borrada\)/);
});

test('blog: campos para buscadores, texto de la portada y fuentes, con sus límites', () => {
    const html = postForm({ id: 'p', title_es: 'Uno', status: 'draft', seo_title_es: evil, sources: 'Una fuente\nhttps://ejemplo.org' }, { images: ['field'], courses: [] });
    for (const [name, max] of [['seo_title_es', 70], ['seo_title_en', 70], ['seo_description_es', 170], ['seo_description_en', 170], ['image_alt_es', 200], ['image_alt_en', 200], ['sources', 4000]]) {
        assert.match(html, new RegExp(`name="${name}"[^>]*maxlength="${max}"`), name);
    }
    assert.match(html, />Una fuente\nhttps:\/\/ejemplo\.org<\/textarea>/);
    assert.equal(html.includes('<img src=x'), false);
    // El panel vive en /admin.html: el enlace al artículo es relativo a esa carpeta (GitHub Pages usa /Solana/).
    const list = blogPage({ posts: [{ id: 'p', title_es: 'Uno', topic: 'campo', status: 'published' }], me: { id: 'x', role: 'admin' } });
    assert.match(list, /href="\.\/article\.html\?post=p"/);
});

test('menú, acceso, dinero y paginación', () => {
    const nav = navigation([{ id: 'panel', label: 'Resumen' }, { id: 'mensajes', label: 'Mensajes' }], 'mensajes', { mensajes: 3 });
    assert.match(nav, /href="#\/messages" aria-current="page"/);
    assert.match(nav, /3 por atender/);
    const grouped = navigation([{ id: 'panel', label: 'Resumen' }, { id: 'blog', group: 'Contenido', label: 'Blog' }], 'blog');
    assert.match(grouped, /role="group" aria-labelledby="nav-group-1"><p id="nav-group-1">Contenido<\/p><a href="#\/blog"/);
    assert.match(loginForm(evil), /&lt;img/);
    assert.equal(money(39), '$39\u00a0USD');
    assert.equal(money(70.2), '$70,20\u00a0USD');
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
    assert.match(mailStat(mail), /1 no se pudo enviar/);
    assert.match(mailStat({ ...mail, failed: 2 }), /2 no se pudieron enviar/);
    assert.equal(mailStat(mail).includes('is-warn'), false);
    assert.match(mailStat({ ...mail, sent: 1900, remaining: 100 }), /is-warn/, 'avisa cuando quedan menos del 10 %');
    assert.match(mailStat({ ...mail, configured: false }), /no está configurado/);
    assert.match(mailStat({ ...mail, limit: null, remaining: null }), /<strong>12<\/strong>/);
    assert.match(mailStat({ ...mail, from: evil }), /&lt;img/);
    assert.match(mailStat({ ...mail, from: 'info@escuela.org' }), /info@<wbr>escuela<wbr>\.org/, 'en el celular se parte después de la arroba o antes de «.org»');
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
    assert.match(row('mio'), /article\.html\?post=mio/);
    assert.doesNotMatch(row('ajeno'), /article\.html/, 'un borrador no se ve en el sitio');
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
    assert.match(courseFields({ price: 39 }, { ...options, canPrice: false }), /data-datum="price"><span>[^<]*<\/span><strong>\$39\sUSD</);
    assert.doesNotMatch(courseFields({ price: 39 }, { ...options, canPrice: false }), /name="price"/);
    assert.match(courseFields({ price: 39 }, options), /name="price"[^>]*value="39"/);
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

test('formularios: el error va dentro de la barra de los botones, que siempre está a la vista', async () => {
    const { readdirSync, readFileSync } = await import('node:fs');
    for (const folder of ['views', 'core']) for (const file of readdirSync(new URL(`../../site/admin/${folder}/`, import.meta.url))) {
        const text = readFileSync(new URL(`../../site/admin/${folder}/${file}`, import.meta.url), 'utf8');
        assert.doesNotMatch(text, /role="alert"><\/p>\s*<div class="adm-form-foot/, `${folder}/${file}: el error quedó fuera de la barra`);
    }
    assert.match(newCourseForm({ schools: [], images: [] }), /<div class="adm-form-foot"><p class="adm-error" role="alert"><\/p><button[^>]*data-close/);
});

test('quitar un curso pagado: se elige qué pasa con el dinero, sin nada marcado, y se dice qué más se pierde', () => {
    const order = { id: 'SOL-1', user_id: 'u', status: 'paid', provider: 'paypal', total: 60, refunded: 10, currency: 'USD', paid_at: new Date().toISOString(), credits_used: 0 };
    const items = [{ course_id: 'campo', title: 'Campo', lessons: 4, done: 1 }, { course_id: 'aves', title: 'Aves <b>', lessons: 4, done: 0 }];
    const about = { course: { id: 'campo', title: 'Campo' }, person: { name: 'Ana <i>' }, detail: { order, items } };
    const html = removeAccessForm(about);
    assert.deepEqual([...html.matchAll(/name="choice" value="(\w+)"/g)].map((match) => match[1]), ['refund', 'record', 'only']);
    assert.doesNotMatch(html, / checked| disabled|<b>|<i>/);
    assert.match(html, /devolver \$50\sUSD/, 'resta lo que PayPal ya devolvió');
    assert.match(html, /también pierde Aves/);
    assert.match(removeAccessQuestion('refund', about).text, /los 2 cursos del pedido.*no se puede deshacer/);
    assert.match(removeAccessQuestion('only', about).text, /no se devuelve dinero/);
    // La misma regla del servidor: con más de la mitad de un curso no se devuelve desde aquí.
    const far = removeAccessForm({ ...about, detail: { order, items: [{ ...items[0], done: 3 }] } });
    assert.match(far, /value="refund" disabled/);
    // Un pago hecho por fuera no se puede devolver desde el panel: solo se registra.
    assert.doesNotMatch(removeAccessForm({ ...about, detail: { order: { ...order, provider: 'manual' }, items } }), /value="refund"/);
});
