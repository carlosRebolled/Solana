// Qué avisos saltan en la pantalla del campus. Lo apagado llega igual a la bandeja y suma en la campana. Pagos, contraseña,
// sesiones y errores siempre se muestran. Vive en las preferencias del campus («avisos:cursos»: false), que ya se guardan
// en la cuenta o, en la demostración, en este navegador.
import { $, tr } from './ui.js';
import { readPrefs, savePrefs } from './campus-activity.js';

const GROUPS = [
    ['cursos', () => tr('Cursos', 'Courses'), () => tr('Aperturas, clases nuevas y certificados.', 'Openings, new lessons and certificates.')],
    ['creditos', () => tr('Créditos y logros', 'Credits and achievements'), () => tr('Lo que ganas al estudiar.', 'What you earn as you study.')],
    ['equipo', () => tr('Mensajes del equipo', 'Team messages'), () => tr('Respuestas del chat y avisos de Solara.', 'Chat replies and notices from Solara.')]
];
export const popsUp = (group) => readPrefs()[`avisos:${group}`] !== false;

// A cuál de los tres pertenece una notificación de la bandeja; '' si siempre se muestra.
export const popupGroup = ({ group, kind }) => (['credits', 'referral'].includes(kind) ? 'creditos' : { team: 'equipo', courses: 'cursos' }[group] ?? '');

export const popupsButton = (icon) => `<button class="campus-link-btn" type="button" data-popups>${icon('bell')} ${tr('Qué salta en pantalla', 'What pops up')}</button>`;

function open() {
    $('popups-dialog')?.remove();
    const dialog = document.createElement('dialog');
    dialog.id = 'popups-dialog';
    dialog.className = 'keys-dialog popups-dialog';
    dialog.setAttribute('aria-labelledby', 'popups-title');
    dialog.innerHTML = `<div class="section-dialog-head"><h2 id="popups-title">${tr('Qué salta en pantalla', 'What pops up')}</h2>
            <button class="icon-btn" type="button" data-popups-close aria-label="${tr('Cerrar', 'Close')}">✕</button></div>
        <div class="popups-body"><p class="muted">${tr('Elige qué avisos salen encima de lo que estás leyendo. Lo que apagues te llega igual a Notificaciones.', 'Choose which notices show on top of what you are reading. Anything you turn off still arrives in Notifications.')}</p>
            <ul>${GROUPS.map(([id, name, about]) => `<li><label><input type="checkbox" data-popup="${id}"${popsUp(id) ? ' checked' : ''}><span><strong>${name()}</strong><small>${about()}</small></span></label></li>`).join('')}</ul>
            <p class="muted popups-always">${tr('Pagos, contraseña, sesiones y errores siempre se muestran.', 'Payments, password, sessions and errors always show.')}</p>
            <p class="popups-status" role="status"></p></div>`;
    dialog.addEventListener('change', ({ target }) => {
        const saved = savePrefs({ [`avisos:${target.dataset.popup}`]: target.checked ? undefined : false });
        dialog.querySelector('[role="status"]').textContent = saved ? tr('Guardado.', 'Saved.') : tr('Este navegador no pudo guardar el cambio.', 'This browser could not save the change.');
    });
    dialog.addEventListener('click', (event) => { if (event.target === dialog || event.target.closest('[data-popups-close]')) dialog.close(); });
    dialog.addEventListener('close', () => { dialog.remove(); document.querySelector('[data-popups]')?.focus(); });
    document.body.append(dialog);
    dialog.showModal();
}
export const setupPopups = () => document.addEventListener('click', (event) => { if (event.target.closest('[data-popups]')) open(); });
