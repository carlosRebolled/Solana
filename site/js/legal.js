// Política de privacidad (privacidad.html) y condiciones de uso (condiciones.html).
// El texto está aquí y no en el HTML porque el cambio de idioma (data-en/data-es) reemplaza el texto
// completo de cada elemento y se llevaría los enlaces que hay dentro de los párrafos.
// Sale del documento «Solara Field School — Políticas comerciales y legales 1.0» (Google Drive),
// adaptado a lo que el sitio hace de verdad (servidor en server/src y páginas en site/js).
// Lo que solo Solara puede decidir va con pending(): se ve marcado «Por confirmar» y, mientras quede
// alguno, la página muestra un aviso de borrador. Al cambiar el texto, cambia UPDATED; VERSION cambia solo con una
// versión nueva del documento (también en server/src/config/legal.js).
import { mailboxes as MAIL, rewardRules } from './data.js';
import { lang, onLanguage, tr } from './ui.js';
import { PRIVACY_TOPIC } from './feedback.js';

const VERSION = '1.0';
const UPDATED = '2026-12-22';

const pending = (es, en) => `<mark class="legal-pending"><strong>${tr('Por confirmar', 'To be confirmed')}:</strong> ${tr(es, en)}</mark>`;

// Correos de Solara para cada tema (data.js → mailboxes).
const mailto = (address) => `<a href="mailto:${address}">${address}</a>`;

// Cómo escribirnos: al correo del tema o con el formulario «Escríbenos», que siempre existe. Para los datos
// personales, el formulario se abre con ese tema ya elegido.
function contact(address) {
    const open = `href="./#escribenos" data-open-help${address === MAIL.privacy ? ` data-help-topic="${PRIVACY_TOPIC}"` : ''}`;
    return `${tr('escribe a', 'email')} ${mailto(address)} ${tr(`o usa el formulario <a ${open}>«Escríbenos»</a>`, `or use the <a ${open}>“Write to us”</a> form`)}`;
}

const list = (items) => `<ul>${items.map((item) => `<li>${item}</li>`).join('')}</ul>`;
const p = (text) => `<p>${text}</p>`;
const number = (value) => new Intl.NumberFormat(lang() === 'en' ? 'en-US' : 'es-CR').format(value);
const usd = (cents) => new Intl.NumberFormat(lang() === 'en' ? 'en-US' : 'es-CR', { style: 'currency', currency: 'USD', currencyDisplay: 'code' }).format(cents / 100);

// Quién responde, igual en las dos páginas.
const provider = () => list([
    tr('<strong>Nombre comercial:</strong> Solara Field School, de Cartago, Costa Rica.', '<strong>Trade name:</strong> Solara Field School, from Cartago, Costa Rica.'),
    tr('<strong>Razón social:</strong> Solara Field School SRL, en proceso de constitución.', '<strong>Legal name:</strong> Solara Field School SRL, being incorporated.'),
    pending('número de cédula jurídica y domicilio legal, que se completan al terminar la constitución de la sociedad.', 'legal ID number and registered address, to be added once the company is incorporated.')
]);

