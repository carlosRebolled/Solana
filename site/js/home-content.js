// Preguntas frecuentes, testimonios y opiniones de la portada. Sin DOM ni red: lo usan la portada (sales.js), el panel («Textos del
// sitio») y el servidor, que escribe las preguntas guardadas en la página (así se leen también sin JavaScript y en los buscadores).
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const text = (es, en) => ({ es, en });

export const MAX_QUESTIONS = 12;
export const MAX_TESTIMONIALS = 12;

// ---------- Preguntas frecuentes ----------

// Las que vienen escritas en index.html. `soon`: la respuesta mientras no se puede pagar. `note`: lo que en ese caso se agrega al final.
export const FAQ = [
    { q: text('¿Los cursos dan un certificado?', 'Do the courses give a certificate?'), a: text('Sí. Al terminar las clases de un curso, y aprobar su examen si lo tiene, obtienes un certificado de finalización de Solara Field School. No es una acreditación profesional oficial.', 'Yes. When you finish the lessons of a course, and pass its exam if it has one, you get a certificate of completion from Solara Field School. It is not an official professional accreditation.') },
    { q: text('¿Mi organización puede capacitar a su equipo con Solara?', 'Can my organization train its team with Solara?'), a: text('Hoy cada persona compra su curso y lo sigue desde el celular o la computadora. La capacitación de equipos y el diseño de programas para campamentos, centros de naturaleza, escuelas y programas juveniles llegan pronto: escríbenos y te contamos.', 'Today each person buys their own course and follows it from a phone or computer. Staff training and program design for camps, nature centers, schools and youth programs are coming soon: write to us and we will tell you more.'),
        soon: text('Cuando se abran los pagos, cada persona podrá comprar su curso y seguirlo desde el celular o la computadora. La capacitación de equipos y el diseño de programas para campamentos, centros de naturaleza, escuelas y programas juveniles llegan pronto: escríbenos y te contamos.', 'When payments open, each person will be able to buy their own course and follow it from a phone or computer. Staff training and program design for camps, nature centers, schools and youth programs are coming soon: write to us and we will tell you more.') },
    { q: text('¿Se requiere experiencia previa en trabajo de campo?', 'Do I need previous fieldwork experience?'), a: text('No. Los cursos de nivel inicial parten desde la planificación previa a la salida hasta la redacción estructurada del primer registro.', 'No. The beginner courses go from planning before the outing to writing your first structured record.') },
    { q: text('¿Cómo pago?', 'How do I pay?'), a: text('Pagas cada curso por separado, con PayPal o con tarjeta a través de PayPal. Cada pago desbloquea solo el curso que compraste: no hay membresías ni suscripciones.', 'You pay for each course separately, with PayPal or card through PayPal. Each payment unlocks only the course you bought; there are no memberships or subscriptions.'),
        note: text('Los pagos se abren pronto: todavía no se puede comprar, pero puedes guardar cursos en tu carrito.', 'Payments open soon: you can’t buy yet, but you can save courses in your cart.') }
];

// Los textos de estas preguntas que antes se cambiaban sueltos en «Textos del sitio», por su original en inglés.
const FAQ_TEXTS = new Set(FAQ.flatMap(({ q, a, soon, note }) => [q, a, soon, note].filter(Boolean).map(({ en }) => en)));
export const withoutFaqTexts = (texts = {}) => Object.fromEntries(Object.entries(texts).filter(([key]) => !FAQ_TEXTS.has(key)));

// Las preguntas como están hoy: la lista guardada en el panel o, si no hay, las originales con los textos que ya se les cambiaron.
export function currentFaq({ faq = null, texts = {} } = {}) {
    if (faq?.length) return faq;
    const now = (value) => value && (Object.hasOwn(texts, value.en) ? { es: texts[value.en].es, en: texts[value.en].en } : value);
    return FAQ.map(({ q, a, soon, note }) => {
        const [answer, extra] = [now(a), now(note)];
        return { q: now(q), a: answer, soon: extra ? text(`${answer.es} ${extra.es}`, `${answer.en} ${extra.en}`) : now(soon) ?? null };
    });
}
export const faqChanged = ({ faq = null, texts = {} } = {}) => Boolean(faq?.length) || Object.keys(texts).some((key) => FAQ_TEXTS.has(key));

// El interior de #faq. Los dos idiomas van en data-*, como en el resto de la página: app.js los cambia sin pedir nada.
export function faqHtml(items, { paySoon = false, lang = 'en' } = {}) {
    const both = (value) => `data-en="${esc(value.en)}" data-es="${esc(value.es)}"`;
    return items.map(({ q, a, soon }, index) => `<details${index ? '' : ' open'}><summary ${both(q)}>${esc(q[lang])}</summary><p ${both(a)}${soon ? ` data-soon-en="${esc(soon.en)}" data-soon-es="${esc(soon.es)}"` : ''}>${esc((paySoon && soon ? soon : a)[lang])}</p></details>`).join('');
}

