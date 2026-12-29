// Vistas de lo que se arma para la portada: opiniones, preguntas, testimonios, textos por parte de la página y el aviso a los pendientes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem: (key) => (key === 'solara-language' ? '["es"]' : null), setItem() {} };
const { reviewsPage, reviewQuery, reviewCard } = await import('../../site/admin/views/reviews.js');
const { homeListPage, homeItem, homeItemForm, preview } = await import('../../site/admin/views/home-content.js');
const { FAQ, sampleTestimonials } = await import('../../site/js/home-content.js');
const { noticeDraft, noticeFor, noticeForm, noticeProgress, noticeReview, waitingByCourse } = await import('../../site/admin/views/lead-mails.js');
const { sendNotices } = await import('../../site/admin/controllers/lead-mails.js');
const { dashboardPage } = await import('../../site/admin/views/dashboard.js');
const { textsList } = await import('../../site/admin/views/texts.js');

const EVIL = '<img src=x onerror=alert(1)>';
const review = (extra) => ({ id: 'r1', rating: 4, body: EVIL, language: 'es', publish_ok: true, signature: 'short', signed_as: 'Ana M.', status: 'new', decided_at: null, updated_at: '2026-12-01T10:00:00.000Z', course_id: 'campo', name: EVIL, course_title: 'Campo', course_title_en: 'Field', decider: null, rewarded: true, ...extra });
const pageOf = (reviews, filters = {}, extra = {}) => reviewsPage({ data: { reviews, total: reviews.length, page: 1, pageSize: 25, counts: { total: 3, pending: 1, published: 1, hidden: 0, private: 1 }, courses: [{ id: 'campo', title_es: 'Campo', title_en: 'Field', total: 3, average: 4 }] }, filters, ...extra });

test('opiniones: escapa lo escrito, dice la firma y solo administración puede publicar', () => {
    const admin = pageOf([review()], {}, { canPublish: true });
    assert.ok(!admin.includes(EVIL));
    assert.match(admin, /firmada como «Ana M\.»/);
    assert.match(admin, /data-decide="published"/);
    assert.match(admin, /data-decide="hidden"/);
    const editor = pageOf([review()]);
    assert.doesNotMatch(editor, /data-decide/);
    assert.match(editor, /La publica la administración/);
});

test('opiniones: sin permiso no se ofrece publicar; publicada se puede retirar', () => {
    const closed = reviewCard(review({ publish_ok: false, signed_as: '' }), { canPublish: true });
    assert.doesNotMatch(closed, /data-decide/);
    assert.match(closed, /No dio permiso/);
    const shown = reviewCard(review({ status: 'published', decided_at: '2026-12-02T10:00:00.000Z', decider: 'Bea' }), { canPublish: true });
    assert.match(shown, /Retirar de la portada/);
    assert.match(shown, /Publicada por Bea/);
    assert.doesNotMatch(shown, /data-decide="published"/);
});

test('opiniones: entra en «Por revisar» y cada filtro pide su vista', () => {
    assert.deepEqual(reviewQuery({ estado: '', curso: 'campo', q: 'x' }), { view: 'pending', course: 'campo', q: 'x' });
    assert.equal(reviewQuery({ estado: 'privadas' }).view, 'private');
    assert.equal(reviewQuery({ estado: 'cualquiera' }).view, 'pending');
    assert.match(pageOf([]), /No hay opiniones por revisar/);
    assert.match(pageOf([], { q: 'nada' }), /Nada coincide/);
});

test('preguntas: se ordenan, la primera no sube, la última no baja y siempre queda una', () => {
    const html = homeListPage({ section: 'preguntas', items: FAQ, changed: false });
    assert.match(html, /data-move="-1"[^>]* disabled/);
    assert.doesNotMatch(html, /data-restore/);
    assert.match(homeListPage({ section: 'preguntas', items: FAQ, changed: true }), /data-restore/);
    assert.match(homeListPage({ section: 'preguntas', items: FAQ.slice(0, 1), changed: true }), /data-remove[^>]* disabled/);
    const evil = { es: EVIL, en: EVIL };
    assert.ok(!homeListPage({ section: 'preguntas', items: [{ q: evil, a: evil }], changed: true }).includes(EVIL));
    assert.ok(!homeItemForm('preguntas', { q: evil, a: evil }).includes(EVIL));
});

test('testimonios: uno real quita los de ejemplo de la vista previa, y uno nuevo es «Ejemplo» si no se marca', () => {
    const samples = sampleTestimonials();
    const real = homeItem('testimonios', { quote_en: 'A real opinion', quote_es: '', who_en: 'Ana', who_es: '', context_en: '', context_es: '', real: true });
    assert.deepEqual(real, { quote: { es: 'A real opinion', en: 'A real opinion' }, who: { es: 'Ana', en: 'Ana' }, context: { es: '', en: '' }, example: false });
    assert.equal(homeItem('testimonios', { quote_en: 'x', quote_es: '', who_en: 'y', who_es: '', context_en: '', context_es: '', real: false }).example, true);
    assert.equal(preview('testimonios', [...samples, real]).match(/<li /g).length, 1);
    assert.equal(preview('testimonios', samples).match(/<li /g).length, samples.length);
    assert.match(homeListPage({ section: 'testimonios', items: samples, changed: false, published: 2 }), /2 opiniones publicadas/);
});

