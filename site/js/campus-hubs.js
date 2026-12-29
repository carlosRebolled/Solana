// Secciones del campus que comparten una fila del menú: adentro se pasa de una a otra con pestañas. Cada una conserva su dirección
// (#certificates, #favoritos…), así que los enlaces de los correos y de las notificaciones siguen sirviendo.
import { tr } from './ui.js';
import { campusAddress } from './addresses.js';

// La clave es la sección que abre la fila del menú. Cada pestaña: [nombre completo, nombre corto], en español y en inglés.
const HUBS = {
    progreso: { name: ['Progreso y credenciales', 'Credentials & Progress'], tabs: {
        progreso: [['Mi progreso', 'My progress'], ['Progreso', 'Progress']],
        pasaporte: [['Pasaporte de campo', 'Field passport'], ['Pasaporte', 'Passport']],
        historial: [['Historial académico', 'Academic record'], ['Historial', 'Record']],
        certificados: [['Certificados', 'Certificates'], ['Certificados', 'Certificates']]
    } },
    notas: { name: ['Notas y guardados', 'Notes & Saved'], tabs: {
        notas: [['Mis notas', 'My notes'], ['Notas', 'Notes']],
        favoritos: [['Mis favoritos', 'My favorites'], ['Favoritos', 'Favorites']]
    } },
    pagos: { name: ['Pagos y créditos', 'Billing & Credits'], tabs: {
        pagos: [['Pagos y facturación', 'Payments and billing'], ['Pagos', 'Billing']],
        creditos: [['Mis créditos', 'My credits'], ['Créditos', 'Credits']]
    } }
};

/** La fila del menú de una sección: la suya o la de su grupo. */
export const hubOf = (view) => Object.keys(HUBS).find((hub) => view in HUBS[hub].tabs) ?? view;

/** El nombre del grupo de una sección (undefined si no está en ninguno). */
const hubName = (view) => HUBS[hubOf(view)] && tr(...HUBS[hubOf(view)].name);

/** Las secciones de un grupo, con su nombre completo: { view, es, en } (undefined si no es un grupo). */
export const hubSections = (hub) => HUBS[hub] && Object.entries(HUBS[hub].tabs).map(([view, [[es, en]]]) => ({ view, es, en }));

/** Las pestañas que van arriba de una sección que está en un grupo. */
export function hubTabs(view) {
    const hub = HUBS[hubOf(view)];
    if (!hub) return '';
    const links = Object.entries(hub.tabs).map(([id, [, short]]) => `<a href="${campusAddress(`#${id}`)}"${id === view ? ' aria-current="page"' : ''}>${tr(...short)}</a>`);
    return `<nav class="hub-tabs" aria-label="${hubName(view).replace('&', '&amp;')}">${links.join('')}</nav>`;
}
