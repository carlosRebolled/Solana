// Boletín en la demostración: las mismas reglas que NewsletterService y requests/newsletter.js del servidor. No sale ningún correo.
import { load, save, newId, withExamples } from './store.js';
import { topics } from '../../../js/posts.js';

export function newsletterRoutes({ route, authorize, fail, notFound, conflict, needsConfirmation, commit, text, oneOf, people }) {
    const all = () => withExamples('newsletter_issues');
    const auto = () => load().newsletterAuto ?? true;

    route('GET', '/api/admin/newsletter', () => { authorize('leads'); return { issues: all().map(({ key, ...row }) => row), auto: auto(), ready: true, remaining: null }; });
    route('POST', '/api/admin/newsletter', (params, body, query, isConfirmed) => {
        const user = authorize('mail');
        const [subjectEs, subjectEn, bodyEs, bodyEn] = [['subject_es', 160], ['subject_en', 160], ['body_es', 10000], ['body_en', 10000]].map(([name, max]) => text(body[name], name, { max }));
        if (!subjectEs && !subjectEn) fail(400, 'Escribe el asunto.', 'subject_en');
        if (!bodyEs && !bodyEn) fail(400, 'Escribe el mensaje.', 'body_en');
        for (const [lang, subject, message] of [['es', subjectEs, bodyEs], ['en', subjectEn, bodyEn]]) if (Boolean(subject) !== Boolean(message)) fail(400, 'Escribe el asunto y el mensaje en el mismo idioma.', `${subject ? 'body' : 'subject'}_${lang}`);
        const topic = body.topic ? oneOf(body.topic, Object.keys(topics), 'topic') : '';
        const key = text(body.key, 'key', { max: 80, required: true });
        const before = all().find((row) => row.key === key);
        if (before) return { ok: true, id: before.id };
        const total = load().subscribers.filter((row) => row.status === 'active' && (!topic || row.interest === topic)).length;
        if (!total) conflict('No hay suscritos a quienes enviarlo.');
        if (!isConfirmed) needsConfirmation(`Le llegará por correo a ${people(total)}. Un correo enviado no se puede retirar. ¿Enviarlo?`, { people: total });
        const row = { id: newId('n'), key, kind: 'message', post_id: null, topic, subject_es: subjectEs || subjectEn, subject_en: subjectEn || subjectEs, body_es: bodyEs || bodyEn, body_en: bodyEn || bodyEs, author_name: user.full_name, created_at: new Date().toISOString(), canceled_at: null, sent: total, failed: 0, waiting: 0 };
        all().unshift(row);
        commit(user, 'newsletter.send', row.id, { title: row.subject_es, people: total });
        return { ok: true, id: row.id, people: total };
    });
    route('PUT', '/api/admin/newsletter/auto', (params, body) => {
        const user = authorize('mail');
        if (typeof body.enabled !== 'boolean') fail(400, 'Indica si se enciende o se apaga.', 'enabled');
        load().newsletterAuto = body.enabled;
        save();
        commit(user, 'newsletter.auto', null, { enabled: body.enabled });
        return { ok: true, enabled: body.enabled };
    });
    route('DELETE', '/api/admin/newsletter/:id', ({ id }) => {
        const user = authorize('mail');
        const row = all().find((item) => item.id === id && !item.canceled_at) ?? notFound('Ese envío no existe o ya se detuvo.');
        row.canceled_at = new Date().toISOString();
        commit(user, 'newsletter.cancel', id);
        return { ok: true };
    });
}
