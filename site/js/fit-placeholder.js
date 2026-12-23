// Texto de ejemplo de un buscador. `texts` devuelve los textos en el idioma de la página, del más largo al más corto, y
// se pone el primero que cabe entero. Se revisa otra vez si cambia el idioma, el ancho o el tamaño del texto, y cuando
// terminan de cargar las letras.
let ruler;

export function fitPlaceholder(input, texts) {
    const fit = () => {
        const options = texts();
        const style = getComputedStyle(input);
        ruler ??= document.createElement('canvas').getContext('2d');
        ruler.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        const room = input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        input.placeholder = options.find((text) => ruler.measureText(text).width <= room) ?? options.at(-1);
    };
    fit();
    if ('ResizeObserver' in window) new ResizeObserver(fit).observe(input);
    document.addEventListener('solara:language', fit);
    document.addEventListener('solara:a11y', fit);
    document.fonts?.ready.then(fit);
}
