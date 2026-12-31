// Vistas de ajustes del sitio y registro de cambios.
import { esc, when, money, fileSize, dateText, plural } from '../core/format.js';
import { filterBar, filterDate, filterSelect, filterSummary, hasFilters, listUrl, moreFilters, searchLabel } from '../core/filters.js';
import { field, fieldGroup, select, check, head, empty, noMatches, pager, factRow, sections } from '../core/html.js';
import { tr, inLang, named, lang } from '../core/language.js';
import { folderLabel } from '../core/site-media.js';

// ---------- Ajustes ----------

// Partes de la página, con la clave que lleva «#/settings?section=…».
const SETTING_PARTS = [['pagos', tr('Pagos', 'Payments')], ['acceso', tr('Acceso a las clases', 'Lesson access')], ['contacto', tr('Contacto', 'Contact')], ['portada', tr('Portada', 'Home page')], ['creditos', tr('Créditos y referidos', 'Credits and referrals')], ['descuentos', tr('Descuentos', 'Discounts')]];
// Qué cambia en el sitio cada tema.
const effect = (text) => `<p class="adm-muted adm-small"><strong>${tr('En el sitio:', 'On the site:')}</strong> ${text}</p>`;

const saveButton = `<div class="adm-form-foot wide"><p class="adm-error" role="alert"></p><button class="adm-btn" type="submit">${tr('Guardar', 'Save')}</button></div>`;

// Ayuda de los campos en español: el inglés es el idioma principal del sitio.
const SAME_TEXT = tr('Si lo dejas vacío, se usa el texto en inglés.', 'If you leave it empty, the English text is used.');

// Créditos por tarea (ajuste `rewards`). Los valores predeterminados son los de server/src/models/Setting.js.
export const REWARD_DEFAULTS = { enabled: true, creditCents: 1, maxPercent: 50, profile: 50, lesson: 10, course: 200, streak: 100, review: 100, purchasePercent: 5, referrer: 500, referred: 500 };
const REWARD_FIELDS = [
    ['referrer', tr('Quien invita, cuando su amigo compra por primera vez', 'Referring a friend, when that friend makes a first purchase')], ['referred', tr('Amigo invitado, con su primera compra', 'Referred friend, with their first purchase')],
    ['profile', tr('Completar el perfil (una vez)', 'Completing the profile (once)')], ['lesson', tr('Cada clase terminada', 'Each finished lesson')], ['course', tr('Cada curso terminado', 'Each finished course')],
    ['streak', tr('Cada 7 días seguidos de estudio', 'Every 7 days of study in a row')], ['review', tr('Opinión de un curso terminado (una vez por curso)', 'Review of a finished course (once per course)')]
];

export function rewardsSection(value = {}) {
    const rewards = { ...REWARD_DEFAULTS, ...value };
    const number = (name, label, help, attrs = 'min="0" max="100000" step="1"') => field(name, label, rewards[name], { type: 'number', attrs, help });
    return `<section class="adm-card" id="rewards-settings" data-part="creditos"><h2>${tr('Créditos y referidos', 'Credits and referrals')}</h2>
        ${effect(tr('lo que cada estudiante gana al avanzar o invitar, el descuento que puede usar al pagar y el bloque «Invita y gana» de la portada.', 'what each student earns by making progress or referring friends, the discount they can use at checkout and the “Refer and earn” block on the home page.'))}
        <p class="adm-muted adm-small">${tr('Los créditos son descuentos en cursos de Solara: no se pueden pasar a otra persona ni cambiar por dinero. Se ganan con estas acciones y se usan al pagar, hasta el tope que elijas. El sitio revisa cada una y nunca la premia dos veces. Las tareas de los cursos no dan créditos.', 'Credits are discounts on Solara courses: they can’t be given to someone else or exchanged for money. Students earn them with these actions and use them at checkout, up to the limit you choose. The site checks each one and never rewards it twice. Course assignments don’t earn credits.')}</p>
        <form data-key="rewards" class="adm-form" novalidate>
            <div class="wide">${check('enabled', tr('Programa activo: se ganan y se usan créditos, y la portada muestra «Invita y gana»', 'Program on: credits can be earned and used, and the home page shows “Refer and earn”'), rewards.enabled)}</div>
            ${number('creditCents', tr('Valor de 1 crédito al pagar (centavos de dólar)', 'Value of 1 credit at checkout (US cents)'), tr('Con 1, 100 créditos = $1 USD.', 'With 1, 100 credits = $1 USD.'), 'min="1" max="100" step="1"')}
            ${number('maxPercent', tr('Parte máxima de un pedido que se paga con créditos (%)', 'Largest share of an order that credits can cover (%)'), tr('Con 50, un curso de $40 USD se puede pagar hasta $20 USD con créditos.', 'With 50, credits can pay for up to $20 USD of a $40 USD course.'), 'min="0" max="100" step="1"')}
            ${number('purchasePercent', tr('Parte de cada compra que vuelve en créditos (%)', 'Part of each purchase given back as credits (%)'), tr('Se calcula sobre lo pagado, sin contar los créditos usados. Con 0 no se devuelve nada.', 'Based on the amount paid, not counting the credits used. With 0, nothing is given back.'), 'min="0" max="50" step="1"')}
            <fieldset class="adm-group wide"><legend>${tr('Créditos por cada acción', 'Credits for each action')}</legend><div class="adm-pricelist">${REWARD_FIELDS.map(([name, label]) => number(name, label, '')).join('')}</div></fieldset>
            ${saveButton}</form></section>`;
}

// PayPal se queda apagado a propósito hasta cargar las claves reales de la cuenta de la escuela: no es una falla. Se dice
// con calma y con los pasos que faltan. `missing` (lo que falta en el servidor): client, secret, live (las
// claves cargadas son de prueba) y webhook.
const PAYPAL_KEYS = { client: tr('el identificador de la app (Client ID)', 'the app’s Client ID'), secret: tr('la clave secreta (Secret)', 'the secret key (Secret)'), webhook: tr('el número del aviso automático (Webhook ID)', 'the automatic notice number (Webhook ID)') };
const sentence = (items) => tr(items.join(', ').replace(/, ([^,]*)$/, ' y $1'), new Intl.ListFormat('en-US').format(items));

