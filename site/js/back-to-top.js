// Botón «Subir» abajo a la izquierda (el de Ayuda va a la derecha). Aparece al bajar por la página y
// lleva arriba de golpe. Solo en las páginas con el encabezado del sitio, no en el campus ni el panel.
const SHOW_AFTER = 600;

export function setupBackToTop(tr) {
    if (!document.querySelector('.top.d-top') || document.querySelector('.campus-shell, .adm-shell, .player-page')) return null;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'back-to-top';
    button.hidden = true;
    const label = () => {
        button.setAttribute('aria-label', tr('Subir al inicio de la página', 'Back to top of the page'));
        button.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg><span>${tr('Subir', 'Top')}</span>`;
    };
    label();
    document.body.append(button);
    const update = () => { button.hidden = scrollY < SHOW_AFTER; };
    addEventListener('scroll', update, { passive: true });
    update();
    button.addEventListener('click', () => {
        const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
        scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
        // El foco vuelve al principio para quien usa el teclado.
        document.querySelector('.top.d-top .d-brand')?.focus({ preventScroll: true });
    });
    return { button, label };
}
