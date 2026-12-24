// Teclado del celular (portada y campus). Al abrirse tapa media pantalla y casi ningún navegador se lo cuenta a la página: lo que
// está fijo abajo queda detrás o estorba justo encima. Mientras se escribe, <html> lleva «data-keyboard» y dos medidas para los
// estilos: --keyboard, lo que tapa abajo, y --seen, el alto que queda a la vista. En la tableta y la computadora no hace nada.
const phone = matchMedia('screen and (max-width: 640px)');
const root = document.documentElement;
const view = window.visualViewport;
let [wide, tall, frame] = [0, 0, 0];

function measure() {
    // El alto sin teclado: hay navegadores que, en vez de taparla, achican la página.
    if (innerWidth !== wide) [wide, tall] = [innerWidth, 0];
    tall = Math.max(tall, innerHeight);
    const field = document.activeElement;
    const seen = view ? view.height * view.scale : innerHeight; // acercada con los dedos también se ve menos, y no es el teclado
    const open = phone.matches && Boolean(field?.matches('input, textarea')) && tall - seen > 120;
    const opened = open && !root.hasAttribute('data-keyboard');
    root.toggleAttribute('data-keyboard', open);
    if (!open) { for (const name of ['--keyboard', '--seen']) root.style.removeProperty(name); return; }
    root.style.setProperty('--keyboard', `${view ? Math.max(0, Math.round(innerHeight - view.height - view.offsetTop)) : 0}px`);
    root.style.setProperty('--seen', `${Math.round(seen)}px`);
    // La ventana (o las notas de la clase) subió encima del teclado: lo que se escribe sigue a la vista.
    if (opened && field.closest('dialog, .help-panel, .ws-outline')) field.scrollIntoView({ block: 'nearest' });
}
const soon = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); };

for (const type of ['resize', 'scroll']) view?.addEventListener(type, soon);
addEventListener('resize', soon);
for (const type of ['focusin', 'focusout']) document.addEventListener(type, soon);
measure();

// Los buscadores filtran mientras se escribe: «Buscar» cierra el teclado para ver lo que salió.
document.addEventListener('keyup', (event) => {
    if (event.key === 'Enter' && root.hasAttribute('data-keyboard') && event.target.matches('[type="search"]')) event.target.blur();
});