export function paymentsSection(paypal, demoPayments) {
    const missing = paypal.missing ?? (paypal.enabled ? [] : ['client', 'secret', 'webhook']);
    const keys = Object.keys(PAYPAL_KEYS).filter((key) => missing.includes(key)).map((key) => PAYPAL_KEYS[key]);
    const account = missing.includes('client') || missing.includes('secret');
    const steps = [
        missing.includes('live') ? tr('Cambiar las claves de prueba por las de la cuenta real: pídeselo a quien da soporte técnico.', 'Replace the test keys with the real account’s keys: ask your technical support person.') : '',
        keys.length ? `${account ? tr('Cargar las claves reales de la cuenta de PayPal Business', 'Add the PayPal Business account’s live keys') : tr('Conectar el aviso automático de PayPal', 'Connect PayPal’s automatic notices')}: ${tr('pídeselo a quien da soporte técnico.', 'ask your technical support person.')}` : ''
    ].filter(Boolean);
    // Los pasos con el comando, para quien los hace.
    const technical = steps.length ? `<details class="adm-optional"><summary>${tr('Para soporte técnico', 'For technical support')}</summary><p>${tr('En la computadora del proyecto:', 'On the project’s computer:')} <code class="adm-code">npm.cmd run server:paypal-keys</code>.${missing.includes('live') ? tr(' Las claves cargadas son de prueba: van las de la cuenta real (Live).', ' The keys in place are test keys: use the real account’s (Live) keys.') : ''}${keys.length ? tr(` Falta ${sentence(keys)}.`, ` Still missing: ${sentence(keys)}.`) : ''}</p><p>${tr('Quedan como secretos del servidor, nunca en el panel ni en el código. El detalle está en server/README.md.', 'They are kept as server secrets, never in the panel or in the code. The details are in server/README.md.')}</p></details>` : '';
    const webhook = paypal.webhook ? `<span class="adm-badge ok">${tr('Configurado', 'Set up')}</span>` : `<span class="adm-badge${paypal.enabled ? ' warn' : ''}">${paypal.enabled ? tr('Sin configurar', 'Not set up') : tr('Pendiente', 'Pending')}</span>`;
    return `<section class="adm-card" id="payments" data-part="pagos"><h2>${tr('Pagos', 'Payments')}</h2>
            ${effect(tr('si la gente puede pagar un curso con dinero.', 'whether people can pay for a course with money.'))}<ul class="adm-list">
            <li><span>PayPal</span>${paypal.enabled ? `<span class="adm-badge ok">${tr('Conectado', 'Connected')} · ${paypal.env === 'live' ? tr('pagos reales', 'real payments') : tr('modo de pruebas', 'test mode')}</span>` : `<span class="adm-badge">${tr('Apagado', 'Off')}</span>`}</li>
            <li><span>${tr('Aviso automático de PayPal', 'PayPal automatic notices')}</span>${webhook}</li>
            <li><span>${tr('Pagos de demostración', 'Demo payments')}</span>${demoPayments ? `<span class="adm-badge bad">${tr('Activos: desactivar antes de abrir', 'On: turn off before opening')}</span>` : `<span class="adm-badge ok">${tr('Desactivados', 'Off')}</span>`}</li></ul>
            ${paypal.enabled ? '' : `<p>${tr('PayPal está apagado a propósito hasta conectar la cuenta de PayPal Business de la escuela con sus claves reales. No es una falla: los pedidos gratis, las becas y los accesos que das en «Personas» funcionan igual.', 'PayPal is off on purpose until the school’s PayPal Business account is connected with its live keys. Nothing is broken: free orders, scholarships and the access you give in “People” all work as usual.')}</p>`}
            ${steps.length ? `<h3>${paypal.enabled ? tr('Lo que falta', 'What’s missing') : tr('Para encenderlo', 'To turn it on')}</h3><ol class="adm-steps">${steps.map((step) => `<li>${step}</li>`).join('')}${paypal.enabled ? '' : `<li>${tr('Listo: los pagos se activan solos y aquí dirá «Conectado».', 'Done: payments turn on by themselves and this will say “Connected”.')}</li>`}</ol>` : ''}
            ${technical}<p class="adm-muted adm-small">${tr('Por seguridad, las claves de PayPal no se escriben ni se ven en el panel.', 'For security, PayPal keys are never typed or shown in the panel.')}</p></section>`;
}

