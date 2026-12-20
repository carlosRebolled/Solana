// Política de privacidad (privacidad.html) y condiciones de uso (condiciones.html).
// El texto está aquí y no en el HTML porque el cambio de idioma (data-en/data-es) reemplaza el texto
// completo de cada elemento y se llevaría los enlaces que hay dentro de los párrafos.
// Cada frase describe lo que el sitio hace de verdad (servidor en server/src y páginas en site/js).
// Lo que solo Solara puede decidir va con pending(): se ve marcado «Por confirmar» y, mientras quede
// alguno, la página muestra un aviso de borrador. Al completarlo, cambia UPDATED.
import { mailboxes as MAIL } from './data.js';
import { lang, onLanguage, tr } from './ui.js';

const UPDATED = '2026-12-19';

const pending = (es, en) => `<mark class="legal-pending"><strong>${tr('Por confirmar', 'To be confirmed')}:</strong> ${tr(es, en)}</mark>`;

// Correos de Solara para cada tema (data.js → mailboxes).
const mailto = (address) => `<a href="mailto:${address}">${address}</a>`;

// Cómo escribirnos: al correo del tema o con el formulario «Escríbenos», que siempre existe.
function contact(address) {
    return `${tr('escribe a', 'email')} ${mailto(address)} ${tr('o usa el formulario <a href="./#escribenos" data-open-help>«Escríbenos»</a>', 'or use the <a href="./#escribenos" data-open-help>“Write to us”</a> form')}`;
}

const list = (items) => `<ul>${items.map((item) => `<li>${item}</li>`).join('')}</ul>`;
const p = (text) => `<p>${text}</p>`;