// Lo que leen los buscadores (schema.org → FAQPage), listo para ir dentro de un <script>.
export const faqData = (items, { paySoon = false, lang = 'en' } = {}) => JSON.stringify({
    '@context': 'https://schema.org', '@type': 'FAQPage', inLanguage: lang,
    mainEntity: items.map(({ q, a, soon }) => ({ '@type': 'Question', name: q[lang], acceptedAnswer: { '@type': 'Answer', text: (paySoon && soon ? soon : a)[lang] } }))
}).replace(/</g, '\\u003c');

// ---------- Testimonios y opiniones ----------

// Testimonios de EJEMPLO: no son personas reales. Se muestran con la etiqueta «Ejemplo».
export const testimonials = [
    {
        role: ['Coordinación académica', 'Academic coordinator'], context: ['Colegio de secundaria', 'Secondary school'], image: 'field',
        quote: ['«El grupo volvió con preguntas propias y un cuaderno que pudimos revisar en clase.»', '“The group came back with their own questions and a notebook we could review in class.”'],
        label: ['Resultado', 'Outcome'], result: ['Gira educativa', 'Field trip']
    },
    {
        role: ['Estudiante', 'Student'], context: ['Curso de biodiversidad', 'Biodiversity course'], image: 'biodiversity',
        quote: ['«Aprendí a comparar dos recorridos sin quedarme solo con la primera impresión.»', '“I learned to compare two walks instead of sticking to my first impression.”'],
        label: ['Aprendió a', 'Learned to'], result: ['Comparar observaciones', 'Compare observations']
    },
    {
        role: ['Familia', 'Family'], context: ['Programa vacacional', 'Holiday program'], image: 'forest',
        quote: ['«Sabíamos en todo momento quién acompañaba al grupo y qué actividad tocaba.»', '“We always knew who was with the group and what activity came next.”'],
        label: ['Valoró', 'Valued'], result: ['Supervisión clara', 'Clear supervision']
    },
    {
        role: ['Joven CIT', 'CIT participant'], context: ['Ruta de liderazgo', 'Leadership pathway'], image: 'trail',
        quote: ['«Coordinar un tramo del sendero me ayudó a escuchar más al equipo.»', '“Leading part of the trail helped me listen more to the team.”'],
        label: ['Practicó', 'Practiced'], result: ['Liderazgo de grupo', 'Group leadership']
    }
];

// Traen «» o “”: la comilla grande de la tarjeta ya las indica.
const bare = (value) => value.replace(/^[«“"]\s*/, '').replace(/\s*[»”"]$/, '');
export const sampleTestimonials = (samples = testimonials) => samples.map(({ quote, role, context }) => ({ quote: text(bare(quote[0]), bare(quote[1])), who: text(...role), context: text(...context), example: true }));

// Qué sale en la portada. En cuanto hay algo real (una opinión publicada o un testimonio sin la marca de ejemplo), los ejemplos se van.
export function homeQuotes({ samples = testimonials, testimonials = null, reviews = [] }) {
    const list = testimonials ?? sampleTestimonials(samples);
    const real = list.filter((item) => !item.example);
    if (!real.length && !reviews.length) return { real: false, rewarded: false, items: list };
    return { real: true, rewarded: reviews.some((review) => review.rewarded), items: [...reviews.map((review) => ({ review })), ...real] };
}

// Cómo firma una persona su opinión: «Ana Mora, Bióloga» (la profesión, si la dio en su perfil), «Ana M.» o nada. Sin apellido aparte, la inicial es la de la segunda palabra.
export function signName({ first = '', last = '', full = '', profession = '' }, signature) {
    if (signature === 'full') return [full || `${first ?? ''} ${last ?? ''}`, profession].map((part) => String(part ?? '').trim()).filter(Boolean).join(', ');
    if (signature !== 'short') return '';
    const [one = '', two = ''] = String(full).trim().split(/\s+/);
    const [name, initial] = last ? [String(first).trim() || one, String(last).trim()] : [one, two];
    return `${name}${initial ? ` ${[...initial][0].toUpperCase()}.` : ''}`;
}

// ---------- Títulos con palabras resaltadas ----------

// «*Learn* real-world skills»: lo que va entre asteriscos se resalta. Un salto de línea parte el título; con `band`, lo que sigue va
// en la franja de color del encabezado de oportunidades.
export function richTitle(value, { band = false } = {}) {
    const lines = String(value ?? '').split(/\r?\n/).map((line) => esc(line).replace(/\*([^*]+)\*/g, '<em>$1</em>'));
    return band ? [lines[0], ...lines.slice(1).map((line) => `<span>${line}</span>`)].join(' ') : lines.join('<br>');
}
