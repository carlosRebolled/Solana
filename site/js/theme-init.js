// Aplica el modo elegido (oscuro, negro, café o claro) y los ajustes de accesibilidad ANTES de que se pinte la
// página, para que no parpadee. Se carga como script normal en el <head> de cada página (la política
// de seguridad no permite scripts en línea). Sin elección guardada, el sitio se ve en modo oscuro.
// El botón del modo está en theme.js; la ventana de accesibilidad, en a11y.js (que guarda
// «solara-a11y» con el mismo formato que se lee aquí: cada ajuste pasa a <html data-a11y-…>).
(function () {
    // Justo después de publicar, el navegador puede tener guardada la página anterior y recibir ya el código nuevo, que no la conoce.
    // scripts/version-assets.mjs escribe aquí la versión: si la página pide otra («?v=»), se vuelve a cargar una sola vez.
    var version = '';
    var asked = /\?v=([^&]+)/.exec((document.currentScript || {}).src || '');
    try {
        if (version && asked && asked[1] !== version && sessionStorage.getItem('solara-version') !== version) {
            sessionStorage.setItem('solara-version', version);
            location.reload();
        }
    } catch (error) { /* sin almacenamiento no se recarga: podría repetirse sin fin */ }

    var root = document.documentElement;
    var theme = 'dark';
    var settings = {};
    try {
        var saved = localStorage.getItem('solara-theme');
        if (saved === 'light' || saved === 'black' || saved === 'brown') theme = saved;
        settings = JSON.parse(localStorage.getItem('solara-a11y') || '{}') || {};
    } catch (error) { /* sin almacenamiento o dato dañado: valores por defecto */ }
    root.setAttribute('data-theme', theme);
    for (var key in settings) {
        var value = settings[key];
        if (key === 'scale') {
            // Tamaño del texto a la medida (100 a 175 %).
            if (typeof value === 'number' && value > 100 && value <= 175) {
                root.setAttribute('data-a11y-scale', '');
                root.style.setProperty('--a11y-scale', String(value / 100));
            }
        } else if (value === true) root.setAttribute('data-a11y-' + key, '');
        else if (typeof value === 'string' && /^[a-z]+$/.test(value) && value !== 'normal') root.setAttribute('data-a11y-' + key, value);
    }

    // Se acaba de cambiar el idioma en una página que se carga otra vez: aparece con un fundido (theme.css). Lo escribe fadeNextPage, en feel.js.
    try {
        var from = sessionStorage.getItem('solara-language-fade');
        sessionStorage.removeItem('solara-language-fade');
        if (from !== null) {
            var strip = from.split('|')[1];
            root.setAttribute('data-language-fade', from.split('|')[0]);
            // Si el navegador sabe fundir una página con la otra, las fotos ni se mueven. Si no, o si es la misma cargada otra vez, solo aparece.
            var entry = performance.getEntriesByType('navigation')[0];
            if (window.CSSViewTransitionRule && entry && entry.type !== 'reload') {
                var blend = document.createElement('style');
                blend.textContent = '@view-transition { navigation: auto; } ::view-transition-group(root), ::view-transition-old(root), ::view-transition-new(root) { animation-duration: 600ms; animation-timing-function: ease-out; }'
                    + ' ::view-transition { pointer-events: none; }' // sin esto, los clics durante el fundido se pierden
                    + (strip ? ' body:not(:has(> .env-banner)) { border-top: ' + strip + '; }' : '');
                document.head.appendChild(blend);
                setTimeout(function () { blend.remove(); }, 1500); // solo para este cambio: los demás enlaces abren como siempre
            } else root.setAttribute('data-language-enter', '');
        }
    } catch (error) { /* sin almacenamiento: llega sin fundido */ }

    // Una bandera tocada antes de que carguen los demás archivos: se anota, y app.js abre la página en ese idioma.
    document.addEventListener('click', function (event) {
        var button = event.target.closest && event.target.closest('#language-switch [data-value]');
        try { if (button) localStorage.setItem('solara-language', JSON.stringify([button.getAttribute('data-value')])); } catch (error) { /* sin almacenamiento */ }
    }, true);

    // Si se corta la conexión a mitad de la carga, los scripts de la página no arrancan y el campus, el panel o la ficha de un curso se
    // quedaban en blanco sin decir nada. Va aquí porque este archivo ya está cargado y no depende de los demás.
    var told = false;
    document.addEventListener('error', function (event) {
        if (told || !event.target || event.target.tagName !== 'SCRIPT' || event.target.type !== 'module') return;
        told = true;
        var spanish = root.lang === 'es';
        try { spanish = (JSON.parse(localStorage.getItem('solara-language')) || [root.lang])[0] === 'es'; } catch (error) { /* el idioma de la página */ }
        var box = document.createElement('div');
        var button = document.createElement('button');
        box.id = 'load-failed';
        box.setAttribute('role', 'alert');
        box.style.cssText = 'position:fixed;z-index:1000;left:0;right:0;bottom:24px;box-sizing:border-box;width:min(26rem,calc(100vw - 32px));margin:0 auto;padding:18px 20px;border:1px solid var(--d-line-strong,#A8CBB9);border-radius:16px;background:var(--d-card,#26332F);color:var(--d-text,#F3F5ED);font:500 1rem/1.5 Inter,system-ui,sans-serif';
        box.textContent = spanish ? 'Una parte de la página no llegó a cargar. Revisa tu conexión y vuelve a cargarla.' : 'Part of this page didn’t load. Check your connection and reload it.';
        button.type = 'button';
        button.textContent = spanish ? 'Volver a cargar' : 'Reload page';
        button.style.cssText = 'display:block;margin-top:12px;padding:10px 18px;border:0;border-radius:999px;background:var(--d-accent,#D9EE92);color:var(--d-accent-ink,#005044);font:inherit;font-weight:650;cursor:pointer';
        button.addEventListener('click', function () { location.reload(); });
        box.appendChild(button);
        var show = function () { document.body.appendChild(box); };
        if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
    }, true);
}());
