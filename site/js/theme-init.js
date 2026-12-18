// Aplica el modo elegido (oscuro, negro, café o claro) y los ajustes de accesibilidad ANTES de que se pinte la
// página, para que no parpadee. Se carga como script normal en el <head> de cada página (la política
// de seguridad no permite scripts en línea). Sin elección guardada, el sitio se ve en modo oscuro.
// El botón del modo está en theme.js; la ventana de accesibilidad, en a11y.js (que guarda
// «solara-a11y» con el mismo formato que se lee aquí: cada ajuste pasa a <html data-a11y-…>).
(function () {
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
}());