// `demo`: versión de demostración, donde los cambios no llegan al sitio.
export function settingsPage({ settings, paypal, demoPayments, paths, demo = false }) {
    const { access, contactInfo: contact, salesPage: sales, discountContactEmail } = settings;
    const rewards = { ...REWARD_DEFAULTS, ...settings.rewards };
    const preview = Number(access.freePreviewLessons) || 0;
    const missing = [['email', tr('Correo', 'Email address')], ['phone', tr('Teléfono', 'Phone')], ['whatsapp', 'WhatsApp'], ['instagram', 'Instagram'], ['facebook', 'Facebook'], ['tiktok', 'TikTok'], ['linkedin', 'LinkedIn']].filter(([key]) => !contact[key]).map(([, name]) => name);
    const go = (key, text) => `<a href="#/settings?section=${key}" data-goto="${key}">${text}</a>`;
    // Cómo está cada cosa hoy: lo apagado se dice sin alarma y lleva a su tema.
    const facts = [
        [tr('Pagos con PayPal', 'PayPal payments'), go('pagos', paypal.enabled ? paypal.env === 'live' ? tr('Encendidos', 'On') : tr('En pruebas', 'Testing') : tr('Apagados', 'Off'))],
        [tr('Vista previa', 'Preview'), go('acceso', preview ? `${plural(preview, ...tr(['clase gratis', 'clases gratis'], ['free lesson', 'free lessons']))} ${tr('por curso', 'per course')}` : tr('Sin clases gratis', 'No free lessons'))],
        [tr('Créditos y referidos', 'Credits and referrals'), go('creditos', rewards.enabled ? tr('Encendidos', 'On') : tr('Apagados', 'Off'))],
        [tr('No sale en el pie', 'Missing from the footer'), go('contacto', missing.length ? sentence(missing) : tr('Nada: está completo', 'Nothing: it’s complete'))]
    ];
    const soft = (text) => `<span class="adm-count-soft">${text}</span>`;
    const marks = { pagos: paypal.enabled ? '' : soft(tr('Apagado', 'Off')), creditos: rewards.enabled ? '' : soft(tr('Apagado', 'Off')), contacto: contact.email ? '' : `<span class="adm-index-warn"></span><span class="sr-only">${tr('Falta el correo', 'The email address is missing')}</span>` };
    return `${head(tr('Ajustes del sitio', 'Site settings'), demo ? tr('Demostración: lo que cambies aquí se guarda en este navegador y no se ve en el sitio.', 'Demo: what you change here is saved in this browser and doesn’t show on the site.') : tr('Lo que cambies aquí se ve en el sitio en menos de un minuto.', 'What you change here shows on the site in less than a minute.'))}
        ${factRow(facts)}
        ${sections(tr('Temas de los ajustes', 'Settings topics'), '#/settings', SETTING_PARTS.map(([key, name]) => [key, name, marks[key]]), `${paymentsSection(paypal, demoPayments)}
        <section class="adm-card" data-part="acceso"><h2>${tr('Acceso a las clases', 'Lesson access')}</h2>${effect(tr('cuántas clases de cada curso se pueden ver sin comprarlo.', 'how many lessons of each course people can watch without buying it.'))}<form data-key="access" class="adm-form is-one" novalidate>
            ${field('freePreviewLessons', tr('Clases de vista previa por curso', 'Preview lessons per course'), access.freePreviewLessons, { type: 'number', attrs: 'min="0" max="50" step="1"', help: tr('Las primeras N clases de cada curso publicado se ven gratis. Con 0, todo queda bloqueado hasta pagar.', 'The first N lessons of each published course are free to watch. With 0, everything is locked until they pay.') })}
            ${saveButton}</form></section>
        <section class="adm-card" data-part="contacto"><h2>${tr('Contacto (pie de página)', 'Contact (footer)')}</h2>${effect(tr('los datos que salen al final de todas las páginas. Lo que dejes vacío no se muestra.', 'the details at the bottom of every page. Anything you leave empty isn’t shown.'))}<form data-key="contactInfo" class="adm-form" novalidate>
            ${fieldGroup(tr('Para escribir o llamar', 'To write or call'), `${field('email', tr('Correo', 'Email address'), contact.email ?? '', { type: 'email' })}${field('phone', tr('Teléfono', 'Phone'), contact.phone ?? '', { attrs: 'maxlength="40" inputmode="tel"', help: tr('Con código de país, por ejemplo +506 2222 2222.', 'With the country code, for example +506 2222 2222.') })}
            ${field('whatsapp', 'WhatsApp', contact.whatsapp ?? '', { attrs: 'maxlength="40" inputmode="tel"', help: tr('Con código de país, como el teléfono.', 'With the country code, like the phone.') })}`)}
            ${fieldGroup(tr('Redes', 'Social media'), `${field('instagram', 'Instagram', contact.instagram ?? '', { type: 'url', attrs: 'maxlength="200"', help: tr('Dirección completa, por ejemplo https://www.instagram.com/solarafieldschool. Vacío: el pie no muestra el ícono.', 'Full address, for example https://www.instagram.com/solarafieldschool. Empty: the footer doesn’t show the icon.') })}${field('facebook', 'Facebook', contact.facebook ?? '', { type: 'url', attrs: 'maxlength="200"', help: tr('Dirección completa, por ejemplo https://www.facebook.com/solarafieldschool. Vacío: el pie no muestra el ícono.', 'Full address, for example https://www.facebook.com/solarafieldschool. Empty: the footer doesn’t show the icon.') })}${field('tiktok', 'TikTok', contact.tiktok ?? '', { type: 'url', attrs: 'maxlength="200"', help: tr('Dirección completa, por ejemplo https://www.tiktok.com/@solarafieldschool.', 'Full address, for example https://www.tiktok.com/@solarafieldschool.') })}${field('linkedin', 'LinkedIn', contact.linkedin ?? '', { type: 'url', attrs: 'maxlength="200"', help: tr('Dirección completa, por ejemplo https://www.linkedin.com/company/solarafieldschool.', 'Full address, for example https://www.linkedin.com/company/solarafieldschool.') })}`)}
            ${fieldGroup(tr('Lugar y horario', 'Place and hours'), `${field('location_en', tr('Ubicación (inglés)', 'Location (English)'), contact.location?.[1] ?? '')}${field('location_es', tr('Ubicación (español)', 'Location (Spanish)'), contact.location?.[0] ?? '', { help: SAME_TEXT })}
            ${field('hours_en', tr('Horario (inglés)', 'Hours (English)'), contact.hours?.[1] ?? '')}${field('hours_es', tr('Horario (español)', 'Hours (Spanish)'), contact.hours?.[0] ?? '', { help: SAME_TEXT })}`, '', true)}
            ${saveButton}</form></section>
        <section class="adm-card" data-part="portada"><h2>${tr('Portada', 'Home page')}</h2>${effect(tr('cuántos cursos cortos se anuncian al inicio de la portada: son los de la ruta que elijas.', 'how many short courses the top of the home page announces: the ones in the path you choose.'))}<form data-key="salesPage" class="adm-form" novalidate>
            ${select('path', tr('Ruta que se presenta', 'Featured path'), paths.map((path) => [path.id, `${inLang(path)}${path.courses ? ` (${plural(path.courses.length, ...tr(['curso', 'cursos'], ['course', 'courses']))})` : ''}`]), sales.path, { help: pathNow(paths.find((path) => path.id === sales.path)) })}
            <details class="adm-optional wide"><summary>${tr('Para más adelante', 'For later')} <small class="adm-muted">${tr('Video, estudiantes, calificación, opiniones y garantía. Hoy no se ven en el sitio.', 'Video, students, rating, reviews and guarantee. They don’t show on the site today.')}</small></summary><div class="adm-form">
            <div class="adm-note wide" id="sales-page-note"><h3>${tr('Todavía no se muestran en el sitio', 'Not shown on the site yet')}</h3><p class="adm-muted adm-small">${tr('Puedes dejar listos estos datos, pero por ahora la portada no los usa: el video, los estudiantes, la calificación, las opiniones y los días de garantía se guardan y no se ven en ninguna página.', 'You can get these details ready, but the home page doesn’t use them for now: the video, students, rating, reviews and guarantee days are saved and don’t show on any page.')}</p></div>
            ${field('introVideo', tr('Video de presentación («¿Qué es Solara?»)', 'Introduction video (“What is Solara?”)'), sales.introVideo ?? '', { wide: true, help: tr('Déjalo vacío mientras no esté listo. Cuando lo tengas, pide a quien da soporte técnico que lo suba y escribe aquí la dirección que te dé, por ejemplo ./media/presentacion.mp4.', 'Leave it empty until it’s ready. When you have it, ask your technical support person to upload it and type the address they give you here, for example ./media/presentacion.mp4.') })}
            <div class="adm-four wide">${field('students', tr('Estudiantes', 'Students'), sales.students?.value ?? 0, { type: 'number', attrs: 'min="0" step="1"' })}${field('rating', tr('Calificación (0 a 5)', 'Rating (0 to 5)'), sales.rating?.value ?? 0, { type: 'number', attrs: 'min="0" max="5" step="0.1"' })}
            ${field('reviews', tr('Cantidad de opiniones', 'Number of reviews'), sales.rating?.reviews ?? 0, { type: 'number', attrs: 'min="0" step="1"' })}${field('guarantee', tr('Días de garantía', 'Guarantee days'), sales.guarantee?.days ?? 0, { type: 'number', attrs: 'min="0" max="365" step="1"' })}</div>
            <div class="wide">${check('demo', tr('Estas cifras son de ejemplo', 'These figures are examples'), sales.students?.demo || sales.rating?.demo || sales.guarantee?.demo)}<small class="adm-muted">${tr('Desmárcalo solo cuando las cifras sean reales.', 'Uncheck it only when the figures are real.')}</small></div>
            </div></details>
            ${saveButton}</form></section>
        ${rewardsSection(settings.rewards)}
        <section class="adm-card" data-part="descuentos"><h2>${tr('Descuentos', 'Discounts')}</h2>${effect(tr('el correo que se ofrece si un código no funciona al pagar.', 'the email address offered when a code doesn’t work at checkout.'))}<form data-key="discountContactEmail" class="adm-form is-one" novalidate>
            ${field('email', tr('Correo para ayudar con un código', 'Email address for help with a code'), discountContactEmail ?? '', { type: 'email', help: tr('Se muestra en la página de pago cuando un código no funciona. Vacío = no se muestra.', 'It’s shown on the checkout page when a code doesn’t work. Empty = not shown.') })}
            ${saveButton}</form></section>`)}`;
}

const pathNow = (path) => (path?.courses ? tr(`Ahora la portada dice «${path.courses.length} cursos cortos». Los textos, las preguntas y los testimonios se cambian en «Textos del sitio».`, `The home page now says “${path.courses.length} short courses”. Texts, questions and testimonials are changed in “Site texts”.`) : '');

// ---------- Registro ----------