function privacy() {
    return {
        title: tr('Política de privacidad', 'Privacy policy'),
        intro: tr('Qué datos guarda Solara Field School cuando usas este sitio, para qué los usa, con quién los comparte y cómo puedes pedir verlos, corregirlos o borrarlos. Sigue la Ley 8968 de Costa Rica.',
            'What data Solara Field School keeps when you use this site, what it is used for, who it is shared with and how you can ask to see, correct or delete it. It follows Costa Rica’s Law 8968.'),
        sections: [
            [tr('Quién cuida tus datos', 'Who looks after your data'),
                p(tr('Solara Field School decide para qué se usan los datos de este sitio y responde por ellos:', 'Solara Field School decides what the data on this site is used for and is responsible for it:'))
                + provider()
                + p(`${tr('Si tienes preguntas sobre tus datos,', 'If you have questions about your data,')} ${contact(MAIL.privacy)}.`)],
            [tr('Qué datos guardamos', 'What data we keep'),
                list([
                    tr('<strong>Al crear una cuenta, obligatorios:</strong> tu nombre, tus apellidos, tu correo, tu país de residencia, tu idioma y tu contraseña. La contraseña se guarda transformada de forma que no se puede leer, ni siquiera desde Solara.',
                        '<strong>When you create an account, required:</strong> your first name, last name, email, country of residence, language and password. The password is stored transformed so that nobody can read it, not even Solara.'),
                    tr('<strong>Al crear una cuenta, opcionales:</strong> tu teléfono o WhatsApp, tu profesión u ocupación y tu último nivel educativo. No los necesitas para comprar un curso.',
                        '<strong>When you create an account, optional:</strong> your phone or WhatsApp, your profession or occupation and your highest level of education. You do not need them to buy a course.'),
                    tr('<strong>Si entras con Google, Microsoft o Apple:</strong> el servicio que usaste, el número con el que ese servicio identifica tu cuenta y el correo que nos compartió. Con Apple puedes usar un correo de reenvío que Apple crea para ti.',
                        '<strong>If you sign in with Google, Microsoft or Apple:</strong> the service you used, the number that service uses to identify your account, and the email it shared with us. With Apple you can use a forwarding email Apple creates for you.'),
                    tr('<strong>Lo que aceptaste:</strong> la versión de estas condiciones y de esta política que aceptaste y la fecha, que confirmaste ser mayor de 18 años y si quieres recibir novedades y promociones.',
                        '<strong>What you agreed to:</strong> the version of these terms and this policy you accepted and the date, that you confirmed you are 18 or older, and whether you want to receive news and offers.'),
                    tr('<strong>En tu perfil del campus, si los llenas:</strong> cómo te describes, unas líneas sobre ti, tus temas de interés y tu foto. También son opcionales.',
                        '<strong>In your campus profile, if you fill them in:</strong> how you describe yourself, a few lines about you, your topics of interest and your photo. They are optional too.'),
                    tr('<strong>Tu avance en el campus:</strong> las clases que viste, en qué minuto quedó cada video, tus notas y marcadores, las clases que guardaste, los cursos y artículos que marcaste como favoritos, tu meta semanal, tus días de estudio, tus insignias, tus certificados y tus preferencias, como la velocidad del video. Así lo encuentras igual en cualquier dispositivo.',
                        '<strong>Your progress on the campus:</strong> the lessons you watched, where each video stopped, your notes and bookmarks, the lessons you saved, the courses and articles you marked as favorites, your weekly goal, your study days, your badges, your certificates and your preferences, such as video speed. That way you find it the same on any device.'),
                    tr('<strong>Al comprar:</strong> el curso, la fecha, el precio y la moneda, el cupón y los créditos si usaste alguno, el nombre, el correo y el país de quien paga, y los números de la operación que entrega PayPal. Solara no ve ni guarda los datos de tu tarjeta ni de tu cuenta de PayPal.',
                        '<strong>When you buy:</strong> the course, the date, the price and currency, the coupon and credits if you used any, the payer’s name, email and country, and the transaction numbers PayPal provides. Solara never sees or keeps your card or PayPal account details.'),
                    tr('<strong>Tus créditos:</strong> cada crédito que ganas o usas, con su motivo y su fecha, tu código de invitación, quién te invitó si llegaste con un enlace, y cuántas personas invitaste.',
                        '<strong>Your credits:</strong> every credit you earn or use, with its reason and date, your invitation code, who invited you if you arrived through a link, and how many people you invited.'),
                    tr('<strong>Al escribirnos:</strong> el tipo de mensaje, el tema, lo que escribes, tu nombre y tu correo si los pones, la página desde donde escribiste y tu cuenta, si iniciaste sesión. Las opiniones de los cursos se guardan de la misma forma.',
                        '<strong>When you write to us:</strong> the kind of message, the topic, what you write, your name and email if you give them, the page you wrote from and your account, if you were signed in. Course reviews are kept the same way.'),
                    tr('<strong>Al pedir que te avisemos de un curso:</strong> tu nombre, tu correo, tu teléfono o WhatsApp si lo pones, y la fecha en que aceptaste que te contactemos.',
                        '<strong>When you ask us to tell you about a course:</strong> your name, email, phone or WhatsApp if you give it, and the date you agreed to be contacted.'),
                    tr('<strong>Para proteger las cuentas:</strong> en cada sesión guardamos la dirección IP (el número que identifica tu conexión a internet) y el tipo de navegador o dispositivo. También contamos los intentos fallidos de inicio de sesión, con el correo y la dirección IP, para frenar a quien intente adivinar contraseñas.',
                        '<strong>To protect accounts:</strong> for each session we keep the IP address (the number that identifies your internet connection) and the type of browser or device. We also count failed sign-in attempts, with the email and IP address, to stop anyone trying to guess passwords.'),
                    tr('<strong>Cambios hechos desde el panel de administración:</strong> guardamos quién hizo cada cambio y cuándo, por ejemplo al dar acceso a un curso, ajustar créditos o borrar una cuenta. Ese registro puede incluir tu correo.',
                        '<strong>Changes made from the admin panel:</strong> we keep who made each change and when, for example when giving access to a course, adjusting credits or deleting an account. That record may include your email.')
                ])],
            [tr('Qué se queda en tu navegador', 'What stays in your browser'),
                p(tr('El sitio guarda en tu propio navegador el idioma, el modo de color, los ajustes de accesibilidad y el carrito, que solo se envía cuando vas a pagar. Si inicias sesión, tu avance del campus también queda copiado en el navegador y se mantiene al día con tu cuenta.',
                    'The site keeps your language, color mode, accessibility settings and cart in your own browser; the cart is only sent when you go to pay. If you sign in, your campus progress is also copied in the browser and kept in step with your account.'))
                + p(tr('Si llegas con un enlace de invitación, el código se guarda en tu navegador hasta 30 días, para que tu premio quede ligado al crear la cuenta. También se cuenta cuántas veces abres la portada, para mostrar la ventana «Invita y gana» solo de vez en cuando.',
                    'If you arrive through an invitation link, the code is kept in your browser for up to 30 days, so your reward is linked when you create your account. The site also counts how many times you open the home page, to show the “Refer and earn” window only now and then.'))
                + p(tr('Al iniciar sesión usamos una sola cookie, necesaria para que no tengas que entrar en cada página. Dura 30 días o hasta que cierres sesión, y solo la usa este sitio. Si entras con Google, Microsoft o Apple, mientras tanto se usa otra cookie necesaria, que dura como máximo 10 minutos y se borra al terminar: sirve para comprobar que el inicio lo empezaste tú. No usamos otras cookies; si algún día usamos cookies que no sean necesarias, te pediremos permiso antes.',
                    'When you sign in we use a single cookie, needed so you do not have to sign in on every page. It lasts 30 days or until you sign out, and only this site uses it. If you sign in with Google, Microsoft or Apple, another necessary cookie is used meanwhile; it lasts 10 minutes at most and is deleted when you finish, to check that you started the sign-in. We use no other cookies; if we ever use cookies that are not needed, we will ask for your permission first.'))
                + p(tr('El sitio no tiene publicidad ni herramientas de estadísticas de otras empresas.', 'The site has no advertising and no analytics tools from other companies.'))
                + p(tr('En la versión de demostración, las cuentas, las compras, el avance y los créditos se guardan solo en tu navegador y no llegan a Solara.', 'In the demo version, accounts, purchases, progress and credits are saved only in your browser and never reach Solara.'))],
            [tr('Para qué los usamos', 'What we use it for'),
                list([
                    tr('Abrir tu cuenta y darte acceso a los cursos que compraste.', 'To open your account and give you access to the courses you bought.'),
                    tr('Registrar tus pagos y, cuando corresponda, devolver el dinero o atender un reclamo.', 'To record your payments and, when it applies, refund the money or handle a complaint.'),
                    tr('Guardar tu avance y darte el certificado al terminar un curso, con un folio para que otras personas comprueben que es auténtico.', 'To save your progress and give you the certificate when you finish a course, with a number so others can check it is genuine.'),
                    tr('Dar las becas de los convenios con colegios e instituciones: guardamos qué beca usaste y en qué curso, y se lo podemos informar a la institución que la dio.', 'To give out scholarships from agreements with schools and institutions: we keep which scholarship you used and for which course, and we may tell the institution that gave it.'),
                    tr('Llevar la cuenta de tus créditos y de las personas que invitaste.', 'To keep track of your credits and the people you invited.'),
                    tr('Responder tus mensajes y ayudarte con problemas técnicos.', 'To reply to your messages and help you with technical problems.'),
                    tr('Enviarte los correos que la cuenta y tus cursos necesitan, como el enlace para elegir una contraseña nueva, que vence en una hora.', 'To send the emails your account and courses need, such as the link to choose a new password, which expires in one hour.'),
                    `${tr('Avisarte de un curso o enviarte novedades y promociones, solo si lo pediste o lo aceptaste. Para dejar de recibirlas, quita la marca en Mi campus → Mi perfil o escribe a', 'To tell you about a course or send you news and offers, only if you asked for it or agreed to it. To stop receiving them, clear the box in My campus → My profile or write to')} ${mailto(MAIL.support)}.`,
                    tr('Hacer cuentas internas, por ejemplo cuántas personas terminan cada curso, para mejorar los cursos. Tu profesión y tu nivel educativo, si los das, sirven para conocer mejor a quienes estudian y preparar cursos más útiles.', 'To run internal counts, for example how many people finish each course, to improve the courses. Your profession and education level, if you give them, help us understand who studies with us and prepare more useful courses.'),
                    tr('Usar tu teléfono, si lo das, solo para ayudarte con tu cuenta, tus compras o tus cursos. Para promociones lo usamos solo si aceptaste recibirlas.', 'To use your phone, if you give it, only to help you with your account, purchases or courses. For offers we use it only if you agreed to receive them.'),
                    tr('Cumplir las obligaciones legales y de impuestos, y proteger el sitio y las cuentas de accesos que no son tuyos.', 'To meet legal and tax obligations, and to protect the site and accounts from access that is not yours.')
                ])
                + p(tr('No vendemos tus datos ni los usamos para publicidad de otras empresas.', 'We do not sell your data or use it for other companies’ advertising.'))],
            [tr('Con quién los compartimos', 'Who we share it with'),
                p(tr('Solo con los servicios que hacen funcionar el sitio, y solo lo que cada uno necesita:', 'Only with the services that make the site work, and only what each one needs:'))
                + list([
                    tr('<strong>Cloudflare</strong> aloja el sitio, la base de datos y los archivos de los cursos.', '<strong>Cloudflare</strong> hosts the site, the database and the course files.'),
                    tr('<strong>PayPal</strong> procesa los pagos. Al abrir la página de pago con tu cuenta se carga el formulario de PayPal desde su sitio y le enviamos tu nombre, tu correo y tu país, para que no los escribas otra vez; esto pasa aunque no termines de pagar. La tarjeta se escribe directo en PayPal, que tiene su propia política de privacidad: Solara no la ve ni la guarda.', '<strong>PayPal</strong> processes payments. When you open the payment page with your account, PayPal’s form loads from its site and we send PayPal your name, email and country so you don’t have to type them again; this happens even if you don’t finish paying. You enter your card directly with PayPal, which has its own privacy policy: Solara never sees or stores it.'),
                    tr('<strong>Google Workspace (Gmail)</strong> envía los correos del sitio desde la cuenta de Solara.', '<strong>Google Workspace (Gmail)</strong> sends the site’s emails from Solara’s account.'),
                    tr('<strong>Google, Microsoft o Apple</strong>, solo si eliges entrar con alguno de ellos. Ese servicio confirma quién eres y nos manda tu nombre, tu correo y un número que identifica tu cuenta allí. No recibimos tu contraseña de ese servicio, y él no recibe tus datos de Solara.', '<strong>Google, Microsoft or Apple</strong>, only if you choose to sign in with one of them. That service confirms who you are and sends us your name, your email and a number that identifies your account there. We never receive your password for that service, and it does not receive your Solara data.'),
                    tr('<strong>LinkedIn</strong>, solo si eliges «Agregar a LinkedIn» en un certificado: se abre LinkedIn con el curso, la fecha, el folio y el enlace de verificación, y tú decides si lo guardas en tu perfil.', '<strong>LinkedIn</strong>, only if you choose “Add to LinkedIn” on a certificate: LinkedIn opens with the course, the date, the number and the verification link, and you decide whether to save it to your profile.')
                ])
                + p(tr('Sus servidores pueden estar fuera de Costa Rica. Elegimos servicios con medidas de seguridad y confidencialidad. Si sumamos otro servicio, por ejemplo para enviar correos de novedades, lo agregaremos a esta lista antes de usarlo.',
                    'Their servers may be outside Costa Rica. We choose services with security and confidentiality measures. If we add another service, for example to send news emails, we will add it to this list before using it.'))
                + p(tr('Dentro de Solara, las cuentas, las compras, los créditos, las solicitudes de aviso y los ajustes solo los ve la administración. Las personas colaboradoras ven el catálogo, el blog y los mensajes que recibimos.',
                    'Within Solara, accounts, purchases, credits, course notification requests and settings are seen only by administrators. Collaborators see the catalog, the blog and the messages we receive.'))],
            [tr('Cuánto tiempo los guardamos', 'How long we keep it'),
                list([
                    tr('<strong>Compras y comprobantes:</strong> cinco años, el plazo de referencia para los registros contables, salvo que una obligación especial pida más.', '<strong>Purchases and receipts:</strong> five years, the reference period for accounting records, unless a special obligation requires longer.'),
                    tr('<strong>Cuentas activas:</strong> mientras sigan activas. El avance, los créditos y los certificados se guardan mientras la cuenta exista.', '<strong>Active accounts:</strong> while they remain active. Progress, credits and certificates are kept while the account exists.'),
                    tr('<strong>Cuentas sin uso:</strong> después de 24 meses sin actividad revisamos si se borran o se dejan sin datos que te identifiquen.', '<strong>Unused accounts:</strong> after 24 months without activity we review whether to delete them or strip the data that identifies you.'),
                    tr('<strong>Mensajes y opiniones:</strong> hasta 24 meses desde el último contacto.', '<strong>Messages and reviews:</strong> up to 24 months from the last contact.'),
                    tr('<strong>Avisos de cursos y novedades:</strong> hasta que pidas dejar de recibirlos.', '<strong>Course notices and news:</strong> until you ask to stop receiving them.'),
                    tr('<strong>Sesiones:</strong> vencen a los 30 días o cuando cierras sesión. Los enlaces para elegir una contraseña nueva vencen en una hora.', '<strong>Sessions:</strong> they expire after 30 days or when you sign out. Links to choose a new password expire in one hour.')
                ])
                + p(tr('Si compraste algún curso, el registro de la compra se conserva: en ese caso, al pedir que borremos tu cuenta, la desactivamos en lugar de borrarla. Los plazos pueden ser más largos si la ley lo pide o hay un reclamo pendiente. Lo que ya no hace falta se borra o se deja sin datos que te identifiquen.',
                    'If you bought a course, the purchase record is kept: in that case, when you ask us to delete your account, we deactivate it instead. Periods may be longer if the law requires it or a claim is pending. What is no longer needed is deleted or stripped of the data that identifies you.'))],
            [tr('Tus derechos', 'Your rights'),
                p(`${tr('Puedes pedir en cualquier momento ver los datos que tenemos de ti, corregirlos o borrarlos, retirar un permiso que diste y dejar de recibir avisos de un curso. Los datos de tu perfil los puedes cambiar tú en <a href="./campus.html">Mi campus</a> → Perfil. Para ver, corregir o borrar tus datos, o para lo demás,', 'You can ask at any time to see the data we have about you, correct it or delete it, withdraw a permission you gave and stop receiving course notices. You can change your profile details yourself in <a href="./campus.html">My campus</a> → Profile. To see, correct or delete your data, or for anything else,')} ${contact(MAIL.privacy)}.`)
                + p(tr('Respondemos las solicitudes para ver, corregir o borrar tus datos en un máximo de cinco días hábiles, el plazo del artículo 7 de la Ley 8968, de Protección de la Persona frente al Tratamiento de sus Datos Personales.',
                    'We answer requests to see, correct or delete your data within five business days at most, the period set by article 7 of Costa Rica’s Law 8968 on the Protection of Individuals with regard to the Processing of their Personal Data.'))
                + p(tr('Borrar tus datos no incluye lo que la ley nos obliga a conservar, como el registro de una compra.', 'Deleting your data does not include what the law requires us to keep, such as a purchase record.'))],
            [tr('Cómo protegemos tus datos', 'How we protect your data'),
                list([
                    tr('Las contraseñas se guardan transformadas y nadie las puede leer.', 'Passwords are stored transformed and nobody can read them.'),
                    tr('Cada persona del equipo ve solo lo que su rol necesita, y cada cambio desde el panel queda registrado.', 'Each team member sees only what their role needs, and every change made from the panel is recorded.'),
                    tr('Limitamos los intentos de inicio de sesión para frenar a quien intente adivinar contraseñas.', 'We limit sign-in attempts to stop anyone trying to guess passwords.'),
                    tr('Usamos servicios con medidas de seguridad y atendemos cualquier incidente apenas lo sepamos.', 'We use services with security measures and deal with any incident as soon as we learn of it.')
                ])
                + p(tr('Ningún sistema en internet es seguro al cien por ciento, pero cuidamos tus datos con medidas razonables.', 'No system on the internet is one hundred percent secure, but we look after your data with reasonable measures.'))],
            [tr('Menores de edad', 'Minors'),
                p(tr('Para crear una cuenta y comprar hay que tener 18 años o más. Una madre, un padre o la persona que tiene a cargo a un menor puede inscribirlo solo en los cursos cuya página diga que admiten menores de edad, y debe dar su permiso.',
                    'You must be 18 or older to create an account and buy. A parent or legal guardian may enroll a minor only in courses whose page says they accept minors, and must give their permission.'))
                + p(tr('En ese caso pedimos solo los datos necesarios para la inscripción, y podemos pedir algo más para confirmar quién tiene a cargo al menor.', 'In that case we ask only for the data needed for enrollment, and we may ask for something more to confirm who is the minor’s guardian.'))],
            [tr('Cambios a esta política', 'Changes to this policy'),
                p(tr('Si cambiamos esta política, publicaremos la nueva versión en esta página con su número y su fecha, y te avisaremos en el campus o por correo si el cambio es importante.', 'If we change this policy, we will publish the new version on this page with its number and date, and let you know on the campus or by email if the change is significant.'))
                + p(tr('Lee también las <a href="./condiciones.html">condiciones de uso</a>.', 'Please also read the <a href="./condiciones.html">terms of use</a>.'))]
        ]
    };
}

