// Secciones del campus que comparten una fila del menú: adentro se pasa de una a otra con pestañas. Cada una conserva su dirección
// (#certificates, #favoritos…), así que los enlaces de los correos y de las notificaciones siguen sirviendo.
import { tr } from './ui.js';
import { campusAddress } from './addresses.js';
import { hasPassport } from './campus-space.js';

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
    } },
    // Campus directivo.
    diplomas: { name: ['Certificados y competencias', 'Certificates and skills'], tabs: {
        diplomas: [['Certificados del equipo', 'Team certificates'], ['Certificados', 'Certificates']],
        competencias: [['Competencias e impacto', 'Skills and impact'], ['Competencias e impacto', 'Skills and impact']]
    } }
};

/** La fila del menú de una sección: la suya o la de su grupo. */
export const hubOf = (view) => Object.keys(HUBS).find((hub) => view in HUBS[hub].tabs) ?? view;

/** El nombre del grupo de una sección (undefined si no está en ninguno). */
const hubName = (view) => HUBS[hubOf(view)] && tr(...HUBS[hubOf(view)].name);

// El pasaporte es solo del campus personal.
const tabsOf = (hub) => Object.entries(hub.tabs).filter(([view]) => view !== 'pasaporte' || hasPassport());

/** Las secciones de un grupo, con su nombre completo: { view, es, en } (undefined si no es un grupo). */
export const hubSections = (hub) => HUBS[hub] && tabsOf(HUBS[hub]).map(([view, [[es, en]]]) => ({ view, es, en }));

/** Las pestañas que van arriba de una sección que está en un grupo. */
export function hubTabs(view) {
    const hub = HUBS[hubOf(view)];
    if (!hub) return '';
    const links = tabsOf(hub).map(([id, [, short]]) => `<a href="${campusAddress(`#${id}`)}"${id === view ? ' aria-current="page"' : ''}>${tr(...short)}</a>`);
    return `<nav class="hub-tabs" aria-label="${hubName(view).replace('&', '&amp;')}">${links.join('')}</nav>`;
}
