// Correos automáticos: compra, apertura de un curso, llamada confirmada y certificado. Salen del aviso que ya quedó en el campus, así
// dicen lo mismo. Se revisan después de cada cambio (index.js) y en la tarea diaria, que reintenta lo que falló en los últimos dos días.
import { environmentOf } from '../config/environment.js';
import { mailStatus, sendMail } from '../lib/mail.js';
import { NoticeMail } from '../models/NoticeMail.js';
import { noticeMail } from '../views/mail/notice.js';
import { SITE } from '../views/pageHead.js';

const TWO_DAYS = 2 * 864e5;
// Cuántos por vez: una apertura con muchas personas sigue en el próximo cambio o en la tarea diaria.
const BATCH = 40;
// Siempre queda lugar para los correos que escribe el equipo y los de contraseña.
const KEEP = 50;

export async function sendNoticeMails(env, { limit = BATCH } = {}) {
    if (!environmentOf(env).autoMails) return 0;
    const rows = await NoticeMail.pending(env.DB, { since: new Date(Date.now() - TWO_DAYS).toISOString(), limit });
    if (!rows.length) return 0;
    const { remaining } = await mailStatus(env);
    const room = remaining === null ? rows.length : Math.max(0, remaining - KEEP);
    let sent = 0;
    for (const row of rows.slice(0, room)) {
        if (!(await NoticeMail.claim(env.DB, row.id, row.user_id, new Date().toISOString()))) continue;
        if (await sendMail(env, { to: row.email, kind: 'aviso', ...noticeMail(row, SITE) })) sent += 1;
        else await NoticeMail.release(env.DB, row.id, row.user_id);
    }
    return sent;
}