const lead = (id, extra) => ({ id, course_id: 'campo', course_title: 'Campo', course_title_en: 'Field', name: `Ana${id} Mora`, email: `a${id}@ejemplo.test`, language: 'en', notified_at: null, enrolled: false, ...extra });

test('aviso a los pendientes: solo quienes faltan, por curso, cada quien en su idioma y con su nombre', () => {
    const courses = waitingByCourse([lead(1), lead(2, { language: 'es' }), lead(3, { notified_at: 'x' }), lead(4, { enrolled: true }), lead(5, { course_id: 'aves', course_title: 'Aves' })]);
    assert.deepEqual(courses.map((course) => [course.id, course.leads.map((item) => item.id)]), [['aves', [5]], ['campo', [2, 1]]]);
    const draft = noticeDraft(lead(1), 'https://ejemplo.test/curso');
    assert.match(draft.body_es, /pediste que te avisáramos/i);
    const english = noticeFor(lead(1), draft);
    assert.match(english.body, /Ana1/);
    assert.doesNotMatch(english.body + english.subject, /\{|Mora/);
    assert.equal(noticeFor(lead(2, { language: 'es', name: '$& $1' }), { subject_es: '{name}', body_es: '{Nombre}' }).body, '$&');
    const html = noticeForm({ courses, course: courses[1], values: draft });
    assert.match(html, /2 personas: 1 en inglés y 1 en español/);
    assert.match(noticeReview({ course: courses[1], values: draft }), /Enviar 2 correos/);
    assert.match(noticeReview({ course: courses[1], values: draft, remaining: 1 }), /Enviar 1 correo</);
    assert.match(noticeReview({ course: courses[1], values: draft, remaining: 0 }), /disabled/);
    assert.ok(!noticeReview({ course: { ...courses[1], title: EVIL }, values: { ...draft, body_en: EVIL } }).includes(EVIL));
});

const failure = (code, status = 409) => Object.assign(new Error(code), { code, status });

test('aviso a los pendientes: un correo por persona, salta a quien ya lo tiene y cuenta lo que falló', async () => {
    const sent = [];
    const send = async (mail) => { if (mail.lead === 2) throw failure('already_notified'); if (mail.lead === 3) throw failure('mail_failed', 502); sent.push(mail); };
    const result = await sendNotices([1, 2, 3, 4].map((id) => lead(id)), noticeDraft(lead(1)), { send });
    assert.deepEqual([result.sent, result.skipped, result.failed.map((item) => item.id)], [2, 1, [3]]);
    assert.ok(sent.every((mail) => mail.once === true && Number.isInteger(mail.lead)));
    assert.match(noticeProgress(result), /2 de 4 correos enviados/);
    assert.match(noticeProgress(result), /Ana3 Mora/);
});

test('aviso a los pendientes: para si se pide, si el servicio llega a su límite o si falla seguido', async () => {
    let count = 0;
    const stopped = await sendNotices([1, 2, 3].map((id) => lead(id)), noticeDraft(lead(1)), { send: async () => { count += 1; }, stopped: () => count === 1 });
    assert.equal(stopped.sent, 1);
    assert.match(noticeProgress(stopped), /Faltan 2/);
    let tries = 0;
    const limit = await sendNotices([1, 2, 3].map((id) => lead(id)), noticeDraft(lead(1)), { send: async () => { tries += 1; throw failure('rate_limited', 429); } });
    assert.deepEqual([tries, limit.sent, limit.reason], [1, 0, 'rate_limited']);
    tries = 0;
    await sendNotices([1, 2, 3, 4, 5].map((id) => lead(id)), noticeDraft(lead(1)), { send: async () => { tries += 1; throw failure('mail_failed', 502); } });
    assert.equal(tries, 3);
});

test('resumen: con los pagos apagados no pide avisar, dice cuánta gente espera', () => {
    const stats = { courses: {}, lessons: { total: 0, withVideo: 0 }, pendingNotices: [{ course: 'campo', title: 'Campo', title_en: 'Field', total: 2 }], activity: [] };
    const page = (paymentsOpen) => dashboardPage({ name: 'Ana', pending: 0, stats: { ...stats, paymentsOpen } });
    assert.match(page(true), /course=campo&notify=1/);
    assert.match(page(false), /Esperan a que se abran los pagos/);
    assert.doesNotMatch(page(false), /notify=1/);
});

test('textos: agrupados por la parte de la página, con enlace para verla', () => {
    const item = (key, place) => ({ key, es: key, en: key, pages: ['index'], places: { index: place } });
    const first = { id: 'inicio', en: 'Start', es: 'Inicio' };
    const texts = [item('uno', first), item('suelto', null), item('dos', { id: 'cierre', en: 'End', es: 'Cierre' }), item('tres', first)];
    const html = textsList({ items: texts, filters: { pagina: 'index', estado: '', q: '' } });
    assert.deepEqual([...html.matchAll(/colgroup" colspan="3"><span>([^<]+?) </g)].map((match) => match[1]), ['Inicio', 'Cierre', 'Otros textos de la página']);
    assert.match(html, /#inicio"/);
    assert.ok(html.indexOf('tres') < html.indexOf('Cierre'));
});