function terms() {
    const rules = rewardRules;
    return {
        title: tr('Condiciones de uso', 'Terms of use'),
        intro: tr('Cómo funcionan las cuentas, los cursos, los pagos, los créditos y las devoluciones de Solara Field School. Al crear una cuenta o comprar un curso las aceptas, así que léelas antes. Si algo no queda claro, escríbenos antes de comprar.',
            'How accounts, courses, payments, credits and refunds work at Solara Field School. You accept these terms when you create an account or buy a course, so please read them first. If anything is unclear, write to us before you buy.'),
        sections: [
            [tr('Quién ofrece los cursos', 'Who offers the courses'),
                p(tr('Solara Field School ofrece cursos en línea de educación ambiental y al aire libre, y recursos para aprender en el campo.', 'Solara Field School offers online courses in environmental and outdoor education, and resources to learn in the field.'))
                + provider()],
            [tr('Aceptación', 'Acceptance'),
                p(tr('Al crear una cuenta, comprar un curso o usar el sitio, aceptas estas condiciones. Aceptarlas no reemplaza los permisos que te pedimos aparte, por ejemplo para usar tus datos personales o enviarte novedades.',
                    'By creating an account, buying a course or using the site, you accept these terms. Accepting them does not replace the permissions we ask for separately, for example to use your personal data or send you news.'))],
            [tr('Tu cuenta', 'Your account'),
                list([
                    tr('Para comprar y tomar un curso necesitas una cuenta con tu nombre, tus apellidos, un correo que revises y tu país de residencia. El teléfono, la profesión y el nivel educativo son opcionales. Usa datos reales y mantenlos al día; si algo cambió, escríbenos y lo corregimos.', 'You need an account with your first name, last name, an email you check and your country of residence to buy and take a course. Phone, profession and education level are optional. Use real details and keep them up to date; if something changed, write to us and we will correct it.'),
                    tr('La cuenta es personal: no la compartas, no la vendas ni prestes tu contraseña. Eres responsable de lo que se haga con ella.', 'The account is personal: do not share it, sell it or lend your password. You are responsible for what is done with it.'),
                    tr('Si crees que otra persona entró a tu cuenta, cambia tu contraseña y avísanos.', 'If you think someone else got into your account, change your password and let us know.'),
                    tr('Podemos desactivar una cuenta que se use para dañar el sitio, compartir los cursos sin permiso o molestar a otras personas.', 'We may deactivate an account used to harm the site, share courses without permission or harass other people.')
                ])],
            [tr('Edad y menores de edad', 'Age and minors'),
                p(tr('Para comprar hay que tener 18 años o más. Una madre, un padre o la persona que tiene a cargo a un menor puede comprar un curso para él solo si:', 'You must be 18 or older to buy. A parent or legal guardian may buy a course for a minor only if:'))
                + list([
                    tr('la página del curso dice que admite participantes menores de edad;', 'the course page says it accepts participants who are minors;'),
                    tr('da su permiso y los demás permisos que hagan falta, y', 'they give their permission and any other permissions needed, and'),
                    tr('se encarga de la inscripción y acompaña al menor cuando haga falta.', 'they handle the enrollment and supervise the minor when needed.')
                ])
                + p(tr('No todos los cursos admiten menores de edad.', 'Not every course accepts minors.'))],
            [tr('Precios y pagos', 'Prices and payment'),
                list([
                    tr('Los precios están en dólares estadounidenses (USD).', 'Prices are in US dollars (USD).'),
                    tr('Antes de pagar ves el precio total, la moneda y los descuentos por cupón o por créditos.', 'Before paying you see the total price, the currency and any coupon or credit discounts.'),
                    tr('Pagas con PayPal o con tarjeta a través de PayPal. Solara no ve ni guarda los datos de tu tarjeta.', 'You pay with PayPal, or by card through PayPal. Solara never sees or keeps your card details.'),
                    tr('La compra queda confirmada cuando PayPal aprueba el pago y Solara recibe la confirmación.', 'The purchase is confirmed when PayPal approves the payment and Solara receives the confirmation.')
                ])
                + p(pending('cómo se muestran los impuestos en el precio total y si se entrega factura electrónica.', 'how taxes are shown in the total price and whether an electronic invoice is issued.'))],
            [tr('Acceso a los cursos', 'Access to courses'),
                list([
                    tr('Cada curso se paga por separado. No hay membresías ni cobros automáticos.', 'Each course is paid for separately. There are no memberships or automatic charges.'),
                    tr('Cuando se confirma el pago, el curso aparece en <a href="./campus.html">Mi campus</a>. Los cursos en Early Bird se compran a precio anticipado y sus clases se abren el día del lanzamiento que indica la página del curso.', 'Once the payment is confirmed, the course appears in <a href="./campus.html">My campus</a>. Early Bird courses are bought at an early price, and their lessons open on the launch date shown on the course page.'),
                    tr('Tienes acceso a cada curso durante 12 meses desde que se confirma el pago y se abre el curso. En ese tiempo puedes ver las clases, descargar sus archivos para tu estudio y hacer las actividades.', 'You have access to each course for 12 months from when the payment is confirmed and the course opens. During that time you can watch the lessons, download their files for your study and do the activities.'),
                    tr('Podemos enviarte recordatorios en el campus o por correo para ayudarte a terminar.', 'We may send you reminders on the campus or by email to help you finish.')
                ])
                + p(`${tr('<strong>Extender el acceso:</strong> al vencer los 12 meses puedes pedir otros 12 meses por el 30 % del precio que tenga el curso en ese momento, más los impuestos que correspondan. Para pedirlo,', '<strong>Extending access:</strong> when the 12 months end you can ask for another 12 months for 30% of the course’s price at that time, plus any applicable taxes. To ask for it,')} ${contact(MAIL.support)}. ${tr('El acceso nuevo se abre al pagar; nunca se renueva ni se cobra solo.', 'The new access opens once you pay; it is never renewed or charged automatically.')}`)
                + p(tr('<strong>Cambios en los cursos:</strong> podemos mejorar un curso, corregir errores o sumar recursos, sin quitarle lo esencial de lo que compraste. Si retiramos un curso del catálogo, quien ya lo compró sigue con su acceso por el tiempo contratado; si por una razón técnica o legal no se pudiera, te ofreceremos una solución equivalente o lo que corresponda según la ley.',
                    '<strong>Changes to courses:</strong> we may improve a course, fix mistakes or add resources, without removing the essentials of what you bought. If we withdraw a course from the catalog, anyone who already bought it keeps their access for the period purchased; if for a technical or legal reason that were not possible, we will offer an equivalent solution or whatever the law requires.'))],
            [tr('Créditos y referidos', 'Credits and referrals'),
                list([
                    tr('Los créditos son descuentos en cursos de Solara. Se ganan con tareas del campus, como completar el perfil o terminar clases y cursos, y al invitar amigos. Cada tarea se premia una sola vez; las cantidades vigentes están en <a href="./campus.html#creditos">Mi campus → Mis créditos</a>.', 'Credits are discounts on Solara courses. You earn them with campus tasks, such as completing your profile or finishing lessons and courses, and by inviting friends. Each task is rewarded only once; the current amounts are in <a href="./campus.html#creditos">My campus → My credits</a>.'),
                    tr(`Al pagar, 100 créditos valen ${usd(rules.creditCents * 100)} y cubren hasta el ${rules.maxPercent} % de un pedido.`, `At checkout, 100 credits are worth ${usd(rules.creditCents * 100)} and cover up to ${rules.maxPercent}% of an order.`),
                    tr(`Si invitas a alguien con tu enlace, cuando compre su primer curso tú recibes ${number(rules.referrer)} créditos y esa persona recibe ${number(rules.referred)}. Una compra gratis no cuenta.`, `If you invite someone with your link, when they buy their first course you get ${number(rules.referrer)} credits and they get ${number(rules.referred)}. A free purchase does not count.`),
                    tr('Los créditos son tuyos: no se pueden pasar a otra persona, vender ni cambiar por dinero.', 'Credits are yours: they cannot be transferred to another person, sold or exchanged for money.'),
                    tr('Si se devuelve el dinero de un pedido, vuelven los créditos que usaste en él y se quitan los que ganaste con él. Podemos quitar créditos obtenidos con trampa, por ejemplo con cuentas falsas.', 'If an order is refunded, the credits you used on it come back and the ones you earned with it are removed. We may remove credits obtained by cheating, for example with fake accounts.'),
                    tr('Podemos cambiar las cantidades o pausar el programa; los créditos que ya ganaste se mantienen.', 'We may change the amounts or pause the program; the credits you already earned are kept.')
                ])
                + p(pending('si los créditos vencen y qué pasa con ellos si el programa termina.', 'whether credits expire and what happens to them if the program ends.'))],
            [tr('Garantía, devoluciones y retracto', 'Guarantee, refunds and withdrawal'),
                p(tr('<strong>Garantía de siete días.</strong> Además de lo que dice la ley, Solara te devuelve el dinero si lo pides dentro de los 7 días naturales después de la compra y llevas menos del 25 % del curso. Cubre los cursos comprados directamente a Solara. El avance se mide con las clases completadas en el campus, no con el tiempo que un video estuvo abierto; si no se puede medir bien, revisamos tu caso.',
                    '<strong>Seven-day guarantee.</strong> On top of what the law provides, Solara refunds your money if you ask within 7 calendar days of the purchase and you have done less than 25% of the course. It covers courses bought directly from Solara. Progress is measured by the lessons completed on the campus, not by how long a video was open; if it cannot be measured properly, we review your case.'))
                + p(tr('<strong>Tus derechos por ley.</strong> La garantía no reemplaza ni limita tus derechos. En Costa Rica, el reglamento de la Ley 7472 da ocho días hábiles para retractarse de una compra a distancia, según sus condiciones. Que un curso se abra enseguida no significa que renuncies a esos derechos, y una solicitud por ley se revisa aparte de la garantía y del límite del 25 %. Si compras desde otro país, también se respetan los derechos de consumo que allí no se pueden renunciar.',
                    '<strong>Your legal rights.</strong> The guarantee does not replace or limit your rights. In Costa Rica, the regulations of Law 7472 give eight business days to withdraw from a distance purchase, under their conditions. A course opening right away does not mean you give up those rights, and a request under the law is reviewed separately from the guarantee and the 25% limit. If you buy from another country, the consumer rights that cannot be waived there are also respected.'))
                + p(tr('<strong>Casos que revisamos uno por uno:</strong> cobros dobles, pagos que no hiciste, problemas para entrar al curso, fallas técnicas graves, un curso muy distinto a lo anunciado o condiciones que no cumplimos. Según el caso, arreglamos el problema, devolvemos el acceso, lo extendemos o devolvemos el dinero.',
                    '<strong>Cases we review one by one:</strong> double charges, payments you did not make, trouble getting into the course, serious technical failures, a course very different from what was advertised or terms we did not meet. Depending on the case, we fix the problem, restore access, extend it or refund the money.'))
                + p(`${tr('Para pedir una devolución,', 'To ask for a refund,')} ${contact(MAIL.support)} ${tr('con el curso o el número de pedido. Incluye tu nombre, el correo de la compra, la fecha aproximada y el motivo.', 'with the course or the order number. Include your name, the email used for the purchase, the approximate date and the reason.')}`)
                + p(tr('El dinero vuelve por el mismo medio de pago; con PayPal, el tiempo en que se ve depende de PayPal y de tu banco. Al devolver el dinero se retira el acceso a ese curso. Las extensiones de acceso se devuelven con las mismas reglas que cualquier compra.',
                    'The money goes back through the same payment method; with PayPal, how long it takes to show depends on PayPal and your bank. When the money is refunded, access to that course is removed. Access extensions are refunded under the same rules as any purchase.'))],
            [tr('Certificado', 'Certificate'),
                p(tr('Al cumplir lo que pide un curso, por ejemplo completar todas sus clases, se desbloquea su certificado de finalización de Solara Field School, con tu nombre, el curso y la fecha. No es una acreditación profesional oficial: no equivale a un título universitario, una licencia profesional ni créditos académicos oficiales.',
                    'When you meet a course’s requirements, for example completing every lesson, its Solara Field School certificate of completion is unlocked, with your name, the course and the date. It is not an official professional accreditation: it is not equivalent to a university degree, a professional license or official academic credits.'))
                + p(tr('Cada certificado tiene un folio. Quien tenga el folio, por ejemplo porque lo compartiste en LinkedIn, puede comprobar en la página «Verificar un certificado» tu nombre, el curso, el número de clases y la fecha; nada más. Si un certificado se emitió por error o se obtuvo haciendo trampa, podemos anularlo, y la verificación lo mostrará como anulado. Si borras tu cuenta, el folio deja de funcionar.',
                    'Each certificate has a number. Anyone with the number, for example because you shared it on LinkedIn, can check your name, the course, the number of lessons and the date on the “Verify a certificate” page; nothing else. If a certificate was issued by mistake or obtained by cheating, we may revoke it, and the verification will show it as revoked. If you delete your account, the number stops working.'))],
            [tr('Uso del contenido', 'Using the content'),
                p(tr('Los videos, las guías, los archivos y los métodos de los cursos son de Solara o de quienes nos dieron permiso. Comprar un curso te da permiso personal para usarlos en tu propio aprendizaje mientras tengas acceso; no te da la propiedad del contenido.',
                    'Course videos, guides, files and methods belong to Solara or to those who gave us permission. Buying a course gives you personal permission to use them for your own learning while you have access; it does not give you ownership of the content.'))
                + p(tr('Sin permiso escrito de Solara no puedes:', 'Without Solara’s written permission you may not:'))
                + list([
                    tr('compartir tu cuenta ni tu contraseña;', 'share your account or password;'),
                    tr('copiar, publicar o pasar los materiales a otras personas o a otras plataformas;', 'copy, publish or pass the materials on to other people or platforms;'),
                    tr('venderlos o usarlos para dar cursos pagados a otras personas, ni', 'sell them or use them to give paid courses to others, or'),
                    tr('presentarlos como tuyos.', 'present them as your own.')
                ])
                + p(tr('Lo que aprendas es tuyo: puedes usarlo libremente en tus estudios y en tu trabajo, por ejemplo con tus grupos en clases o giras.', 'What you learn is yours: you can use it freely in your studies and your work, for example with your own groups in classes or field trips.'))],
            [tr('Ayuda y fallas técnicas', 'Help and technical problems'),
                p(`${tr('Para ayuda con tu cuenta, un pago o un curso,', 'For help with your account, a payment or a course,')} ${contact(MAIL.support)}. ${tr('Buscamos responder en dos días hábiles.', 'We aim to reply within two business days.')}`)
                + p(tr('Hacemos lo posible para que el sitio funcione siempre, pero puede detenerse por mantenimiento, fallas o problemas de los servicios que usamos. Si una falla grande te impide usar tu curso, lo arreglamos y, cuando corresponda, extendemos tu acceso por el tiempo perdido.',
                    'We do our best to keep the site running, but it may stop for maintenance, failures or problems with the services we use. If a major failure keeps you from using your course, we fix it and, when it applies, extend your access for the time lost.'))],
            [tr('Seguridad en el campo', 'Safety in the field'),
                p(tr('Los cursos enseñan actividades al aire libre y son para aprender. Cuando las practiques, sigue las normas de seguridad del lugar, de tu institución y de las autoridades.', 'The courses teach outdoor activities and are for learning. When you practice them, follow the safety rules of the place, your institution and the authorities.'))
                + p(tr('Cada persona decide y responde por lo que hace por su cuenta al aplicar lo aprendido. Solara no responde por actividades hechas fuera de los programas que ella misma organiza, aunque sí por sus propios actos y obligaciones, como dice la ley.',
                    'Each person decides and is responsible for what they do on their own when applying what they learned. Solara is not liable for activities carried out outside the programs it organizes itself, though it is liable for its own acts and obligations, as the law provides.'))],
            [tr('Tu nombre, tu imagen y tus opiniones', 'Your name, image and reviews'),
                p(tr('Comprar un curso no nos da permiso para usar tu nombre, tu foto, tu voz o tu opinión en publicidad. Si queremos usarlos, te pediremos permiso antes. Las novedades y promociones solo te llegan si las aceptaste.',
                    'Buying a course does not give us permission to use your name, photo, voice or review in advertising. If we want to use them, we will ask for your permission first. News and offers only reach you if you agreed to them.'))],
            [tr('Tus datos personales', 'Your personal data'),
                p(`${tr('Cómo usamos tus datos está en la <a href="./privacidad.html">política de privacidad</a>. Para ver, corregir o borrar tus datos, escribe a', 'How we use your data is in the <a href="./privacidad.html">privacy policy</a>. To see, correct or delete your data, email')} ${mailto(MAIL.privacy)}.`)],
            [tr('Contacto', 'Contact'),
                p(`${tr('Para ayuda con tu cuenta, un pago o un curso, escribe a', 'For help with your account, a payment or a course, email')} ${mailto(MAIL.support)}. ${tr('Para preguntas sobre estas condiciones, escribe a', 'For questions about these terms, email')} ${mailto(MAIL.legal)}. ${tr('Para tus datos personales, escribe a', 'For your personal data, email')} ${mailto(MAIL.privacy)}.`)
                + p(tr('Cuando nos escribas, no envíes contraseñas ni números de tarjeta: nunca te los vamos a pedir.', 'When you write to us, do not send passwords or card numbers: we will never ask for them.'))],
            [tr('Ley aplicable y cambios', 'Governing law and changes'),
                p(tr('Estas condiciones se rigen por las leyes de Costa Rica, y los desacuerdos los resuelven las autoridades de Costa Rica, sin quitarte los derechos de consumo que te den las leyes de tu país.',
                    'These terms are governed by the laws of Costa Rica, and disputes are resolved by the authorities of Costa Rica, without taking away the consumer rights the laws of your country give you.'))
                + p(tr('Si cambiamos estas condiciones, publicaremos la nueva versión en esta página con su número y su fecha, y te avisaremos en el campus o por correo si el cambio es importante. Los cambios no afectan lo que ya compraste.',
                    'If we change these terms, we will publish the new version on this page with its number and date, and let you know on the campus or by email if the change is significant. Changes do not affect what you already bought.'))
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
    const sections = page.sections.map(([title, body], index) => `<section id="punto-${index + 1}"><h2>${title}</h2>${body}</section>`).join('');
    // Índice para saltar a cada tema: queda a la derecha y acompaña la lectura en computadora.
    const contents = `<aside class="article-side legal-side"><nav class="article-toc" aria-label="${tr('En esta página', 'On this page')}"><p class="article-toc-title">${tr('En esta página', 'On this page')}</p><ol>${page.sections.map(([title], index) => `<li><a href="#punto-${index + 1}">${title}</a></li>`).join('')}</ol></nav></aside>`;
    const draft = sections.includes('legal-pending')
        ? `<p class="legal-draft" role="note">${tr('Borrador en revisión jurídica: los puntos marcados «Por confirmar» todavía no están decididos.', 'Draft under legal review: the points marked “To be confirmed” have not been decided yet.')}</p>`
        : '';
    root.innerHTML = `<header class="article-head"><div class="d-wrap article-wrap">
            <div class="article-titles"><h1>${page.title}</h1><p class="article-intro">${page.intro}</p></div>
            <p class="article-meta"><span class="article-meta-text">${tr('Versión', 'Version')} ${VERSION} · ${tr('Última actualización', 'Last updated')}: <time datetime="${UPDATED}">${date}</time></span></p>
            ${draft}
        </div></header>
        <section class="article-reading"><div class="d-wrap article-wrap"><div class="article-layout"><div class="article-body legal-body">${sections}</div>${contents}</div></div></section>`;
}

onLanguage(render);
