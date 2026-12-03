// Aplica el modo elegido (claro u oscuro) ANTES de que se pinte la página, para que no parpadee.
// Se carga como script normal en el <head> de cada página (la política de seguridad no permite
// scripts en línea). Sin elección guardada, el sitio se ve en modo oscuro. El botón para cambiarlo
// está en theme.js.
(function () {
    var theme = 'dark';
    try {
        if (localStorage.getItem('solara-theme') === 'light') theme = 'light';
    } catch (error) { /* sin almacenamiento: modo oscuro */ }
    document.documentElement.setAttribute('data-theme', theme);
}());