export const ACTIONS = {
    'course.create': tr('Creó el curso', 'Created the course'), 'course.update': tr('Editó el curso', 'Edited the course'), 'course.delete': tr('Borró el curso', 'Deleted the course'), 'lesson.create': tr('Agregó la clase', 'Added a lesson to'), 'lesson.update': tr('Editó la clase', 'Edited the lesson'),
    'course.duplicate': tr('Duplicó un curso:', 'Duplicated a course:'), 'lesson.duplicate': tr('Duplicó una clase de', 'Duplicated a lesson in'), 'lesson.delete': tr('Borró la clase', 'Deleted a lesson from'), 'lesson.reorder': tr('Reordenó las clases de', 'Reordered the lessons in'), 'lesson.file': tr('Adjuntó a una clase el archivo', 'Attached a file to'), 'lesson.file.remove': tr('Quitó de una clase el archivo', 'Removed a file from'),
    'lesson.captions': tr('Guardó los subtítulos de la clase', 'Saved the subtitles of a lesson in'), 'lesson.captions.remove': tr('Quitó los subtítulos de la clase', 'Removed the subtitles of a lesson in'), 'lesson.question.create': tr('Agregó la pregunta de práctica', 'Added a practice question to'),
    'lesson.question.update': tr('Editó la pregunta de práctica', 'Edited a practice question in'), 'lesson.question.delete': tr('Quitó la pregunta de práctica', 'Removed a practice question from'), 'lesson.question.reorder': tr('Reordenó las preguntas de práctica de', 'Reordered the practice questions in'),
    'media.image': tr('Subió la imagen', 'Uploaded the image'), 'media.logo': tr('Subió el logo', 'Uploaded the logo'), 'media.video': tr('Subió un video a', 'Uploaded a video to'), 'media.video.remove': tr('Quitó un video de', 'Removed a video from'), 'media.import': tr('Trajo al panel los archivos del', 'Brought files into the panel from'),
    'media.delete': tr('Borró el archivo', 'Deleted the file'), 'media.restore': tr('Volvió a la versión original de', 'Restored the original version of'), 'media.folder': tr('Cambió de carpeta', 'Changed the folder of'), 'media.folder.create': tr('Creó la carpeta', 'Created the folder'), 'media.folder.delete': tr('Borró la carpeta', 'Deleted the folder'), 'school.create': tr('Creó la escuela', 'Created the school'), 'school.update': tr('Editó la escuela', 'Edited the school'), 'school.delete': tr('Borró la escuela', 'Deleted the school'), 'path.create': tr('Creó la ruta', 'Created the path'),
    'path.update': tr('Editó la ruta', 'Edited the path'), 'path.delete': tr('Borró la ruta', 'Deleted the path'), 'post.create': tr('Escribió el artículo', 'Wrote the post'), 'post.update': tr('Editó el artículo', 'Edited the post'), 'post.duplicate': tr('Duplicó un artículo:', 'Duplicated a post:'), 'post.delete': tr('Borró el artículo', 'Deleted the post'), 'coupon.create': tr('Creó el cupón', 'Created the coupon'), 'coupon.update': tr('Editó el cupón', 'Edited the coupon'), 'coupon.delete': tr('Borró el cupón', 'Deleted the coupon'), 'coupon.disable': tr('Desactivó el cupón', 'Deactivated the coupon'),
    'organization.create': tr('Creó la organización', 'Created the organization'), 'organization.update': tr('Editó la organización', 'Edited the organization'), 'organization.disable': tr('Desactivó la organización', 'Deactivated the organization'), 'organization.delete': tr('Borró la organización', 'Deleted the organization'),
    'organization.consent_ask': tr('Pidió el permiso de su familia para', 'Asked for their family’s permission for'), 'organization.consent_send': tr('Volvió a enviar un permiso de', 'Sent a permission again for'), 'organization.consent_sign': tr('La familia firmó un permiso de', 'The family signed a permission for'), 'organization.consent_decline': tr('La familia no dio un permiso de', 'The family declined a permission for'), 'organization.consent_withdraw': tr('La familia retiró un permiso de', 'The family withdrew a permission for'), 'organization.consent_approve': tr('Aprobó un permiso de', 'Approved a permission for'), 'organization.consent_reject': tr('No aprobó un permiso de', 'Didn’t approve a permission for'),
    'organization.manual': tr('Subió un manual para', 'Uploaded a handbook for'), 'organization.manual_publish': tr('Cambió cuándo se publica un manual de', 'Changed when a handbook goes live for'), 'organization.manual_delete': tr('Borró un manual de', 'Deleted a handbook from'),
    'organization.case': tr('Escribió una consulta desde', 'Wrote a question from'), 'organization.case_accept': tr('Confirmó un trabajo a la medida para', 'Confirmed custom work for'), 'organization.case_decline': tr('No confirmó un trabajo a la medida para', 'Turned down custom work for'), 'organization.case_close': tr('Dio por resuelta una consulta de', 'Closed a question from'), 'organization.case_reply': tr('Respondió una consulta de', 'Answered a question from'), 'organization.support': tr('Cambió el tiempo de consultas de', 'Changed the advice time for'), 'organization.task': tr('Agregó algo al calendario del equipo de', 'Added something to the team calendar of'), 'organization.task_update': tr('Cambió algo en el calendario del equipo de', 'Changed something on the team calendar of'), 'organization.task_check': tr('Marcó algo comprobado en persona en', 'Checked something in person at'), 'organization.task_delete': tr('Borró algo del calendario del equipo de', 'Deleted something from the team calendar of'), 'organization.extend': tr('Cambió la fecha límite de una persona en', 'Changed one person’s due date in'), 'organization.answer': tr('Respondió un pedido de ayuda en', 'Answered a request for help in'), 'organization.note': tr('Escribió un aviso al equipo de', 'Posted a notice to the team of'), 'organization.note_delete': tr('Borró un aviso del equipo de', 'Deleted a team notice of'), 'organization.remind': tr('Recordó la formación al equipo de', 'Sent a training reminder to the team of'),
    'organization.lessons': tr('Puso fechas a las clases en', 'Set lesson dates in'), 'organization.assign': tr('Asignó un curso en', 'Assigned a course in'), 'organization.invite': tr('Invitó a personas a', 'Invited people to'), 'organization.member': tr('Cambió el permiso de una persona en', 'Changed someone’s permission in'), 'organization.remove': tr('Sacó a una persona de', 'Removed someone from'), 'organization.link': tr('Cambió el enlace de invitación de', 'Changed the invitation link of'),
    'agreement.create': tr('Creó el convenio', 'Created the agreement'), 'agreement.update': tr('Editó el convenio', 'Edited the agreement'), 'agreement.disable': tr('Desactivó el convenio', 'Deactivated the agreement'), 'agreement.delete': tr('Borró el convenio', 'Deleted the agreement'),
    'certificate.revoke': tr('Anuló el certificado', 'Revoked the certificate of'), 'certificate.restore': tr('Volvió a validar el certificado', 'Restored the certificate of'), 'lead.update': tr('Cambió la marca de avisado del interesado', 'Changed the “notified” mark for'), 'lead.delete': tr('Borró al interesado', 'Deleted from the waitlist'),
    'newsletter.send': tr('Escribió a los suscritos', 'Wrote to subscribers'), 'newsletter.cancel': tr('Detuvo el envío del boletín', 'Stopped the newsletter mailing'), 'newsletter.auto': tr('Cambió el aviso automático de artículos', 'Changed the automatic article email'),
    'subscriber.update': tr('Cambió la suscripción al boletín de', 'Changed the newsletter subscription of'), 'subscriber.delete': tr('Borró del boletín a', 'Deleted from the newsletter'), 'syllabus.delete': tr('Borró un programa pedido por', 'Deleted the syllabus request from'),
    'person.note': tr('Dejó una nota sobre', 'Added a team note about'), 'person.unnote': tr('Borró una nota sobre', 'Deleted a team note about'),
    'user.create': tr('Creó la cuenta', 'Created the account of'), 'user.update': tr('Editó la cuenta', 'Edited the account of'), 'user.delete': tr('Borró la cuenta', 'Deleted the account of'), 'user.sessions.revoke': tr('Cerró las sesiones de', 'Ended the sessions of'), 'user.password': tr('Cambió la contraseña de', 'Changed the password of'), 'user.reset_link': tr('Generó un enlace de contraseña para', 'Created a password link for'),
    'enrollment.grant': tr('Dio acceso a', 'Gave course access to'), 'enrollment.revoke': tr('Quitó acceso a', 'Removed course access from'), 'order.refund': tr('Reembolsó el pedido', 'Refunded the order'), 'feedback.update': tr('Actualizó el mensaje', 'Updated the message from'), 'feedback.delete': tr('Borró el mensaje', 'Deleted the message from'), 'feedback.escalate': tr('Pasó a la administración el mensaje', 'Asked an administrator to handle the message from'), 'feedback.release': tr('Quitó de la administración el mensaje', 'Took administrators off the message from'),
    'notification.send': tr('Envió la notificación', 'Sent the notification'), 'notification.withdraw': tr('Retiró la notificación', 'Withdrew the notification'), 'notification.schedule': tr('Programó la notificación', 'Scheduled the notification'), 'notification.reschedule': tr('Cambió la fecha de la notificación', 'Changed the date of the notification'), 'notification.unschedule': tr('Canceló la notificación programada', 'Canceled the scheduled notification'),
    'call.confirm': tr('Confirmó la llamada con', 'Confirmed the call with'), 'call.propose': tr('Propuso una llamada a', 'Suggested a call to'), 'call.update': tr('Cambió la llamada con', 'Changed the call with'), 'call.cancel': tr('Canceló la llamada con', 'Canceled the call with'),
    'call.done': tr('Marcó como hecha la llamada con', 'Marked as done the call with'), 'call.missed': tr('Marcó que no se hizo la llamada con', 'Marked as not held the call with'), 'call.hours': tr('Cambió el horario de llamadas', 'Changed the call hours'),
    'chat.close': tr('Cerró el chat con', 'Closed the chat with'), 'chat.reopen': tr('Reabrió el chat con', 'Reopened the chat with'), 'chat.assign': tr('Empezó a atender el chat con', 'Started handling the chat with'), 'chat.release': tr('Dejó de atender el chat con', 'Stopped handling the chat with'), 'template.update': tr('Editó la respuesta guardada', 'Edited the saved reply'), 'template.delete': tr('Borró la respuesta guardada', 'Deleted the saved reply'),
    'assignment.create': tr('Creó la tarea', 'Created the assignment'), 'assignment.update': tr('Editó la tarea', 'Edited the assignment'), 'assignment.publish': tr('Publicó la tarea', 'Published the assignment'), 'assignment.unpublish': tr('Pasó a borrador la tarea', 'Moved back to draft the assignment'),
    'assignment.archive': tr('Archivó la tarea', 'Archived the assignment'), 'assignment.duplicate': tr('Duplicó la tarea', 'Duplicated the assignment'), 'assignment.delete': tr('Borró la tarea', 'Deleted the assignment'), 'assignment.reorder': tr('Reordenó las tareas de', 'Reordered the assignments in'),
    'submission.grade': tr('Calificó la entrega de', 'Graded the submission from'), 'submission.return': tr('Devolvió para corregir la entrega de', 'Returned for changes the submission from'),
    'source.create': tr('Guardó en la biblioteca la fuente', 'Saved to the library the source'), 'source.update': tr('Editó la fuente', 'Edited the source'), 'source.delete': tr('Borró la fuente', 'Deleted the source'), 'post.performance': tr('Cargó los datos de Google de', 'Loaded the Google data for'),
    'prospect.create': tr('Empezó el seguimiento de', 'Started following up with'), 'prospect.update': tr('Cambió el seguimiento de', 'Updated the follow-up with'), 'prospect.delete': tr('Quitó del seguimiento a', 'Stopped following up with'), 'goal.save': tr('Escribió las metas de ingresos de', 'Set the income goals for'),
    'task.create': tr('Creó el pendiente', 'Created the to-do'), 'task.update': tr('Editó el pendiente', 'Edited the to-do'), 'task.done': tr('Marcó como hecho el pendiente', 'Finished the to-do'), 'task.reopen': tr('Volvió a abrir el pendiente', 'Reopened the to-do'), 'task.delete': tr('Borró el pendiente', 'Deleted the to-do'),
    'course.note': tr('Dejó una nota en el curso', 'Added a team note to the course'), 'course.unnote': tr('Borró una nota del curso', 'Deleted a team note from the course'), 'post.note': tr('Dejó una nota en el artículo', 'Added a team note to the post'), 'post.unnote': tr('Borró una nota del artículo', 'Deleted a team note from the post'),
    'chat.note': tr('Dejó una nota en el chat con', 'Added a team note to the chat with'), 'chat.unnote': tr('Borró una nota del chat con', 'Deleted a team note from the chat with'), 'feedback.note': tr('Dejó una nota en el mensaje de', 'Added a team note to the message from'), 'feedback.unnote': tr('Borró una nota del mensaje de', 'Deleted a team note from the message from'),
    'feedback.return': tr('Devolvió al equipo el mensaje', 'Handed back to the team the message from'), 'chat.escalate': tr('Pasó a la administración el chat con', 'Passed to administrators the chat with'), 'chat.return': tr('Devolvió al equipo el chat con', 'Handed back to the team the chat with'), 'chat.retake': tr('Retomó de la administración el chat con', 'Took back from administrators the chat with'),
    'review.publish': tr('Publicó en la portada la opinión de', 'Published on the home page the review by'), 'review.hide': tr('Retiró de la portada la opinión de', 'Took off the home page the review by'),
    'mail.send': tr('Envió el correo', 'Sent an email to'), 'mail.delete': tr('Borró del historial el correo', 'Deleted the sent email'), 'settings.update': tr('Cambió el ajuste', 'Changed the setting'), 'credits.adjust': tr('Ajustó los créditos de', 'Adjusted the credits of'), export: tr('Exportó', 'Exported'), 'setup.admin': tr('Instaló el primer administrador', 'Set up the first administrator')
};

