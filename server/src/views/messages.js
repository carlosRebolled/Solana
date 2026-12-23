// Mensajes de error en inglés. El código los escribe en español; si la página está en inglés (cabecera
// X-Solara-Language: en), la respuesta lleva la traducción. Los del panel no están: el panel es en español.
// server/tests/unit/messages.test.mjs falla si falta uno de los que puede ver el sitio público.
const ENGLISH = {
    // Generales
    'Ocurrió un error en el servidor. Inténtalo de nuevo.': 'Something went wrong on our side. Please try again.',
    'No encontrado.': 'Not found.',
    'Notificación no encontrada.': 'Notification not found.',
    'Indica si la notificación ya se leyó.': 'Say whether the notification was read.',
    'Falta saber hasta qué notificación marcar.': 'We could not tell which notifications to mark. Reload the page and try again.',
    'Método no permitido.': 'Method not allowed.',
    'Ruta de la API no encontrada.': 'Not found.',
    'Origen no permitido.': 'Origin not allowed.',
    'Falta la cabecera de seguridad.': 'The security header is missing.',
    'Se esperaba un cuerpo JSON.': 'A JSON body was expected.',
    'El JSON no es válido.': 'The JSON is not valid.',
    'El contenido es demasiado grande.': 'The content is too large.',
    'Demasiados intentos. Espera unos minutos.': 'Too many attempts. Wait a few minutes.',
    'Demasiados intentos. Espera 15 minutos e inténtalo de nuevo.': 'Too many attempts. Wait 15 minutes and try again.',
    // Cuenta
    'Inicia sesión para continuar.': 'Sign in to continue.',
    'Esa sesión ya no está abierta.': 'That session is no longer open.',
    'Para salir de este navegador usa «Cerrar sesión».': 'To sign out of this browser, use “Sign out”.',
    'No tienes permiso para esta acción.': 'You don’t have permission to do this.',
    'En este navegador entró otra cuenta. Vuelve a cargar la página.': 'Another account signed in on this browser. Reload the page.',
    'El correo no tiene un formato válido.': 'The email address is not valid.',
    'Falta la contraseña.': 'Enter your password.',
    'Escribe tu contraseña.': 'Enter your password.',
    'La contraseña debe tener al menos 10 caracteres.': 'The password must have at least 10 characters.',
    'La contraseña es demasiado larga.': 'The password is too long.',
    'La contraseña debe combinar letras y números.': 'The password must combine letters and numbers.',
    'Elige tu país de residencia.': 'Choose your country of residence.',
    'El país debe ser un código de 2 letras.': 'The country must be a 2-letter code.',
    'Escribe el teléfono solo con números, por ejemplo +506 8888 8888.': 'Enter the phone number using digits only, for example +1 202 555 0123.',
    'Para crear una cuenta debes ser mayor de 18 años.': 'You must be 18 or older to create an account.',
    'Debes aceptar las condiciones para crear la cuenta.': 'You must accept the terms to create the account.',
    'Para usar tu cuenta debes ser mayor de 18 años.': 'You must be 18 or older to use your account.',
    'Debes aceptar las condiciones para usar tu cuenta.': 'You must accept the terms to use your account.',
    'Debes aceptar las condiciones de uso para pagar.': 'You must accept the terms of use to pay.',
    'Ese servicio no está disponible para iniciar sesión.': 'That sign-in service is not available.',
    'Ya existe una cuenta con ese correo. Inicia sesión.': 'There is already an account with that email. Sign in.',
    'El correo o la contraseña no son correctos.': 'The email or password is incorrect.',
    'Esta cuenta está desactivada. Escríbenos si crees que es un error.': 'This account is deactivated. Contact us if you think this is a mistake.',
    'La contraseña actual no es correcta.': 'The current password is incorrect.',
    'La recuperación por correo todavía no está activa. Escríbenos desde el correo de tu cuenta y te enviaremos un enlace.': 'Password recovery by email is not active yet. Write to us from your account’s email address and we’ll send you a link.',
    'El enlace venció o ya se usó. Pide uno nuevo.': 'The link has expired or was already used. Request a new one.',
    'Persona no encontrada.': 'Account not found.',
    // Campus
    'Clave no permitida.': 'That value can’t be saved.',
    'El valor debe ser texto JSON.': 'That value can’t be saved.',
    'El valor no es JSON.': 'That value can’t be saved.',
    'El valor es demasiado grande.': 'There is too much to save. Shorten your notes and try again.',
    'Tu campus se está guardando desde otro dispositivo. Inténtalo de nuevo.': 'Your campus is being saved from another device. Try again.',
    'Solo puedes opinar sobre tus cursos.': 'You can only review your own courses.',
    'Podrás opinar cuando el curso abra y termines sus clases.': 'You can leave a review once the course opens and you finish its lessons.',
    'Termina todas las clases del curso para dejar tu opinión.': 'Finish every lesson in the course to leave your review.',
    'No encontramos un certificado con ese folio. Revisa que esté bien escrito.': 'We couldn’t find a certificate with that number. Check that it’s spelled correctly.',
    // Chat con el equipo
    'Escribe tu mensaje.': 'Write your message.',
    'El mensaje puede tener hasta 2000 letras. Divídelo en dos.': 'Messages can have up to 2,000 characters. Split it in two.',
    'Vuelve a cargar la página e inténtalo de nuevo.': 'Reload the page and try again.',
    'No reconocemos de qué curso, clase o pedido preguntas. Quítalo e inténtalo de nuevo.': 'We don’t recognize the course, lesson or order you’re asking about. Remove it and try again.',
    'No encontramos en tu campus lo que elegiste para preguntar. Quítalo e inténtalo de nuevo.': 'We couldn’t find in your campus what you chose to ask about. Remove it and try again.',
    'Tu cuenta es del equipo: responde desde el panel.': 'Yours is a team account: reply from the admin panel.',
    // «Escríbenos» y «Avísame»
    'Curso no encontrado.': 'Course not found.',
    'Este curso ya se puede comprar.': 'This course is already available to buy.',
    'Marca la casilla para que podamos avisarte.': 'Check the box so we can notify you.',
    'Escribe tu nombre.': 'Enter your name.',
    'El teléfono solo puede tener números, espacios, guiones, paréntesis y «+».': 'The phone number can only have digits, spaces, hyphens, parentheses and “+”.',
    // Becas
    'Escribe el código de beca que te dio tu colegio.': 'Enter the scholarship code your school gave you.',
    'Elige el curso.': 'Choose the course.',
    'Ese código de beca no existe o ya no está vigente. Revísalo con tu colegio.': 'That scholarship code doesn’t exist or is no longer valid. Check it with your school.',
    'Esta beca no incluye este curso. Pregunta en tu colegio qué cursos cubre.': 'This scholarship doesn’t include this course. Ask your school which courses it covers.',
    'Ya tienes acceso a este curso.': 'You already have access to this course.',
    'Ya usaste una beca de este convenio.': 'You already used a scholarship from this agreement.',
    'Las becas de este convenio ya se usaron todas. Pregunta en tu colegio.': 'All the scholarships in this agreement have been used. Ask your school.',
    // Pago
    'El carrito está vacío.': 'Your cart is empty.',
    'Escribe un código.': 'Enter a code.',
    'El precio no es válido.': 'The price is not valid.',
    'El código de descuento no es válido o ya venció.': 'The discount code is not valid or has expired.',
    'El código de descuento ya no tiene usos disponibles.': 'The discount code has no uses left.',
    'El código de descuento ya no tiene usos disponibles. No se hizo ningún cobro: revisa el total y vuelve a intentarlo.': 'The discount code has no uses left. You were not charged: review the total and try again.',
    'Uno de los cursos no está a la venta.': 'One of the courses is not for sale.',
    'Ya tienes acceso a uno de los cursos del carrito.': 'You already have access to one of the courses in your cart.',
    'Los cursos del carrito tienen monedas distintas.': 'The courses in your cart have different currencies.',
    'PayPal todavía está revisando tu pago de uno de estos cursos. Cuando lo confirme, el curso aparecerá en tu campus: no hace falta que pagues otra vez.': 'PayPal is still reviewing your payment for one of these courses. Once it’s confirmed, the course will appear in your campus: you don’t need to pay again.',
    'Tu pago anterior de uno de estos cursos todavía se está confirmando con PayPal. Espera unos minutos y revisa tu campus: si el curso no aparece, vuelve a intentarlo.': 'Your earlier payment for one of these courses is still being confirmed with PayPal. Wait a few minutes and check your campus: if the course doesn’t appear, try again.',
    'No recibimos la respuesta de PayPal, así que todavía no sabemos si el cobro se hizo. Espera unos minutos y revisa tu campus antes de volver a pagar: si se hizo, el curso aparecerá ahí.': 'We didn’t get PayPal’s answer, so we don’t know yet whether you were charged. Wait a few minutes and check your campus before paying again: if you were, the course will appear there.',
    'Ya tienes acceso a uno de los cursos de este pedido. No se hizo ningún cobro: vuelve a pagar solo los cursos que te faltan.': 'You already have access to one of the courses in this order. You were not charged: pay again only for the courses you’re missing.',
    'Uno de los cursos de este pedido ya no está a la venta. No se hizo ningún cobro: quítalo del carrito y vuelve a intentarlo.': 'One of the courses in this order is no longer for sale. You were not charged: remove it from your cart and try again.',
    'Los pagos de demostración están desactivados.': 'Demo payments are turned off.',
    'Los pagos con PayPal todavía no están activos.': 'PayPal payments are not active yet.',
    'Tus créditos cambiaron mientras pagabas. Vuelve a intentarlo.': 'Your credits changed while you were paying. Try again.',
    'Pedido no encontrado.': 'Order not found.',
    'Este pedido ya no se puede pagar.': 'This order can no longer be paid.',
    'Ya se pidieron varios enlaces para ese correo. Revísalo, también en la carpeta de no deseados, o espera 15 minutos.': 'Several links have already been requested for that email. Check your inbox, including the spam folder, or wait 15 minutes.',
    'Las clases de este curso cambiaron de orden. Vuelve a cargar la página.': 'The lessons in this course changed order. Reload the page.',
    'Este pedido no usa PayPal.': 'This order doesn’t use PayPal.',
    'No se pudo conectar con PayPal.': 'We couldn’t connect to PayPal.',
    'PayPal no pudo procesar la operación.': 'PayPal couldn’t process the operation.',
    'PayPal no confirmó el pago, así que todavía no tienes acceso al curso. Revisa tu cuenta de PayPal y, si no aparece el cobro, inténtalo de nuevo o usa otro medio de pago.': 'PayPal didn’t confirm the payment, so you don’t have access to the course yet. Check your PayPal account and, if there’s no charge, try again or use another payment method.'
};

// Los que llevan un dato adentro ($1, $2…).
const PATTERNS = [
    [/^Falta el campo «(.+)»\.$/, 'The “$1” field is missing.'],
    [/^El campo «(.+)» no es válido\.$/, 'The “$1” field is not valid.'],
    [/^«(.+)» debe tener al menos (\d+) caracteres\.$/, '“$1” must have at least $2 characters.'],
    [/^«(.+)» admite como máximo (\d+) caracteres\.$/, '“$1” can have at most $2 characters.'],
    [/^«(.+)» debe ser uno de: (.+)\.$/, '“$1” must be one of: $2.'],
    [/^El total cambió a (.+)\. No se hizo ningún cobro: revisa el resumen y confirma de nuevo\.$/, 'The total changed to $1. You were not charged: review the summary and confirm again.']
];

export function inEnglish(message) {
    if (Object.hasOwn(ENGLISH, message)) return ENGLISH[message];
    const [pattern, english] = PATTERNS.find(([test]) => test.test(message)) ?? [];
    return pattern ? message.replace(pattern, english) : message;
}