function privacy() {
    return {
        title: tr('Política de privacidad', 'Privacy policy'),
        intro: tr('Qué datos guarda Solara Field School cuando usas este sitio, para qué los usa, con quién los comparte y cómo puedes pedir verlos, corregirlos o borrarlos.',
            'What data Solara Field School keeps when you use this site, what it is used for, who it is shared with and how you can ask to see, correct or delete it.'),
        sections: [
            [tr('Quién cuida tus datos', 'Who looks after your data'),
                p(`${tr('Solara Field School, de Cartago, Costa Rica, decide para qué se usan los datos de este sitio y responde por ellos.', 'Solara Field School, from Cartago, Costa Rica, decides what the data on this site is used for and is responsible for it.')} ${pending('nombre legal completo y número de cédula (física o jurídica) de quien responde por los datos.', 'full legal name and ID number of the person or company responsible for the data.')}`)
                + p(`${tr('Si tienes preguntas sobre tus datos,', 'If you have questions about your data,')} ${contact(MAIL.privacy)}.`)],
            [tr('Qué datos guardamos', 'What data we keep'),
                list([
                    tr('<strong>Al crear una cuenta:</strong> tu nombre, tu correo, tu idioma y tu contraseña. La contraseña se guarda transformada de forma que no se puede leer, ni siquiera desde Solara.',
                        '<strong>When you create an account:</strong> your name, email, language and password. The password is stored transformed so that nobody can read it, not even Solara.'),
                    tr('<strong>En tu perfil, si los llenas:</strong> tu país, cómo te describes, unas líneas sobre ti y tu foto.',
                        '<strong>In your profile, if you fill them in:</strong> your country, how you describe yourself, a few lines about you and your photo.'),
                    tr('<strong>Tu avance en el campus:</strong> las clases que viste, en qué minuto quedó cada video, tus notas y marcadores, las clases que guardaste, tu meta semanal, tus insignias y tus preferencias, como la velocidad del video. Así lo encuentras igual en cualquier dispositivo.',
                        '<strong>Your progress on the campus:</strong> the lessons you watched, where each video stopped, your notes and bookmarks, the lessons you saved, your weekly goal, your badges and your preferences, such as video speed. That way you find it the same on any device.'),
                    tr('<strong>Al comprar:</strong> el curso, el precio, el cupón si usaste uno, el nombre, el correo y el país de quien paga, y los números de la operación que entrega PayPal. Solara no ve ni guarda los datos de tu tarjeta ni de tu cuenta de PayPal.',
                        '<strong>When you buy:</strong> the course, the price, the coupon if you used one, the payer’s name, email and country, and the transaction numbers PayPal provides. Solara never sees or keeps your card or PayPal account details.'),
                    tr('<strong>Al escribirnos:</strong> el tipo de mensaje, el tema, lo que escribes, tu nombre y tu correo si los pones, la página desde donde escribiste y tu cuenta, si iniciaste sesión.',
                        '<strong>When you write to us:</strong> the kind of message, the topic, what you write, your name and email if you give them, the page you wrote from and your account, if you were signed in.'),
                    tr('<strong>Al pedir que te avisemos de un curso:</strong> tu nombre, tu correo, tu teléfono o WhatsApp si lo pones, y la fecha en que aceptaste que te contactemos.',
                        '<strong>When you ask us to tell you about a course:</strong> your name, email, phone or WhatsApp if you give it, and the date you agreed to be contacted.'),
                    tr('<strong>Para proteger las cuentas:</strong> en cada sesión guardamos la dirección IP (el número que identifica tu conexión a internet) y el tipo de navegador o dispositivo. También contamos los intentos fallidos de inicio de sesión, con el correo y la dirección IP, para frenar a quien intente adivinar contraseñas.',
                        '<strong>To protect accounts:</strong> for each session we keep the IP address (the number that identifies your internet connection) and the type of browser or device. We also count failed sign-in attempts, with the email and IP address, to stop anyone trying to guess passwords.'),
                    tr('<strong>Cambios hechos desde el panel de administración:</strong> guardamos quién hizo cada cambio y cuándo, por ejemplo al dar acceso a un curso o borrar una cuenta. Ese registro puede incluir tu correo.',
                        '<strong>Changes made from the admin panel:</strong> we keep who made each change and when, for example when giving access to a course or deleting an account. That record may include your email.')
                ])],
            [tr('Qué se queda en tu navegador', 'What stays in your browser'),
                p(tr('El sitio guarda en tu propio navegador el idioma, el modo de color, los ajustes de accesibilidad y el carrito, que solo se envía cuando vas a pagar. Si inicias sesión, tu avance del campus también queda copiado en el navegador y se mantiene al día con tu cuenta.',
                    'The site keeps your language, color mode, accessibility settings and cart in your own browser; the cart is only sent when you go to pay. If you sign in, your campus progress is also copied in the browser and kept in step with your account.'))
                + p(tr('Al iniciar sesión usamos una sola cookie, necesaria para que no tengas que entrar en cada página. Dura 30 días o hasta que cierres sesión, y solo la usa este sitio.',
                    'When you sign in we use a single cookie, needed so you do not have to sign in on every page. It lasts 30 days or until you sign out, and only this site uses it.'))
                + p(tr('El sitio no tiene publicidad ni herramientas de estadísticas de otras empresas.', 'The site has no advertising and no analytics tools from other companies.'))
                + p(tr('En la versión de demostración, las cuentas, las compras y el avance se guardan solo en tu navegador y no llegan a Solara.', 'In the demo version, accounts, purchases and progress are saved only in your browser and never reach Solara.'))],
            [tr('Para qué los usamos', 'What we use it for'),
                list([
                    tr('Abrir tu cuenta y darte acceso a los cursos que compraste.', 'To open your account and give you access to the courses you bought.'),
                    tr('Registrar tus compras y, cuando corresponda, devolver el dinero.', 'To record your purchases and, when it applies, refund the money.'),
                    tr('Guardar tu avance y darte el certificado al terminar un curso.', 'To save your progress and give you the certificate when you finish a course.'),
                    tr('Responder tus mensajes.', 'To reply to your messages.'),
                    tr('Avisarte de un curso, solo si lo pediste.', 'To tell you about a course, only if you asked.'),
                    tr('Enviarte los correos que la cuenta necesita, como el enlace para elegir una contraseña nueva, que vence en una hora.', 'To send the emails your account needs, such as the link to choose a new password, which expires in one hour.'),
                    tr('Proteger el sitio y las cuentas de accesos que no son tuyos.', 'To protect the site and accounts from access that is not yours.')
                ])
                + p(tr('No vendemos tus datos ni los usamos para publicidad.', 'We do not sell your data or use it for advertising.'))],
            [tr('Con quién los compartimos', 'Who we share it with'),
                p(tr('Solo con los servicios que hacen funcionar el sitio, y solo lo que cada uno necesita:', 'Only with the services that make the site work, and only what each one needs:'))
                + list([
                    tr('<strong>Cloudflare</strong> aloja el sitio, la base de datos y los archivos de los cursos. Sus servidores pueden estar fuera de Costa Rica.', '<strong>Cloudflare</strong> hosts the site, the database and the course files. Its servers may be outside Costa Rica.'),
                    tr('<strong>PayPal</strong> procesa los pagos. En la página de pago se carga el botón de PayPal desde su sitio, y los datos de pago van directo a PayPal, que tiene su propia política de privacidad.', '<strong>PayPal</strong> processes payments. The payment page loads the PayPal button from PayPal’s site, and payment details go straight to PayPal, which has its own privacy policy.'),
                    tr('<strong>Google Workspace (Gmail)</strong> envía los correos del sitio desde la cuenta de Solara.', '<strong>Google Workspace (Gmail)</strong> sends the site’s emails from Solara’s account.')
                ])
                + p(tr('Dentro de Solara, las cuentas, las compras, las solicitudes de aviso y los ajustes solo los ve la administración. Las personas colaboradoras ven el catálogo, el blog y los mensajes que recibimos.',
                    'Within Solara, accounts, purchases, course notification requests and settings are seen only by administrators. Collaborators see the catalog, the blog and the messages we receive.'))],
            [tr('Cuánto tiempo los guardamos', 'How long we keep it'),
                list([
                    tr('La sesión vence a los 30 días o cuando cierras sesión.', 'A session expires after 30 days or when you sign out.'),
                    tr('Los enlaces para elegir una contraseña nueva vencen en una hora.', 'Links to choose a new password expire in one hour.'),
                    tr('Los datos de la cuenta y el avance se guardan mientras la cuenta exista.', 'Account data and progress are kept while the account exists.'),
                    tr('Si compraste algún curso, el registro de la compra se conserva: en ese caso la cuenta se desactiva en lugar de borrarse.', 'If you bought a course, the purchase record is kept: in that case the account is deactivated instead of deleted.')
                ])
                + p(pending('cuánto tiempo se guardan las compras, los mensajes, las solicitudes de aviso y los datos de las cuentas desactivadas.', 'how long purchases, messages, course notification requests and the data of deactivated accounts are kept.'))],
            [tr('Tus derechos', 'Your rights'),
                p(`${tr('Puedes pedir en cualquier momento ver los datos que tenemos de ti, corregirlos o borrarlos, y dejar de recibir avisos de un curso. Los datos de tu perfil los puedes cambiar tú en <a href="./campus.html">Mi campus</a> → Perfil. Para ver, corregir o borrar tus datos, o para lo demás,', 'You can ask at any time to see the data we have about you, correct it or delete it, and to stop receiving news about a course. You can change your profile yourself in <a href="./campus.html">My campus</a> → Profile. To see, correct or delete your data, or for anything else,')} ${contact(MAIL.privacy)}.`)
                + p(tr('En Costa Rica, estos derechos los protege la Ley 8968, de Protección de la Persona frente al Tratamiento de sus Datos Personales.', 'In Costa Rica, these rights are protected by Law 8968 on the Protection of Individuals with regard to the Processing of their Personal Data.'))
                + p(pending('en cuántos días se responde una solicitud.', 'how many days it takes to answer a request.'))],
            [tr('Menores de edad', 'Minors'),
                p(`${tr('Los cursos están pensados para estudiantes y personas recién graduadas.', 'The courses are meant for students and recent graduates.')} ${pending('edad mínima para crear una cuenta o comprar, y si una persona menor de edad necesita permiso de quien la tiene a cargo.', 'minimum age to create an account or buy, and whether a minor needs permission from a parent or guardian.')}`)],
            [tr('Cambios a esta política', 'Changes to this policy'),
                p(tr('Si cambiamos esta política, publicaremos la nueva versión en esta página con su fecha.', 'If we change this policy, we will publish the new version on this page with its date.'))
                + p(tr('Lee también las <a href="./condiciones.html">condiciones de uso</a>.', 'Please also read the <a href="./condiciones.html">terms of use</a>.'))]
        ]
    };
}