// En inglés varias frases terminan en de quién o de dónde es («Added a lesson to “Birds”»). Cuando solo se sabe el nombre de la
// cosa, o ninguno, se dicen así: «Added the lesson “Climate”», «Deleted a message». En español la frase es la misma.
const ALONE = tr({}, {
    'lesson.create': 'Added the lesson', 'lesson.delete': 'Deleted the lesson', 'lesson.file': 'Attached the file', 'lesson.file.remove': 'Removed the file', 'lesson.captions': 'Saved the subtitles of the lesson', 'lesson.captions.remove': 'Removed the subtitles of the lesson', 'lesson.question.create': 'Added the practice question', 'lesson.question.update': 'Edited the practice question', 'lesson.question.delete': 'Removed the practice question', 'certificate.revoke': 'Revoked the certificate', 'certificate.restore': 'Restored the certificate',
    'user.create': 'Created the account', 'user.update': 'Edited the account', 'user.delete': 'Deleted the account', 'user.password': 'Changed the password', 'mail.send': 'Sent the email', 'lead.delete': 'Deleted the waitlist entry', 'subscriber.update': 'Changed a newsletter subscription', 'subscriber.delete': 'Deleted a newsletter subscriber', 'syllabus.delete': 'Deleted a syllabus request', 'person.note': 'Added a team note about a person', 'person.unnote': 'Deleted a team note about a person',
    'submission.grade': 'Graded a submission for', 'submission.return': 'Returned for changes a submission for',
    'review.publish': 'Published a review on the home page', 'review.hide': 'Took a review off the home page',
    'feedback.update': 'Updated the message', 'feedback.delete': 'Deleted the message', 'feedback.escalate': 'Asked an administrator to handle the message', 'feedback.release': 'Took administrators off the message',
    'feedback.note': 'Added a team note to the message', 'feedback.unnote': 'Deleted a team note from the message', 'feedback.return': 'Handed back to the team the message'
});
// `current`: si se sabe el nombre de hoy (`target_name`), que es el que dice de quién o de dónde es.
export const actionText = (action, current = true) => (!current && ALONE[action]) || ACTIONS[action];

