// Ventana «Invita y gana» de la portada: aparece cada vez que se abre o se recarga la portada, al
// segundo y medio. A quien llega con un enlace de invitación (?ref=…) le cuenta su premio. Se cierra con «Ahora no», la ✕, Esc o tocando fuera. Las reglas son las del panel.
import { backend, account } from './data.js';
import { tr, getSession, onLanguage } from './ui.js';
import { rules, captureReferral, pendingReferral, creditState, inviteCard, setupInviteCopy } from './rewards.js';

// Solo para las pruebas automáticas: con esta clave guardada la ventana no sale (tapa la portada).
const offKey = 'solara-referral-off';
captureReferral();
setupInviteCopy();

const off = () => { try { return localStorage.getItem(offKey) !== null; } catch { return false; } };
const signedIn = () => (backend ? Boolean(account.user) : Boolean(getSession()));

let dialog = null;
function content() {
    const invited = Boolean(pendingReferral()) && !signedIn();
    const code = signedIn() ? creditState().code : null;
    const signupHref = backend ? './login.html#crear' : './login.html';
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
    });
    dialog.addEventListener('close', () => { dialog.remove(); dialog = null; });
    dialog.showModal();
    dialog.querySelector('.rw-button')?.focus();
}

onLanguage(() => { if (dialog) dialog.innerHTML = content(); });

// En cada carga de la portada, cuando ya se ve la página. Si en ese momento hay otra ventana abierta
// (por ejemplo el carrito), sale cuando esa se cierre.
if (!off() && rules.enabled) {
    setTimeout(function tryOpen() {
        if (document.querySelector('dialog[open]')) setTimeout(tryOpen, 1000);
        else open();
    }, 1500);
}