function terms() {
    return {
        title: tr('Condiciones de uso', 'Terms of use'),
        intro: tr('Cómo funcionan las cuentas, los cursos y los pagos de Solara Field School. Al crear una cuenta o comprar un curso las aceptas, así que léelas antes. Si algo no queda claro, escríbenos antes de comprar.',
            'How accounts, courses and payments work at Solara Field School. You accept these terms when you create an account or buy a course, so please read them first. If anything is unclear, write to us before you buy.'),
        sections: [
            [tr('Quién ofrece los cursos', 'Who offers the courses'),
                p(`${tr('Solara Field School, de Cartago, Costa Rica, ofrece cursos cortos en línea de educación ambiental y al aire libre.', 'Solara Field School, from Cartago, Costa Rica, offers short online courses in environmental and outdoor education.')} ${pending('nombre legal completo y número de cédula (física o jurídica).', 'full legal name and ID number.')}`)],
            [tr('Tu cuenta', 'Your account'),
                list([
                    tr('Para comprar y tomar un curso necesitas una cuenta. Es personal: no la compartas ni prestes tu contraseña.', 'You need an account to buy and take a course. It is personal: do not share it or lend your password.'),
                    tr('Usa un correo que revises: ahí llegan los avisos de la cuenta, como el enlace para elegir una contraseña nueva.', 'Use an email you check: account notices arrive there, such as the link to choose a new password.'),
                    tr('Si crees que otra persona entró a tu cuenta, cambia tu contraseña y avísanos.', 'If you think someone else got into your account, change your password and let us know.'),
                    tr('Podemos desactivar una cuenta que se use para dañar el sitio, compartir los cursos sin permiso o molestar a otras personas.', 'We may deactivate an account used to harm the site, share courses without permission or harass other people.')
                ])],
            [tr('Cursos y acceso', 'Courses and access'),
                list([
                    tr('Cada curso se paga por separado. No hay membresías ni suscripciones.', 'Each course is paid for separately. There are no memberships or subscriptions.'),
                    tr('Cuando se confirma el pago, el curso aparece en <a href="./campus.html">Mi campus</a>.', 'Once the payment is confirmed, the course appears in <a href="./campus.html">My campus</a>.'),
                    tr('Los cursos en Early Bird se compran a precio anticipado y sus clases se abren el día del lanzamiento que indica la página del curso.', 'Early Bird courses are bought at an early price, and their lessons open on the launch date shown on the course page.'),
                    tr('Puedes ver las clases y descargar sus archivos para tu estudio.', 'You can watch the lessons and download their files for your study.'),
                    tr('Podemos mejorar o corregir el contenido de un curso con el tiempo.', 'We may improve or correct a course’s content over time.')
                ])
                + p(pending('por cuánto tiempo se tiene acceso a un curso comprado y qué pasa con ese acceso si el curso se retira del catálogo.', 'how long you keep access to a purchased course and what happens to that access if the course is withdrawn from the catalog.'))],
            [tr('Precios y pagos', 'Prices and payment'),
                list([
                    tr('Antes de pagar ves el precio, la moneda y el descuento, si usas un cupón.', 'Before paying you see the price, the currency and the discount, if you use a coupon.'),
                    tr('Pagas con PayPal o con tarjeta a través de PayPal. Solara no ve ni guarda los datos de tu tarjeta.', 'You pay with PayPal, or by card through PayPal. Solara never sees or keeps your card details.')
                ])
                + p(pending('si los precios incluyen impuestos y si se entrega factura electrónica.', 'whether prices include taxes and whether an electronic invoice is issued.'))],
            [tr('Devoluciones', 'Refunds'),
                p(pending('plazo y condiciones para pedir la devolución del dinero, por ejemplo cuántos días después de la compra o cuántas clases vistas.', 'time limit and conditions to ask for a refund, for example how many days after purchase or how many lessons watched.'))
                + p(`${tr('Para pedir una devolución,', 'To ask for a refund,')} ${contact(MAIL.support)} ${tr('con el curso o el número de pedido. Si se paga con PayPal, el dinero vuelve por PayPal. Al devolver el dinero, se puede retirar el acceso a ese curso.', 'with the course or the order number. If you paid with PayPal, the money goes back through PayPal. When the money is refunded, access to that course may be removed.')}`)],
            [tr('Certificado', 'Certificate'),
                p(tr('Al completar todas las clases de un curso se desbloquea su certificado de finalización de Solara Field School. No es una acreditación profesional oficial.', 'When you complete every lesson in a course, its Solara Field School certificate of completion is unlocked. It is not an official professional accreditation.'))],
            [tr('Uso del contenido', 'Using the content'),
                p(tr('Los videos, las guías y los archivos de los cursos son para tu aprendizaje. No los vuelvas a publicar, vender ni compartir fuera de tu cuenta sin permiso escrito de Solara.', 'Course videos, guides and files are for your learning. Do not republish, sell or share them outside your account without Solara’s written permission.'))
                + p(pending('si se pueden usar las guías con grupos propios, por ejemplo en clases o giras.', 'whether guides may be used with your own groups, for example in classes or field trips.'))],
            [tr('Seguridad en el campo', 'Safety in the field'),
                p(tr('Los cursos enseñan actividades al aire libre. Cuando las practiques, sigue las normas de seguridad del lugar, de tu institución y de las autoridades.', 'The courses teach outdoor activities. When you practice them, follow the safety rules of the place, your institution and the authorities.'))
                + p(pending('límite de responsabilidad de Solara por las actividades que cada persona haga por su cuenta.', 'the limit of Solara’s liability for activities each person carries out on their own.'))],
            [tr('Contacto', 'Contact'),
                p(`${tr('Para ayuda con tu cuenta, un pago o un curso, escribe a', 'For help with your account, a payment or a course, email')} ${mailto(MAIL.support)}. ${tr('Para preguntas sobre estas condiciones, escribe a', 'For questions about these terms, email')} ${mailto(MAIL.legal)}. ${tr('Para tus datos personales, escribe a', 'For your personal data, email')} ${mailto(MAIL.privacy)}.`)
                + p(tr('Cuando nos escribas, no envíes contraseñas ni números de tarjeta: nunca te los vamos a pedir.', 'When you write to us, do not send passwords or card numbers: we will never ask for them.'))],
            [tr('Ley aplicable y cambios', 'Governing law and changes'),
                p(pending('ley y tribunales que aplican a estas condiciones, por ejemplo las leyes de Costa Rica.', 'the law and courts that apply to these terms, for example the laws of Costa Rica.'))
                + p(tr('Si cambiamos estas condiciones, publicaremos la nueva versión en esta página con su fecha.', 'If we change these terms, we will publish the new version on this page with its date.'))
                + p(tr('Lee también la <a href="./privacidad.html">política de privacidad</a>.', 'Please also read the <a href="./privacidad.html">privacy policy</a>.'))]
        ]
    };
}

const PAGES = { privacidad: privacy, condiciones: terms };

function render() {
    const root = document.getElementById('legal');
    const page = PAGES[root?.dataset.legal]?.();
    if (!page) return;
    const date = new Intl.DateTimeFormat(lang() === 'en' ? 'en-US' : 'es-CR', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(UPDATED));
    const sections = page.sections.map(([title, body]) => `<section><h2>${title}</h2>${body}</section>`).join('');
    const draft = sections.includes('legal-pending')
        ? `<p class="legal-draft" role="note">${tr('Borrador: los puntos marcados «Por confirmar» todavía no están decididos.', 'Draft: the points marked “To be confirmed” have not been decided yet.')}</p>`
        : '';
    root.innerHTML = `<header class="article-head"><div class="d-wrap article-wrap">
            <div class="article-titles"><h1>${page.title}</h1><p class="article-intro">${page.intro}</p></div>
            <p class="article-meta"><span class="article-meta-text">${tr('Última actualización', 'Last updated')}: <time datetime="${UPDATED}">${date}</time></span></p>
            ${draft}
        </div></header>
        <section class="article-reading"><div class="d-wrap article-wrap"><div class="article-body legal-body">${sections}</div></div></section>`;
}

onLanguage(render);