// Qué se cambió: primero su nombre, si quedó en el detalle, y en pequeño el identificador interno.
// `target_name`: su nombre de hoy, que pone el servidor si todavía existe. Lo que tiene ficha o lista propia lleva enlace.
const LINKS = {
    user: (id) => `#/people/${encodeURIComponent(id)}`, enrollment: (id) => `#/people/${encodeURIComponent(id)}`, credits: (id) => `#/people/${encodeURIComponent(id)}`, course: (id) => `#/courses/${encodeURIComponent(id)}`,
    chat: (id) => `#/chat/${encodeURIComponent(id)}`, call: (id) => `#/calls/${encodeURIComponent(id)}`, submission: (id) => `#/submissions/${encodeURIComponent(id)}`, assignment: (id) => `#/courses/-/assignments/${encodeURIComponent(id)}`, order: (id) => listUrl('pedidos', { q: id }), coupon: (id) => listUrl('cupones', { q: id }), agreement: (id, name) => listUrl('convenios', { q: name }), organization: (id, name) => listUrl('organizaciones', { q: name }), task: () => '#/tasks?view=team', post: (id) => `#/blog?edit=${encodeURIComponent(id)}`
};
export const EXPORT_NAMES = { users: tr('las personas', 'the list of people'), orders: tr('los pedidos', 'the orders'), enrollments: tr('los accesos', 'the course access list'), leads: tr('los interesados', 'the waitlist'), subscribers: tr('el boletín', 'the newsletter list'), sources: tr('las fuentes del blog', 'the blog sources'), surveys: tr('las encuestas de cursos', 'the course surveys'), prospects: tr('las instituciones interesadas', 'the interested institutions'), syllabus: tr('los programas pedidos', 'the syllabus requests'), feedback: tr('los mensajes', 'the messages'), students: tr('los estudiantes de un curso', 'the students of a course'), scholarships: tr('las becas usadas', 'the scholarships used'), submissions: tr('las entregas', 'the submissions'), income: tr('los ingresos (Excel)', 'the income report (Excel)') };
const SETTING_NAMES = { texts: tr('Textos del sitio', 'Site texts'), faq: tr('Preguntas frecuentes', 'Frequently asked questions'), testimonials: tr('Testimonios de la portada', 'Home page testimonials'), rewards: tr('Créditos y referidos', 'Credits and referrals'), access: tr('Acceso a las clases', 'Lesson access'), contactInfo: tr('Contacto', 'Contact'), discountContactEmail: tr('Correo de descuentos', 'Discount email address'), salesPage: tr('Portada', 'Home page') };

// Al cambiar varios a la vez, en lugar de un identificador queda guardada la cuenta, en español («3 personas», «2 archivos»).
const savedTarget = (action, target) => (action.startsWith('media.folder.') ? folderLabel(target) : tr(target, action === 'media.import' && target === 'sitio' ? 'the site' : /^(lead\.update|media\.folder)$/.test(action) ? String(target ?? '').replace(/^(\d+) (persona|archivo)s?$/, (all, total, what) => plural(total, ...(what === 'persona' ? ['person', 'people'] : ['file', 'files']))) : target));

const CODE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f-]+$/i;
function auditTarget({ action, target, detail, ...entry }) {
    const current = entry.target_name ? named(entry, 'target_name') : null;
    if (action === 'export') return `<strong>${esc(EXPORT_NAMES[target] ?? target ?? '')}</strong>`;
    let data = null;
    try { data = JSON.parse(detail); } catch { /* sin detalle */ }
    const name = action === 'settings.update' ? SETTING_NAMES[target] : current ?? ['title', 'institution', 'email', 'name', 'code'].map((key) => data?.[key]).find((value) => value && typeof value === 'string');
    const [area, verb] = action.split('.');
    // Sin nombre de hoy, lo que tenía ficha ya no existe: no se enlaza.
    const link = target && verb !== 'delete' && (current || ['order', 'coupon'].includes(area)) ? LINKS[area]?.(target, current) : '';
    const code = CODE.test(target ?? '');
    if (!name && code) return null;
    const strong = `<strong>${esc(name || savedTarget(action, target) || '')}</strong>`;
    return `${link ? `<a href="${esc(link)}">${strong}</a>` : strong}${name && name !== target && action !== 'settings.update' && !current && !code ? `<br><span class="adm-muted adm-small">${esc(target ?? '')}</span>` : ''}`;
}

// Lo mismo sin nombre: «Borró un mensaje», «Dio acceso a una cuenta».
const OWNERS = [[/^lesson\.file/, 'a lesson'], [/^(course|lesson|media\.video)/, 'a course'], [/^media\.import/, 'the site'], [/^media/, 'a file'], [/^(chat|call)/, 'a student'], [/^lead/, 'someone on the waitlist']];
function namelessEnglish(action) {
    const label = actionText(action, false) ?? 'Made a change';
    if (/ (to|from|of|for|with|in)$/.test(label)) return `${label} ${OWNERS.find(([area]) => area.test(action))?.[1] ?? 'a person'}`;
    return label.replace(/ the ((?:saved |sent |waitlist )?[a-z]+)$/, (all, thing) => ` ${'aeiou'.includes(thing[0]) ? 'an' : 'a'} ${thing}`);
}
export function namelessText(action) {
    if (lang() === 'en') return namelessEnglish(action);
    const label = ACTIONS[action] ?? 'Hizo un cambio';
    if (/ (a|de|para|con)$/.test(label)) return `${label} ${/^(course|lesson|media)/.test(action) ? 'un curso' : /^(chat|call)/.test(action) ? 'un estudiante' : 'una cuenta'}`;
    return label.replace(/ el (?=[^ ]+$)/, ' un ').replace(/ la (?=[^ ]+$)/, ' una ').replace(' el correo', ' un correo');
}
// Qué se hizo y sobre qué. Si de eso ya solo queda un código interno, no se muestra: va en el «title», por si hace falta.
export function auditPhrase(entry) {
    const target = auditTarget(entry);
    return target === null ? `<span title="${esc(entry.target)}">${esc(namelessText(entry.action))}</span>` : `${esc(actionText(entry.action, Boolean(entry.target_name)) ?? entry.action)} ${target}`;
}

