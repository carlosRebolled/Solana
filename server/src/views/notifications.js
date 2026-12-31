// Textos de los avisos automáticos del campus, en los dos idiomas. Solo texto: el campus lo escapa al mostrarlo.
import { CHAT_HOST } from '../../../site/js/chat-host.js';

const day = (date, language) => new Intl.DateTimeFormat(language, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
// «A», «B» y «C»; de cinco en adelante, los tres primeros y cuántos más.
function quoted(titles, language) {
    const shown = titles.length > 4 ? titles.slice(0, 3) : titles;
    const rest = titles.length - shown.length;
    const names = shown.map((title) => (language === 'es' ? `«${title}»` : `“${title}”`));
    if (rest) names.push(language === 'es' ? `${rest} cursos más` : `${rest} more courses`);
    return new Intl.ListFormat(language, { type: 'conjunction' }).format(names);
}
const opens = (date) => (date ? { es: `Sus clases se abren el ${day(date, 'es')}.`, en: `Its lessons open on ${day(date, 'en')}.` } : null);
const lesson = (id, number = 1) => `./campus.html#course/${id}/${number}`;

export const welcome = () => ({
    kind: 'welcome', link: './campus.html#catalog',
    title_es: 'Te damos la bienvenida a Solara', title_en: 'Welcome to Solara',
    body_es: 'Aquí te avisaremos de tus compras, tus cursos y tus certificados.', body_en: 'This is where we will let you know about your purchases, courses and certificates.'
});

// `courses`: [{ id, title_es, title_en, opens }]; `opens` es la fecha si todavía no abre (Early Bird). `free`: el cupón cubrió todo.
export function purchase(courses, { free = false } = {}) {
    const waiting = courses.filter((course) => course.opens);
    const ready = courses.filter((course) => !course.opens);
    const es = []; const en = [];
    if (ready.length) { es.push(`Ya tienes acceso a ${quoted(ready.map((course) => course.title_es), 'es')}.`); en.push(`You now have access to ${quoted(ready.map((course) => course.title_en), 'en')}.`); }
    for (const course of waiting) { es.push(`Reservaste «${course.title_es}». ${opens(course.opens).es}`); en.push(`You reserved “${course.title_en}”. ${opens(course.opens).en}`); }
    return {
        kind: 'purchase', link: ready.length === 1 && !waiting.length ? lesson(ready[0].id) : './campus.html#courses',
        title_es: free ? 'Inscripción confirmada' : 'Compra confirmada', title_en: free ? 'Enrollment confirmed' : 'Purchase confirmed', body_es: es.join(' '), body_en: en.join(' ')
    };
}

// El acceso de 12 meses que está por terminar, o que ya terminó.
export const accessEnding = (course, ended) => ({
    kind: 'course_date', link: './campus.html#courses',
    title_es: ended ? `Terminó tu acceso a «${course.title_es}»` : `Tu acceso a «${course.title_es}» termina pronto`,
    title_en: ended ? `Your access to “${course.title_en}” has ended` : `Your access to “${course.title_en}” ends soon`,
    body_es: ended ? 'Tu avance y tus certificados siguen guardados. Si quieres volver a las clases, puedes extender el acceso 12 meses.' : `Puedes ver las clases hasta el ${day(course.expires_at.slice(0, 10), 'es')}. No se renueva ni se cobra solo.`,
    body_en: ended ? 'Your progress and certificates are still saved. To go back to the lessons, you can extend your access for 12 months.' : `You can watch the lessons until ${day(course.expires_at.slice(0, 10), 'en')}. It never renews or charges on its own.`
});

// `next`: la clase que sigue (desde 1).
export const comeBack = (course) => ({
    kind: 'lessons', link: `./campus.html#course/${course.course_id}`,
    title_es: `«${course.title_es}» te espera en la clase ${course.done + 1}`, title_en: `“${course.title_en}” is waiting for you at lesson ${course.done + 1}`,
    body_es: `Llevas ${course.done} de ${course.lessons} clases. Puedes seguir cuando quieras, desde donde lo dejaste.`, body_en: `You have done ${course.done} of ${course.lessons} lessons. You can pick it up whenever you like, right where you left off.`
});

export const paymentFailed = () => ({
    kind: 'payment_failed', link: './campus.html#billing',
    title_es: 'PayPal no aprobó tu pago', title_en: 'PayPal did not approve your payment',
    body_es: 'No se completó la compra. Puedes intentarlo de nuevo o usar otro medio de pago.', body_en: 'The purchase was not completed. You can try again or use another payment method.'
});

// PayPal devolvió el dinero de un pedido que no se llegó a entregar.
export const paymentReturned = () => ({
    kind: 'refund', link: './campus.html#billing',
    title_es: 'PayPal devolvió tu pago', title_en: 'PayPal returned your payment',
    body_es: 'La compra no se completó, así que no tienes acceso a esos cursos. Si los quieres, puedes comprarlos de nuevo.', body_en: 'The purchase was not completed, so you do not have access to those courses. If you still want them, you can buy them again.'
});

// `lost`: cursos a los que ya no tiene acceso; `kept`: los que conserva.
export function refund({ lost, kept }) {
    const es = ['Registramos el reembolso de tu compra.']; const en = ['We recorded the refund for your purchase.'];
    if (lost.length) { es.push(`Ya no tienes acceso a ${quoted(lost.map((course) => course.title_es), 'es')}.`); en.push(`You no longer have access to ${quoted(lost.map((course) => course.title_en), 'en')}.`); }
    if (kept.length) { es.push(`Conservas el acceso a ${quoted(kept.map((course) => course.title_es), 'es')}.`); en.push(`You keep access to ${quoted(kept.map((course) => course.title_en), 'en')}.`); }
    return { kind: 'refund', link: './campus.html#billing', title_es: 'Reembolso registrado', title_en: 'Refund recorded', body_es: es.join(' '), body_en: en.join(' ') };
}

export const access = (course) => ({
    kind: 'access', link: course.opens ? './campus.html#courses' : lesson(course.id),
    title_es: 'Tienes un curso nuevo', title_en: 'You have a new course',
    body_es: `El equipo de Solara te dio acceso a «${course.title_es}». ${opens(course.opens)?.es ?? 'Ya puedes ver sus clases.'}`,
    body_en: `The Solara team gave you access to “${course.title_en}”. ${opens(course.opens)?.en ?? 'You can watch its lessons now.'}`
});

// Un curso que la organización le asignó a alguien de su equipo.
export const teamCourse = ({ organization, course, dueOn, opensOn = null }) => ({
    kind: 'access', link: opensOn ? './campus.html#courses' : lesson(course.id),
    title_es: `${organization} te asignó un curso`, title_en: `${organization} assigned you a course`,
    body_es: `${opensOn ? `«${course.title_es}» abre el ${day(opensOn, 'es')}.` : `Ya puedes empezar «${course.title_es}».`}${dueOn ? ` Fecha de fin: ${day(dueOn, 'es')}.` : ''}`, body_en: `${opensOn ? `“${course.title_en}” opens on ${day(opensOn, 'en')}.` : `You can start “${course.title_en}” now.`}${dueOn ? ` End date: ${day(dueOn, 'en')}.` : ''}`
});

// Quien dirige cambió cuándo abre o cuándo cierra un curso que la persona ya tenía.
export const teamWindow = ({ organization, course, opensOn, dueOn }) => ({
    kind: 'access', link: './campus.html#courses',
    title_es: `${organization} cambió las fechas de un curso`, title_en: `${organization} changed a course’s dates`,
    body_es: opensOn || dueOn ? `«${course.title_es}»${opensOn ? ` abre el ${day(opensOn, 'es')}` : ''}${opensOn && dueOn ? ' y' : ''}${dueOn ? ` cierra el ${day(dueOn, 'es')}` : ''}.` : `«${course.title_es}» queda abierto sin fecha de cierre.`,
    body_en: opensOn || dueOn ? `“${course.title_en}”${opensOn ? ` opens on ${day(opensOn, 'en')}` : ''}${opensOn && dueOn ? ' and' : ''}${dueOn ? ` closes on ${day(dueOn, 'en')}` : ''}.` : `“${course.title_en}” is open with no closing date.`
});
// Llegó el día en que abre un curso asignado.
export const teamOpened = ({ organization, course, dueOn }) => ({
    kind: 'access', link: lesson(course.id),
    title_es: `${organization} abrió un curso`, title_en: `${organization} opened a course`,
    body_es: `Ya puedes empezar «${course.titleEs}».${dueOn ? ` Cierra el ${day(dueOn, 'es')}.` : ''}`, body_en: `You can start “${course.titleEn}” now.${dueOn ? ` It closes on ${day(dueOn, 'en')}.` : ''}`
});

// Quien dirige puso o movió los días de las clases de un curso: el detalle está en su calendario.
export const teamLessons = ({ organization, course }) => ({
    kind: 'access', link: './campus.html#calendar',
    title_es: `Fechas de ${organization} para tus clases`, title_en: `${organization} set dates for your lessons`,
    body_es: `Abre tu calendario para ver qué día toca cada clase de «${course.title_es}».`, body_en: `Open your calendar to see when each lesson of “${course.title_en}” is due.`
});

// Se publicó un manual del campamento.
export const teamManual = ({ organization, id, title }) => ({
    kind: 'access', link: `./campus.html#handbooks/${id}`,
    title_es: `${organization} publicó un manual`, title_en: `${organization} published a handbook`, body_es: title, body_en: title
});
// Un aviso de quien dirige a su equipo. El texto lo escribió esa persona y se lee en el campus del equipo.
export const teamNote = ({ organization, id, title }) => ({
    kind: 'access', link: `./campus.html#organization/${id}`,
    title_es: `Aviso de ${organization}`, title_en: `Notice from ${organization}`, body_es: title, body_en: title
});
export const teamReminder = ({ organization, id, courses }) => {
    const list = (language) => courses.map((course) => `${language === 'es' ? `«${course.titleEs}»` : `“${course.titleEn}”`}${course.dueOn ? ` (${day(course.dueOn, language)})` : ''}`).join(', ');
    return {
        kind: 'access', link: `./campus.html#organization/${id}`,
        title_es: `${organization} te recuerda tu formación`, title_en: `${organization} is reminding you about your training`,
        body_es: `Te falta terminar: ${list('es')}.`, body_en: `Still to finish: ${list('en')}.`
    };
};

export const teamDue = ({ organization, id, course, dueOn }) => ({
    kind: 'access', link: `./campus.html#organization/${id}`,
    title_es: `${organization} te dio más días`, title_en: `${organization} gave you more time`,
    body_es: `Tu nueva fecha de fin para «${course.title_es}» es el ${day(dueOn, 'es')}.`, body_en: `Your new end date for “${course.title_en}” is ${day(dueOn, 'en')}.`
});
export const teamChargeFailed = ({ id, organization, until }) => ({
    kind: 'access', link: `./campus.html#organization/${id}`,
    title_es: 'PayPal no pudo cobrar tu plan', title_en: 'PayPal couldn’t charge your plan',
    body_es: `Revisa tu forma de pago en PayPal. Las clases de ${organization} siguen abiertas hasta el ${day(until, 'es')}; el avance y los certificados se conservan.`, body_en: `Check your payment method in PayPal. ${organization}’s lessons stay open until ${day(until, 'en')}; progress and certificates are kept.`
});
export const teamRenewal = ({ id, organization, ends, pilot, charge = '' }) => ({
    kind: 'access', link: `./campus.html#organization/${id}`,
    title_es: charge ? 'Tu plan se renueva pronto' : pilot ? 'Tu piloto está por terminar' : 'Tu plan está por terminar', title_en: charge ? 'Your plan renews soon' : pilot ? 'Your pilot is ending soon' : 'Your plan is ending soon',
    body_es: charge ? `El plan de ${organization} se renueva el ${day(ends, 'es')} y PayPal cobrará ${charge}. Puedes cancelarlo antes desde tu campus.` : `El ${pilot ? 'piloto' : 'plan'} de ${organization} termina el ${day(ends, 'es')}. No se cobra solo: escríbenos por el chat para seguir o para cerrarlo.`, body_en: charge ? `${organization}’s plan renews on ${day(ends, 'en')} and PayPal will charge ${charge}. You can cancel it before then from your campus.` : `${organization}’s ${pilot ? 'pilot' : 'plan'} ends on ${day(ends, 'en')}. It isn’t charged automatically: write to us in the chat to continue or to close it.`
});
// Pasaron los meses que su puesto pide para repasar un curso ya terminado. Sus clases y su certificado no cambian.
export const teamRefresh = ({ organization, course }) => ({
    kind: 'access', link: lesson(course.id),
    title_es: `${organization} te pide un repaso`, title_en: `${organization} is asking you for a refresher`,
    body_es: `Ya toca repasar «${course.titleEs}». Tu certificado sigue siendo válido.`, body_en: `It’s time to go over “${course.titleEn}” again. Your certificate is still valid.`
});
const short = (text) => (text.length > 160 ? `${text.slice(0, 159).trimEnd()}…` : text);
export const teamRequest = ({ id, name, course, message }) => ({
    kind: 'access', link: `./campus.html#team-notices/${id}`,
    title_es: `${name} te pide ayuda${course ? ` con «${course.titleEs}»` : ''}`, title_en: `${name} is asking for help${course ? ` with “${course.titleEn}”` : ''}`,
    body_es: short(message), body_en: short(message)
});
export const teamAnswer = ({ organization, id, reply }) => ({
    kind: 'access', link: `./campus.html#organization/${id}`,
    title_es: `${organization} respondió tu pedido de ayuda`, title_en: `${organization} answered your request for help`,
    body_es: reply ? short(reply) : 'Marcaron tu pedido como atendido.', body_en: reply ? short(reply) : 'They marked your request as taken care of.'
});
// El chat del equipo. `person`: de quién es la conversación, para quien dirige; null para la propia persona.
export const teamMessage = ({ id, name, person, body }) => ({
    kind: 'access', link: `./campus.html#team-chat/${id}${person ? `/${person}` : ''}`,
    title_es: `${name} te escribió`, title_en: `${name} sent you a message`, body_es: short(body), body_en: short(body)
});
export const teamIdea = ({ id, name, idea, title }) => ({
    kind: 'access', link: `./campus.html#ideas/${id}/${idea}`,
    title_es: `${name} abrió una lluvia de ideas`, title_en: `${name} started a brainstorm`, body_es: title, body_en: title
});
export const teamComment = ({ id, name, idea, title, body }) => ({
    kind: 'access', link: `./campus.html#ideas/${id}/${idea}`,
    title_es: `${name} comentó en «${title}»`, title_en: `${name} commented on “${title}”`, body_es: short(body), body_en: short(body)
});
export const teamKudos = ({ id, name, course }) => ({
    kind: 'access', link: `./campus.html#organization/${id}`,
    title_es: `¡Felicidades! Terminaste «${course.titleEs}»`, title_en: `Congratulations! You finished “${course.titleEn || course.titleEs}”`,
    body_es: `${name} vio tu avance y te felicita.`, body_en: `${name} saw your progress and says well done.`
});
export const teamAdvice = ({ id, title, body, proposed }) => ({
    kind: 'access', link: `./campus.html#advice/${id}`,
    title_es: proposed ? `Solara te propone un trabajo a la medida: ${title}` : `Solara respondió: ${title}`, title_en: proposed ? `Solara proposed custom work: ${title}` : `Solara replied: ${title}`,
    body_es: short(body), body_en: short(body)
});
// El permiso de 16 y 17 años. `step`: en qué quedó; el motivo de Solara solo lo lee la persona.
export const consentStep = ({ step, id, reason }) => ({
    kind: 'access', link: `./campus.html#organization/${id}`,
    ...{
        signed: { title_es: 'Tu permiso ya está firmado', title_en: 'Your permission has been signed', body_es: 'Solara lo revisa y te avisa aquí.', body_en: 'Solara will review it and let you know here.' },
        approved: { title_es: 'Tu permiso está aprobado', title_en: 'Your permission has been approved', body_es: 'Tu cuenta ya está activa y puedes empezar tus cursos.', body_en: 'Your account is active and you can start your courses.' },
        rejected: { title_es: 'Tu permiso necesita un cambio', title_en: 'Your permission needs a change', body_es: short(reason ?? ''), body_en: short(reason ?? '') },
        declined: { title_es: 'No dieron el permiso', title_en: 'The permission was not given', body_es: 'Tu cuenta sigue en espera. Habla con tu madre, padre o tutor.', body_en: 'Your account is still waiting. Talk to your parent or guardian.' },
        revoked: { title_es: 'Retiraron tu permiso', title_en: 'Your permission was withdrawn', body_es: 'Tus cursos quedan en pausa. Tu avance se conserva.', body_en: 'Your courses are paused. Your progress is kept.' }
    }[step]
});
export const teamConsent = ({ step, id, name }) => ({
    kind: 'access', link: `./campus.html#organization/${id}`,
    ...{
        approved: { title_es: `${name} ya puede empezar`, title_en: `${name} can start now`, body_es: 'Su permiso está aprobado. Si le toca un curso en particular, asígnaselo.', body_en: 'Their permission is approved. If they need a specific course, assign it to them.' },
        rejected: { title_es: `El permiso de ${name} necesita un cambio`, title_en: `${name}’s permission needs a change`, body_es: 'Esa persona ya sabe qué falta. Mientras tanto no puede ver los cursos.', body_en: 'They know what is missing. In the meantime they can’t see the courses.' },
        declined: { title_es: `No dieron el permiso de ${name}`, title_en: `Permission was not given for ${name}`, body_es: 'Su cuenta sigue en espera.', body_en: 'Their account is still waiting.' },
        revoked: { title_es: `Retiraron el permiso de ${name}`, title_en: `Permission was withdrawn for ${name}`, body_es: 'Sus cursos quedan en pausa. El avance se conserva.', body_en: 'Their courses are paused. Progress is kept.' }
    }[step]
});
const monthName = (month, language) => new Intl.DateTimeFormat(language === 'es' ? 'es-CR' : 'en-US', { month: 'long', timeZone: 'UTC' }).format(new Date(`${month}-15T12:00:00.000Z`));
export const teamMonth = ({ organization, id, month, finished, late, ready, people }) => ({
    kind: 'access', link: `./campus.html#report/${id}`,
    title_es: `${organization}: resumen de ${monthName(month, 'es')}`, title_en: `${organization}: ${monthName(month, 'en')} summary`,
    body_es: `${finished === 1 ? '1 curso terminado' : `${finished} cursos terminados`} en el mes. ${ready} de ${people} personas ya terminaron todo${late ? ` y ${late === 1 ? '1 tiene' : `${late} tienen`} atraso` : ''}. Abre el informe para ver qué conviene hacer.`,
    body_en: `${finished === 1 ? '1 course finished' : `${finished} courses finished`} during the month. ${ready} of ${people} people have finished everything${late ? ` and ${late === 1 ? '1 is' : `${late} are`} overdue` : ''}. Open the report to see what to do next.`
});

export const accessRemoved = (course) => ({
    kind: 'access_removed', link: './campus.html#courses',
    title_es: 'Cambió tu acceso a un curso', title_en: 'Your access to a course changed',
    body_es: `Ya no tienes acceso a «${course.title_es}». Si crees que es un error, escríbenos.`, body_en: `You no longer have access to “${course.title_en}”. If you think this is a mistake, write to us.`
});

export const scholarship = (course, institution) => ({
    kind: 'scholarship', link: course.opens ? './campus.html#courses' : lesson(course.id),
    title_es: 'Beca activada', title_en: 'Scholarship activated',
    body_es: `Tienes acceso a «${course.title_es}» con la beca de ${institution}. ${opens(course.opens)?.es ?? 'Ya puedes ver sus clases.'}`,
    body_en: `You have access to “${course.title_en}” with the scholarship from ${institution}. ${opens(course.opens)?.en ?? 'You can watch its lessons now.'}`
});

export const pathRecord = ({ id, titleEs, titleEn }) => ({
    kind: 'certificate', link: './campus.html#certificates',
    title_es: `Terminaste la ruta «${titleEs}»`, title_en: `You finished the “${titleEn}” path`,
    body_es: `Tu constancia de competencias ya está en Certificados, con el folio ${id}.`, body_en: `Your competency record is now in Certificates, with number ${id}.`
});

export const certificate = ({ id, titleEs, titleEn }) => ({
    kind: 'certificate', link: './campus.html#certificates',
    title_es: `Terminaste «${titleEs}»`, title_en: `You finished “${titleEn}”`,
    body_es: `Tu certificado ${id} ya está listo para descargar.`, body_en: `Your certificate ${id} is ready to download.`
});

export const certificateRevoked = (row) => ({
    kind: 'certificate_revoked', link: './campus.html#certificates',
    title_es: 'Se anuló un certificado', title_en: 'A certificate was revoked',
    body_es: `El certificado ${row.id} de «${row.course_title_es}» ya no es válido. Si tienes dudas, escríbenos.`, body_en: `Certificate ${row.id} for “${row.course_title_en}” is no longer valid. If you have questions, write to us.`
});

export const certificateRestored = (row) => ({
    kind: 'certificate_restored', link: './campus.html#certificates',
    title_es: 'Tu certificado vuelve a ser válido', title_en: 'Your certificate is valid again',
    body_es: `El certificado ${row.id} de «${row.course_title_es}» está vigente otra vez.`, body_en: `Certificate ${row.id} for “${row.course_title_en}” is valid once more.`
});

const creditsEs = (total) => (total === 1 ? '1 crédito' : `${total} créditos`);
const creditsEn = (total) => (total === 1 ? '1 credit' : `${total} credits`);

// `note`: lo que escribió administración; la persona ya lo ve en su historial de créditos.
export function credits(amount, note) {
    const total = Math.abs(amount);
    const [es, en] = [creditsEs(total), creditsEn(total)];
    return {
        kind: 'credits', link: './campus.html#credits',
        title_es: amount > 0 ? `Recibiste ${es}` : `Se ${total === 1 ? 'descontó' : 'descontaron'} ${es}`, title_en: amount > 0 ? `You received ${en}` : `${en} deducted`,
        body_es: note || 'Ajuste del equipo de Solara.', body_en: note || 'Adjustment by the Solara team.'
    };
}

export const referral = (amount) => ({
    kind: 'referral', link: './campus.html#credits',
    title_es: `Ganaste ${creditsEs(amount)}`, title_en: `You earned ${creditsEn(amount)}`,
    body_es: 'Una persona que invitaste hizo su primera compra.', body_en: 'Someone you invited made their first purchase.'
});

export const courseOpen = (course) => ({
    kind: 'course_open', link: lesson(course.id),
    title_es: `«${course.title_es}» ya abrió`, title_en: `“${course.title_en}” is now open`,
    body_es: 'Ya puedes ver sus clases.', body_en: 'You can watch its lessons now.'
});

export const courseDate = (course, launch) => ({
    kind: 'course_date', link: './campus.html#courses',
    title_es: `Cambió la fecha de «${course.title_es}»`, title_en: `New date for “${course.title_en}”`,
    body_es: `Ahora sus clases se abren el ${day(launch, 'es')}.`, body_en: `Its lessons now open on ${day(launch, 'en')}.`
});

export const courseAvailable = (course) => ({
    kind: 'course_available', link: `./campus.html#catalog/${course.id}`,
    title_es: `«${course.title_es}» ya se puede comprar`, title_en: `“${course.title_en}” is now on sale`,
    body_es: 'Nos pediste que te avisáramos.', body_en: 'You asked us to let you know.'
});

export function lessons(course, total, first) {
    return {
        kind: 'lessons', link: lesson(course.id, first),
        title_es: total === 1 ? `Clase nueva en «${course.title_es}»` : `${total} clases nuevas en «${course.title_es}»`,
        title_en: total === 1 ? `New lesson in “${course.title_en}”` : `${total} new lessons in “${course.title_en}”`,
        body_es: total === 1 ? 'Ya la puedes ver.' : 'Ya las puedes ver.', body_en: 'Ready to watch.'
    };
}

// ---------- Tareas de los cursos ----------
const work = (row) => `./campus.html#assignment/${row.id}`;

export const assignmentNew = (row) => ({
    kind: 'assignment', link: work(row),
    title_es: `Tarea nueva en «${row.course_title}»`, title_en: `New assignment in “${row.course_title_en}”`,
    body_es: row.title_es, body_en: row.title_en
});

export const assignmentDue = (row) => ({
    kind: 'assignment_due', link: work(row),
    title_es: `«${row.title_es}» vence mañana`, title_en: `“${row.title_en}” is due tomorrow`,
    body_es: 'Todavía no la entregas.', body_en: 'You have not submitted it yet.'
});

// `grade` es null en un cuestionario: el equipo lo leyó, pero no lleva nota.
export function assignmentGraded(row, { grade, feedback }) {
    const [es, en] = [[], []];
    if (grade !== null) { es.push(`Nota: ${grade} de 100.`); en.push(`Grade: ${grade} out of 100.`); }
    if (feedback) { es.push('El equipo te dejó un comentario.'); en.push('The team left you a comment.'); }
    return {
        kind: 'assignment_graded', link: work(row), title_es: grade === null ? `Leímos «${row.title_es}»` : `Calificamos «${row.title_es}»`, title_en: grade === null ? `We read “${row.title_en}”` : `“${row.title_en}” has been graded`,
        body_es: es.join(' ') || 'Gracias por tus respuestas.', body_en: en.join(' ') || 'Thank you for your answers.'
    };
}

export const assignmentReturned = (row) => ({
    kind: 'assignment_returned', link: work(row),
    title_es: `Te devolvimos «${row.title_es}» para corregir`, title_en: `“${row.title_en}” was returned for changes`,
    body_es: 'Lee el comentario del equipo, haz los cambios y entrégala de nuevo.', body_en: 'Read the team’s comment, make the changes and submit it again.'
});

export const reply = () => ({
    kind: 'reply', link: null,
    title_es: 'Respondimos tu mensaje', title_en: 'We replied to your message',
    body_es: 'Te escribimos por correo. Si no lo ves, revisa la carpeta de no deseados.', body_en: 'We sent you an e-mail. If you do not see it, check your spam folder.'
});

// Respuesta en el chat del campus, con el comienzo de lo que se escribió.
export function chat(body, host = CHAT_HOST) {
    const start = body.replace(/\s+/g, ' ').trim();
    const letters = [...start]; // por letras: cortar por unidades partiría un emoji
    const text = letters.length > 160 ? `${letters.slice(0, 159).join('').trimEnd()}…` : start;
    return { kind: 'chat', link: './campus.html#chat', title_es: `${host.name} te respondió en el chat`, title_en: `${host.name} replied in the chat`, body_es: text, body_en: text };
}

// La cambió administración desde el panel, no la persona.
export const passwordByTeam = () => ({
    kind: 'password', link: './campus.html#profile',
    title_es: 'El equipo de Solara cambió tu contraseña', title_en: 'The Solara team changed your password',
    body_es: 'Cámbiala por una tuya aquí, en tu perfil. Si no pediste el cambio, escríbenos.', body_en: 'Change it to one of your own here, in your profile. If you did not ask for this, write to us.'
});

export const password = () => ({
    kind: 'password', link: './campus.html#profile',
    title_es: 'Cambió tu contraseña', title_en: 'Your password was changed',
    body_es: 'Si no fuiste tú, elige otra con «¿Olvidaste tu contraseña?» y escríbenos.', body_en: 'If this was not you, choose a new one with “Forgot your password?” and write to us.'
});
