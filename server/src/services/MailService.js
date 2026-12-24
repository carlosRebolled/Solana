// Correos que el equipo escribe desde el panel: a quién van, el envío y lo que cambia después.
import { conflict, notFound, tooMany, HttpError } from '../lib/http.js';
import { newId } from '../lib/crypto.js';
import { mailConfigured, mailStatus, sendMail } from '../lib/mail.js';
import { staffMessageMail } from '../views/mail/staffMessage.js';
import { CourseLead } from '../models/CourseLead.js';
import { Feedback } from '../models/Feedback.js';
import { SentMail } from '../models/SentMail.js';
import { Course } from '../models/Course.js';
import { isBuyable } from '../lib/buyable.js';
import { notice } from './NotificationService.js';
import * as say from '../views/notifications.js';

// Al responder un mensaje o avisar a un interesado, el destinatario sale de la base y no de lo que mande el navegador.
async function recipient(env, data) {
    if (data.feedback) {
        const item = await Feedback.find(env.DB, data.feedback);
        if (!item) throw notFound('Mensaje no encontrado.');
        if (!item.email) throw conflict('Este mensaje se envió sin correo: no hay a dónde responder.');
        return { to: item.email, name: item.name, language: item.language, quote: item.message, user: item.user_id };
    }
    if (data.lead) {
        const lead = await CourseLead.find(env.DB, data.lead);
        if (!lead) throw notFound('Interesado no encontrado.');
        return { to: lead.email, name: lead.name, language: lead.language, course: lead.course_id };
    }
    return { to: data.to, name: data.name, language: data.language };
}

export async function sendStaffMail(env, user, data) {
    const person = await recipient(env, data);
    if (!mailConfigured(env)) throw conflict('El correo saliente no está configurado en este servidor, así que no se envió nada.');
    if ((await mailStatus(env)).remaining === 0) throw tooMany('Se llegó al límite de correos de las últimas 24 horas. Inténtalo más tarde.');
    // El mismo aviso a varias personas: a nadie le llega dos veces, aunque se envíe desde dos ventanas, ni antes de poder comprar.
    if (data.once) {
        if (!isBuyable(env, await Course.find(env.DB, person.course))) throw conflict('Este curso todavía no se puede comprar, así que no se envió el aviso.');
        if (!(await CourseLead.claim(env.DB, data.lead, new Date().toISOString()))) throw new HttpError(409, 'already_notified', 'A esta persona ya se le avisó o ya tiene el curso.');
    }
    // Se guarda antes de enviar: si fallara al revés, el correo ya habría salido sin dejar rastro.
    const mail = { id: newId(), user_id: user.id, feedback_id: data.feedback, to_email: person.to, to_name: person.name, subject: data.subject, body: data.body };
    await SentMail.create(env.DB, mail);
    const sent = await sendMail(env, { to: person.to, subject: data.subject, kind: 'panel', ...staffMessageMail({ body: data.body, quote: person.quote, language: person.language }) });
    if (!sent) {
        await SentMail.delete(env.DB, mail.id);
        if (data.once) await CourseLead.setNotified(env.DB, data.lead, null);
        throw new HttpError(502, 'mail_failed', 'El correo no salió. Lo que escribiste sigue aquí: inténtalo de nuevo en un momento.');
    }
    const after = [
        ...(data.done && data.feedback ? Feedback.resolveStatements(env.DB, data.feedback, user.id) : []),
        // Solo si escribió con su cuenta: que el correo coincida no prueba que el mensaje sea suyo.
        ...(person.user ? notice(env, { key: `reply:${mail.id}`, user: person.user, feedback: data.feedback, ...say.reply() }) : [])
    ];
    if (after.length) await env.DB.batch(after);
    if (data.done && data.lead && !data.once) await CourseLead.setNotified(env.DB, data.lead, new Date().toISOString());
    return mail;
}
