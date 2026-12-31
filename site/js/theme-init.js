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

    // Una foto que no carga no deja el ícono roto del navegador: en su lugar queda un cuadro con los colores del modo, el aviso y el nombre
    // de lo que era. El aviso va siempre en inglés, a pedido de la dirección, y el título del curso también (window.solaraEnglishTitle, de ui.js).
    // La imagen sigue siendo la misma, así conserva su lugar y su tamaño. Al volver la conexión se intenta otra vez.
    var missing = []; // { image, src, srcset, alt, name }
    var plain = function (text) { return String(text).replace(/[&<>"]/g, function (sign) { return '&#' + sign.charCodeAt(0) + ';'; }); };
    var isLost = function (image) { return missing.some(function (entry) { return entry.image === image; }); };
    // El nombre es el título de la tarjeta donde está la foto; si no hay, lo que decía su descripción.
    var nameOf = function (image) {
        for (var node = image.parentElement, up = 0; node && up < 6 && !/^(MAIN|BODY)$/.test(node.tagName); node = node.parentElement, up++) {
            var title = node.querySelector('h1, h2, h3, h4, strong');
            if (title && title.textContent.trim()) return title.textContent.trim().replace(/\s+/g, ' ');
        }
        return image.getAttribute('alt') || '';
    };
    var draw = function (entry) {
        var image = entry.image;
        var width = Math.round(image.clientWidth || Number(image.getAttribute('width')) || 0);
        var height = Math.round(image.clientHeight || Number(image.getAttribute('height')) || 0);
        var look = getComputedStyle(image);
        var color = function (name, other) { return plain(look.getPropertyValue(name).trim() || other); };
        var roomy = width >= 130 && height >= 70; // en una miniatura no cabe texto, y el nombre ya está al lado
        var text = roomy ? '<foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;height:100%;padding:' + (height > 110 ? '34px' : '8px') + ' 16px 8px;text-align:center;font-family:Inter,system-ui,sans-serif;line-height:1.35">'
            + '<span style="color:' + color('--d-muted', '#A9B8AF') + ';font-size:13px">Image not available</span>'
            + '<b style="display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:' + (height > 110 ? 3 : 2) + ';overflow:hidden;color:' + color('--d-text', '#F3F5ED') + ';font-size:15px;font-weight:600">' + plain(entry.name) + '</b></div></foreignObject>'
            : '<g transform="translate(' + (width / 2 - 10) + ' ' + (height / 2 - 10) + ')" fill="none" stroke="' + color('--d-muted', '#A9B8AF') + '" stroke-width="1.5" stroke-linejoin="round"><path d="M2 4h16v12H2zM3 15l5-6 4 4 2-2 4 4"/></g>';
        var picture = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '"><rect width="100%" height="100%" fill="' + color('--d-alt', '#26332F') + '"/>' + text + '</svg>');
        if (image.src !== picture) image.src = picture;
    };
    var sizes = window.ResizeObserver && new ResizeObserver(function (changes) {
        changes.forEach(function (change) { missing.forEach(function (entry) { if (entry.image === change.target) draw(entry); }); });
    });
    var restore = function (entry) {
        if (sizes) sizes.unobserve(entry.image);
        entry.image.removeAttribute('data-missing');
        if (entry.alt === null) entry.image.removeAttribute('alt'); else entry.image.alt = entry.alt;
        if (entry.srcset) entry.image.setAttribute('srcset', entry.srcset);
        entry.image.setAttribute('src', entry.src);
    };
    var replace = function (image) {
        var src = image.getAttribute('src') || '';
        // Los dibujos del encabezado y del pie son adorno; lo que la persona acaba de elegir (blob:) lo atiende su formulario.
        if (!image.isConnected || !image.complete || image.naturalWidth || !src || /^(data|blob):/.test(src) || isLost(image) || image.closest('header, footer, .brand')) return;
        missing = missing.filter(function (entry) { return entry.image.isConnected; });
        var name = nameOf(image);
        var entry = { image: image, src: src, srcset: image.getAttribute('srcset'), alt: image.getAttribute('alt'), name: window.solaraEnglishTitle ? window.solaraEnglishTitle(name) : name };
        missing.push(entry);
        image.removeAttribute('srcset');
        image.setAttribute('data-missing', '');
        if (entry.alt) image.alt = 'Image not available: ' + entry.name; // con alt vacío, el nombre ya se lee en la tarjeta
        draw(entry);
        if (sizes) sizes.observe(image);
    };
    // Primero actúa quien ya tiene su propia salida (otra foto, quitar el cuadro): por eso espera un momento.
    document.addEventListener('error', function (event) {
        if (event.target && event.target.tagName === 'IMG') setTimeout(replace, 60, event.target);
    }, true);
    new MutationObserver(function () { missing.forEach(function (entry) { if (entry.image.isConnected) draw(entry); }); }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    addEventListener('online', function () { missing.splice(0).forEach(restore); });
}());