// El detalle se guarda como datos ({"price_cents":4900}) y se lee como «Precio: $49 USD». Lo que no está en la lista
// sale con su nombre interno, para no ocultar nada.
const DETAIL_NAMES = {
    title: tr('Nombre', 'Name'), title_es: tr('Título', 'Title in Spanish'), title_en: tr('Título en inglés', 'Title'), status: tr('Estado', 'Status'), price_cents: tr('Precio', 'Price'), early_price_cents: tr('Precio Early Bird', 'Early Bird price'), launch_date: tr('Lanzamiento', 'Launch'), position: tr('Orden', 'Order'), level: tr('Nivel', 'Level'), image: tr('Imagen', 'Image'), topic: tr('Tema', 'Topic'), wave: tr('Ola', 'Wave'),
    email: tr('Correo', 'Email address'), full_name: tr('Nombre', 'Name'), first_name: tr('Nombre', 'First name'), last_name: tr('Apellidos', 'Last name'), role: tr('Permiso', 'Permission'), phone: tr('Teléfono', 'Phone'), country: tr('País', 'Country'), course: tr('Curso', 'Course'), courses: tr('Cursos', 'Courses'), source: tr('Origen', 'Source'), amount: tr('Cantidad', 'Amount'), note: tr('Nota', 'Note'), notified: tr('Avisado', 'Notified'), active: tr('Activo', 'Active'), code: tr('Código', 'Code'), kind: tr('Tipo', 'Type'), value: tr('Valor', 'Value'), audience: tr('Para quién', 'Audience'), people: tr('Personas', 'People'),
    label_es: tr('Texto', 'Text in Spanish'), max_uses: tr('Usos máximos', 'Maximum uses'), expires_at: tr('Vence', 'Expires'), institution: tr('Institución', 'Institution'), contact: tr('Contacto', 'Contact'), seats: tr('Cupos', 'Places'), notes: tr('Notas', 'Notes'), rows: tr('Filas', 'Rows'), from: tr('Desde', 'From'), to: tr('Hasta', 'To'), size: tr('Tamaño', 'Size'), folder: tr('Carpeta', 'Folder'), section: tr('Sección', 'Section'), moved: tr('Archivos movidos', 'Files moved'),
    plan: tr('Plan', 'Plan'), ends_at: tr('Termina', 'Ends'), people: tr('Personas', 'People'), since: tr('Desde', 'Since'), texts: tr('Textos cambiados', 'Texts changed'), imported: tr('Archivos', 'Files'), name: tr('Nombre', 'Name'), revoke: tr('Quitó el acceso', 'Access removed'), recordOnly: tr('Solo registro', 'Record only'), paypal: tr('Reembolso de PayPal', 'PayPal refund'), days: tr('Días', 'Days'), enabled: tr('Activo', 'On'), q: tr('Buscó', 'Searched for'), provider: tr('Medio', 'Method'), access: tr('Última visita', 'Last visit'), sort: tr('Orden', 'Order'), coupon: tr('Cupón', 'Coupon'), date: tr('Fecha usada', 'Date used'), state: tr('Avance', 'Progress'), marketing: tr('Acepta novedades', 'Opted in to news'), language: tr('Idioma', 'Language'), agreement: tr('Convenio', 'Agreement'), lessons: tr('Clases', 'Lessons'), reason: tr('Motivo', 'Reason'), received: tr('Recibido', 'Received'), location: tr('Lugar', 'Location'), hours: tr('Horario', 'Hours'), guarantee: tr('Garantía', 'Guarantee'),
    description_es: tr('Descripción', 'Description in Spanish'), description_en: tr('Descripción en inglés', 'Description'), final_assignment_id: tr('Evaluación final', 'Final assessment'), skills_es: tr('Competencias', 'Competencies in Spanish'), skills_en: tr('Competencias en inglés', 'Competencies'), audience_es: tr('Para quién es', 'Who it’s for, in Spanish'), audience_en: tr('Para quién es, en inglés', 'Who it’s for'), label_en: tr('Texto en inglés', 'Text'), profession: tr('Profesión', 'Profession'), education_level: tr('Estudios', 'Education'), marketing_opt_in: tr('Acepta novedades', 'Opted in to news'),
    minors: tr('Recibe a personas de 16 y 17 años', 'Accepts ages 16 and 17'), consent: tr('Permiso', 'Permission'),
    keys: tr('Archivos', 'Files'), type: tr('Tipo', 'Type'), sender: tr('Lo envió', 'Sent by'), user: tr('Persona', 'Person'), answered: tr('Respondidos', 'Answered'), escalated: tr('Para la administración', 'For administrators'), areas: tr('Partes del panel', 'Panel sections'), es: tr('Español', 'Spanish'), en: tr('Inglés', 'English'),
    whatsapp: 'WhatsApp', instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok', linkedin: 'LinkedIn', path: tr('Ruta', 'Path'), introVideo: tr('Video de presentación', 'Introduction video'), students: tr('Estudiantes', 'Students'), demo: tr('De ejemplo', 'Example'), rating: tr('Calificación', 'Rating'), reason: tr('Motivo', 'Reason'), due_on: tr('Para cuándo', 'Due date'), assignee: tr('Quién la hace', 'Who does it'), team_notes: tr('Notas del equipo', 'Team notes'), reviews: tr('Opiniones', 'Reviews'), freePreviewLessons: tr('Clases gratis por curso', 'Free lessons per course'),
    creditCents: tr('Valor de un crédito, en centavos', 'Value of one credit, in cents'), maxPercent: tr('Tope por pedido (%)', 'Limit per order (%)'), purchasePercent: tr('Parte de la compra que vuelve (%)', 'Part of the purchase given back (%)'), referrer: tr('Quien invita', 'Referring a friend'), referred: tr('Amigo invitado', 'Referred friend'), profile: tr('Completar el perfil', 'Completing the profile'), lesson: tr('Clase terminada', 'Finished lesson'), streak: tr('7 días seguidos', '7 days in a row'), review: tr('Opinión', 'Review')
};
const DETAIL_VALUES = { published: tr('Publicado', 'Published'), coming_soon: tr('Próximamente', 'Coming soon'), draft: tr('Borrador', 'Draft'), archived: tr('Archivado', 'Archived'), admin: tr('Administrador', 'Administrator'), editor: tr('Colaborador', 'Collaborator'), student: tr('Estudiante', 'Student'), new: tr('Nuevo', 'New'), read: tr('Leído', 'Read'), resolved: tr('Resuelto', 'Resolved'), percent: tr('Porcentaje', 'Percentage'), scholarship: tr('Beca', 'Scholarship'), active: tr('Activa', 'Active'), disabled: tr('Desactivada', 'Deactivated'), team: tr('Equipo', 'Team'), payment: tr('Un pago', 'A payment'), price: tr('Un precio', 'A price'), personal: tr('Datos personales', 'Personal data'), other: tr('Otra cosa', 'Something else'), paid: tr('Pagado', 'Paid'), pending: tr('Pendiente', 'Pending'), refunded: tr('Reembolsado', 'Refunded'), notified: tr('Avisado', 'Notified'), enrolled: tr('Ya tiene el curso', 'Already has the course'), not_started: tr('Sin empezar', 'Not started'), stalled: tr('Se detuvo', 'Stalled'), finished: tr('Terminó', 'Finished'), none: tr('Ninguno', 'None'), never: tr('Nunca', 'Never'), course: tr('Un curso', 'One course'), all: tr('Todos los estudiantes', 'All students'), user: tr('Una persona', 'One person'), notice: tr('Aviso', 'Notice'), news: tr('Novedad', 'News'), answer: tr('Respuesta', 'Reply'), reply: tr('Respuesta', 'Reply'), other: tr('Otros', 'Other'), yes: tr('Sí', 'Yes'), no: 'No', open: tr('Por atender', 'To handle'), leads: tr('Interesados', 'Waitlist'), es: tr('Español', 'Spanish'), en: tr('Inglés', 'English'), purchase: tr('Compra', 'Purchase'), free: tr('Gratis', 'Free'), pregunta: tr('Pregunta', 'Question'), comentario: tr('Comentario', 'Comment'), queja: tr('Queja', 'Complaint'), ayuda: tr('Ayuda', 'Help') };
// Palabras en español que se guardan tal cual en el detalle: en español no hace falta cambiarlas.
const SAVED_WORDS = tr({}, { Inicial: 'Beginner', Intermedio: 'Intermediate', Avanzado: 'Advanced', 'datos personales': 'personal data', opinion: 'review', primaria: 'Primary school', secundaria: 'Secondary school', tecnico: 'Technical training', universitario: 'University degree', posgrado: 'Postgraduate', otro: 'Other' });
const SAVED_NOTES = tr({}, { cambiada: 'changed', borrada: 'deleted' });
// Datos de sí o no que la base de datos guarda como 1 o 0.
const FLAGS = ['active', 'minors', 'is_preview', 'marketing_opt_in'];
function detailValue(key, value) {
    if (value === null || value === '') return tr('vacío', 'empty');
    if (typeof value === 'boolean') return value ? tr('sí', 'yes') : 'no';
    if (FLAGS.includes(key) && (value === 0 || value === 1)) return value ? tr('sí', 'yes') : 'no';
    if (/_at$|_date$|^due_on$/.test(key) && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.length > 10 ? when(value) : dateText(value);
    // Una lista guardada como texto ('["aves"]') se lee como lista.
    if (typeof value === 'string' && /^\[.*\]$/.test(value)) { try { return detailValue(key, JSON.parse(value)); } catch { /* era un texto entre corchetes */ } }
    if (key === 'folder') return folderLabel(value);
    if (key.endsWith('_cents')) return money(Number(value) / 100);
    if (key === 'size') return fileSize(Number(value));
    if (Array.isArray(value)) return value.length ? value.map((item) => detailValue('', item)).join(', ') : tr('ninguno', 'none');
    if (typeof value === 'object') return `(${detailText(value)})`;
    return DETAIL_VALUES[value] ?? (key === 'note' ? SAVED_NOTES : SAVED_WORDS)[value] ?? String(value);
}
const detailText = (data) => Object.entries(data).map(([key, value]) => `${DETAIL_NAMES[key] ?? key}: ${detailValue(key, value)}`).join(' · ');
// Al crear, enviar o descargar, un dato vacío solo dice que no se llenó. Al editar, que alguien lo borró: ahí sí se muestra.
const FIRST_TIME = /\.(create|send|grant)$|^export$/;
// `known`: el nombre que ya se lee al lado (o su lista, en los dos idiomas); no se repite.
export function auditDetail(detail, known = null, action = '') {
    let data = null;
    try { data = JSON.parse(detail); } catch { /* cortado por largo: se muestra tal cual */ }
    if (typeof data === 'string') return data;
    if (!data || typeof data !== 'object') return detail ?? '';
    const shown = Array.isArray(data) ? { [tr('valores', 'values')]: data } : { ...data };
    // Los códigos internos de la clase y del archivo no le dicen nada a quien lee. (En los créditos, `lesson` es un número.)
    if (typeof shown.lesson === 'string') delete shown.lesson;
    delete shown.file;
    delete shown.key;
    if (FIRST_TIME.test(action)) for (const [key, value] of Object.entries(shown)) if (value === null || value === '') delete shown[key];
    for (const key of ['title', 'name', 'email']) if (shown[key] && [known].flat().includes(shown[key])) delete shown[key];
    return detailText(shown);
}

// Partes del panel por las que se filtra el registro: con qué empieza la acción de cada una (ver ACTIONS).
export const AUDIT_AREAS = [['', tr('Todo', 'All')], ['course,lesson', tr('Cursos y clases', 'Courses and lessons')], ['assignment,submission', tr('Tareas y entregas', 'Assignments and submissions')], ['school,path', tr('Escuelas y rutas', 'Schools and paths')], ['media', tr('Archivos', 'Files')], ['post', 'Blog'], ['user,enrollment,credits,certificate,setup', tr('Personas', 'People')], ['order,coupon', tr('Pedidos y cupones', 'Orders and coupons')], ['agreement', tr('Convenios', 'Agreements')], ['organization', tr('Organizaciones', 'Organizations')], ['lead,subscriber,syllabus,newsletter', tr('Interesados', 'Waitlist')], ['task', tr('Agenda del equipo', 'Team agenda')], ['chat,template', 'Chat'], ['call', tr('Llamadas', 'Calls')], ['feedback,review', tr('Mensajes', 'Messages')], ['mail', tr('Correos', 'Emails')], ['notification', tr('Notificaciones', 'Notifications')], ['settings', tr('Ajustes', 'Settings')], ['export', tr('Descargas', 'Downloads')]];

// Filtros del registro, con el nombre que llevan en la dirección. `auditQuery` los pasa a los del servidor.
export const AUDIT_FILTERS = ['q', 'area', 'persona', 'desde', 'hasta'];
export const auditQuery = (filters) => ({ q: filters.q, area: filters.area, user: filters.persona, from: filters.desde, to: filters.hasta });

// `user_label`: correo de quien hizo el cambio, si su cuenta ya se borró. Llega del servidor con «(cuenta borrada)».
export const authorLabel = (label) => tr(label, label?.replace(/ \(cuenta borrada\)$/, ' (deleted account)'));
export const auditPage = ({ data, filters: given = {} }) => {
    const filters = { q: '', area: '', persona: '', desde: '', hasta: '', ...given };
    const people = data.people ?? [];
    const more = `${filterDate('desde', tr('Desde', 'From'), filters.desde)}${filterDate('hasta', tr('Hasta', 'To'), filters.hasta)}<button class="adm-btn ghost sm" type="submit">${tr('Aplicar', 'Apply')}</button>`;
    return `${head(tr('Registro de cambios', 'Activity log'), tr('Quién cambió qué en el panel. No se puede editar ni borrar desde aquí.', 'Who changed what in the panel. It can’t be edited or deleted from here.'))}
    ${filterBar({ id: 'audit-search', label: tr('Buscar en el registro', 'Search the log'), hint: tr('Persona, nombre o detalle', 'Person, name or details'), q: filters.q, selects: filterSelect('area', tr('Sección', 'Section'), AUDIT_AREAS, filters.area) + filterSelect('persona', tr('Quién', 'Who'), [['', tr('Todo el equipo', 'The whole team')], ...people.map((row) => [row.id, row.name])], filters.persona), more: moreFilters(filters, ['desde', 'hasta'], more) })}
    ${filterSummary({ section: 'registro', filters, ...data, one: tr('cambio', 'change'), many: tr('cambios', 'changes'), labels: { q: searchLabel, area: (value) => AUDIT_AREAS.find(([key]) => key === value)?.[1], persona: (value) => `${tr('Lo hizo', 'Done by')} ${people.find((row) => row.id === value)?.name ?? tr('una cuenta borrada', 'a deleted account')}`, desde: (value) => `${tr('Desde', 'From')} ${dateText(value)}`, hasta: (value) => `${tr('Hasta', 'To')} ${dateText(value)}` } })}
    <div class="adm-table-wrap"><table class="adm-table stack"><thead><tr><th>${tr('Acción', 'Action')}</th><th>${tr('Persona', 'Person')}</th><th>${tr('Detalle', 'Details')}</th><th>${tr('Fecha', 'Date')}</th><th>IP</th></tr></thead><tbody>
    ${data.entries.length ? data.entries.map((entry) => `<tr><td class="is-main" data-label="${tr('Acción', 'Action')}">${auditPhrase(entry)}</td><td data-label="${tr('Persona', 'Person')}">${esc(entry.full_name ?? authorLabel(entry.user_label) ?? '—')}</td>
        <td data-label="${tr('Detalle', 'Details')}">${auditDetail(entry.detail, [entry.target_name, entry.target_name_en], entry.action) ? `<span class="adm-small adm-muted adm-clip" title="${esc(auditDetail(entry.detail, [entry.target_name, entry.target_name_en], entry.action).slice(0, 1000))}">${esc(auditDetail(entry.detail, [entry.target_name, entry.target_name_en], entry.action).slice(0, 300))}</span>` : '<span class="adm-muted adm-none">—</span>'}</td><td data-label="${tr('Fecha', 'Date')}"><span class="nowrap">${when(entry.at)}</span></td><td data-label="IP">${esc(entry.ip === 'demostración' ? tr('demostración', 'demo') : entry.ip ?? '')}</td></tr>`).join('') : hasFilters(filters) ? noMatches(5, '#/activity') : empty(tr('Sin cambios registrados.', 'No changes recorded.'), 5, { name: 'registro' })}
    </tbody></table></div>${pager(data, listUrl('registro', filters))}`;
};
