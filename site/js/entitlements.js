// Acceso a los cursos: qué clases se pueden ver. Un curso se desbloquea cuando hay un pago a su
// nombre (o acceso gratuito). Sin pago solo se ven las primeras `access.freePreviewLessons` clases.
// DEMOSTRACIÓN: los pagos de la cuenta de demostración vienen de data.js y los que se hacen en
// checkout.html («Simular pago aprobado») se guardan solo en este navegador.
// IMPORTANTE: en un sitio estático esto es un bloqueo de la interfaz. Los archivos .mp4 siguen
// siendo públicos; para protegerlos de verdad hace falta un servidor que verifique el pago y
// entregue enlaces firmados (por ejemplo, Cloudflare Stream o R2 con un Worker).
import { demoAccount, findCourse, access, isForSale, saleState, backend, account } from './data.js';
import { getSession, readProgress, tr } from './ui.js';
import { addMonths } from './access-period.js';

const ordersKey = 'solara-demo-orders';

export const readOrders = () => {
    try {
        const stored = JSON.parse(localStorage.getItem(ordersKey));
        return Array.isArray(stored) ? stored : [];
    } catch {
        return [];
    }
};

// Pagos de la cuenta: los de la demostración y los hechos en este navegador.
// Con servidor: solo las compras reales de la cuenta (las que vienen de /api/me).
export const purchases = () => (backend ? account.purchases.filter((purchase) => purchase.status === 'paid') : [...demoAccount.purchases, ...readOrders()]);
export const freeAccess = () => demoAccount.freeAccess;

export function ownedIds() {
    if (!getSession()) return new Set();
    if (backend) return new Set(account.enrollments.map((entry) => entry.course));
    return new Set([...purchases().filter((purchase) => purchase.status === 'paid').map((purchase) => purchase.course), ...freeAccess()]);
}

// Hasta qué día se ven las clases de un curso comprado («2027-11-04»); vacío si su acceso no vence (beca, equipo o curso gratis).
export function accessUntil(courseId) {
    if (backend) return account.enrollments.find((entry) => entry.course === courseId)?.expiresAt?.slice(0, 10) ?? '';
    const bought = purchases().find((purchase) => purchase.course === courseId && purchase.status === 'paid')?.date;
    if (!bought) return '';
    const launch = findCourse(courseId)?.launchDate ?? '';
    return addMonths(launch > bought ? launch : bought);
}

export const hasAccess = (courseId) => ownedIds().has(courseId);

// Un curso que ya es tuyo: en vez de «Comprar», la clase con la que sigues en el aula del campus.
// En preventa (Early Bird) las clases abren el día del lanzamiento: se lleva a «Mis cursos».
export function continueCourse(course) {
    if (saleState(course) === 'presale') {
        return { href: './campus.html#courses', label: tr('Ver en mi campus', 'See it in my campus'), short: tr('Ver en mi campus', 'My campus'), status: tr('✓ Reservado', '✓ Pre-ordered') };
    }
    const progress = readProgress();
    const total = course.lessons.length;
    const done = course.lessons.filter((_, index) => progress.has(`${course.id}:${index}`)).length;
    const next = course.lessons.findIndex((_, index) => !progress.has(`${course.id}:${index}`));
    const number = next === -1 ? 1 : next + 1;
    const label = next === -1 ? tr('Repasar el curso', 'Review the course')
        : done ? tr(`Continuar la clase ${number}`, `Continue lesson ${number}`)
        : tr('Empezar la clase 1', 'Start lesson 1');
    return { href: `./campus.html#course/${course.id}/${number}`, label, short: next === -1 ? tr('Repasar', 'Review') : done ? tr('Continuar', 'Continue') : tr('Empezar', 'Start'), status: tr('✓ Ya lo tienes', '✓ Already yours'), done, total };
}
export const previewLessons = () => Math.max(0, Number(access.freePreviewLessons) || 0);
// El servidor marca qué clases son de vista previa (`previews`); igual es él quien entrega o niega el video.
// Un Early Bird (preventa) no abre ninguna clase hasta el día del lanzamiento, aunque ya esté pagado.
export const isLessonUnlocked = (course, index) => saleState(course) !== 'presale' && (hasAccess(course.id) || (course.sample && (course.previews ? Boolean(course.previews[index]) : index < previewLessons())));

// Registra el pago (demostración) de varios cursos y los desbloquea. Devuelve los pedidos creados.
export function recordPurchase(courseIds, { method = 'PayPal', discountRate = 0 } = {}) {
    const orders = readOrders();
    const taken = new Set(purchases().map((purchase) => purchase.order));
    let number = purchases().length + 1;
    const today = new Date();
    const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const created = [];
    for (const id of courseIds) {
        const course = findCourse(id);
        if (!course || !isForSale(course) || hasAccess(id)) continue;
        let order;
        do { order = `DEMO-${String(number).padStart(4, '0')}`; number += 1; } while (taken.has(order));
        taken.add(order);
        const amount = Math.round(course.price * (1 - discountRate) * 100) / 100;
        created.push({ order, course: id, date, amount, method, status: 'paid', demo: true });
    }
    localStorage.setItem(ordersKey, JSON.stringify([...orders, ...created]));
    return created;
}
