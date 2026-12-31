// Ventana «Invita y gana» de la portada: aparece a la 4.ª vez que se abre o se recarga, al segundo y medio, y en cada carga siguiente
// hasta que se cierra. Al cerrarla («Ahora no», la ✕, Esc o tocando fuera) la cuenta vuelve a cero. A quien llega con un enlace de
// invitación (?ref=…) le sale siempre y le cuenta su premio. Espera si la persona está escribiendo. Las reglas son las del panel.
import { backend, account } from './data.js';
import { tr, getSession, onLanguage } from './ui.js';
import { rules, captureReferral, pendingReferral, creditState, inviteCard, setupInviteCopy } from './rewards.js';

// Solo para las pruebas automáticas: con esta clave guardada la ventana no sale (tapa la portada).
const offKey = 'solara-referral-off';
captureReferral();
setupInviteCopy();

const off = () => { try { return localStorage.getItem(offKey) !== null; } catch { return false; } };
// Cuenta las cargas de la portada en este navegador desde que se cerró la ventana.
const visitsKey = 'solara-referral-visits';
const EVERY = 4;
function countVisit() {
    try {
        const visits = (Number(localStorage.getItem(visitsKey)) || 0) + 1;
        localStorage.setItem(visitsKey, String(visits));
        return visits;
    } catch { return 1; } // sin almacenamiento no se puede contar: no sale
}
const startOver = () => { try { localStorage.setItem(visitsKey, '0'); } catch { /* sin almacenamiento no hay cuenta */ } };
const signedIn = () => (backend ? Boolean(account.user) : Boolean(getSession()));

let dialog = null;
function content() {
    const invited = Boolean(pendingReferral()) && !signedIn();
    const code = signedIn() ? creditState().code : null;
    const signupHref = backend ? './login.html#sign-up' : './login.html';
    const later = `<button class="rw-later" type="button" data-rw-close>${tr('Ahora no', 'Not now')}</button>`;
    return `<button class="rw-close" type="button" data-rw-close aria-label="${tr('Cerrar', 'Close')}"><span aria-hidden="true">✕</span></button>
        ${inviteCard({ code, invited, signupHref, titleId: 'rw-dialog-title', footer: later })}`;
}

function open() {
    if (dialog || !rules.enabled || document.querySelector('dialog[open]')) return;
    dialog = document.createElement('dialog');
    dialog.className = 'rw-dialog';
    dialog.id = 'referral-dialog';
    dialog.setAttribute('aria-labelledby', 'rw-dialog-title');
    dialog.innerHTML = content();
    document.body.append(dialog);
    dialog.addEventListener('click', (event) => {
        // Un toque fuera de la tarjeta (en el fondo) también la cierra.
        if (event.target.closest('[data-rw-close]') || event.target === dialog) dialog.close();
        else if (event.target.closest('a')) startOver(); // fue a crear su cuenta: tampoco le sale otra vez al volver
    });
    dialog.addEventListener('close', () => { startOver(); dialog.remove(); dialog = null; });
    dialog.showModal();
    dialog.querySelector('.rw-button')?.focus();
}

onLanguage(() => { if (dialog) dialog.innerHTML = content(); });

// En cada carga de la portada, cuando ya se ve la página. Si en ese momento hay otra ventana abierta
// (por ejemplo el carrito), sale cuando esa se cierre. Tampoco interrumpe a quien escribe: con el cursor en un
// campo (el buscador, un formulario) o recién pulsada una tecla, espera. Si saliera, lo que se sigue
// escribiendo se perdería y un Enter abriría el enlace de la ventana.
const QUIET = 2000;
let lastKey = -QUIET;
addEventListener('keydown', () => { lastKey = performance.now(); }, true);
const busy = () => Boolean(document.querySelector('dialog[open]') || document.activeElement?.closest('input, textarea, select, [contenteditable]'))
    || performance.now() - lastKey < QUIET;
const arrivedInvited = new URLSearchParams(location.search).has('ref');
if (!off() && rules.enabled && (countVisit() >= EVERY || arrivedInvited)) {
    setTimeout(function tryOpen() {
        if (busy()) setTimeout(tryOpen, 1000);
        else open();
    }, 1500);
}
