// Lo que acompaña la lectura de un artículo: el índice que marca dónde vas, las fotos verticales junto al texto y la hoja impresa.

// Marca en el índice la sección que se está leyendo: la última cuyo subtítulo ya pasó por el tercio de arriba de la pantalla. Las
// anteriores quedan como recorridas. Devuelve cómo apagarlo.
export function followIndex(root) {
    const links = [...root.querySelectorAll('.article-toc a[href^="#"]')];
    const sections = links.map((link) => document.getElementById(link.hash.slice(1)));
    if (!links.length || sections.includes(null)) return () => {};
    let current = -2;
    let waiting = 0;
    const mark = () => {
        waiting = 0;
        const line = innerHeight / 3;
        const now = sections.findLastIndex((section) => section.getBoundingClientRect().top <= line);
        if (now === current) return;
        current = now;
        links.forEach((link, index) => {
            if (index === now) link.setAttribute('aria-current', 'true'); else link.removeAttribute('aria-current');
            link.parentElement.classList.toggle('is-read', index < now);
        });
    };
    const later = () => { waiting ||= requestAnimationFrame(mark); };
    addEventListener('scroll', later, { passive: true });
    addEventListener('resize', later);
    mark();
    return () => {
        removeEventListener('scroll', later);
        removeEventListener('resize', later);
        cancelAnimationFrame(waiting);
    };
}

// Una foto más alta que ancha va a un lado y el texto corre junto a ella (.article-figure.is-tall): sola dejaba media columna vacía.
export function placeFigure(image) {
    const place = () => image.closest('figure')?.classList.toggle('is-tall', image.naturalHeight > image.naturalWidth);
    if (image.complete && image.naturalWidth) place();
    else image.addEventListener('load', place, { once: true });
}

// Imprimir el artículo. Las fotos del texto que aún no se han visto no están cargadas y saldrían en blanco: se piden antes, sin
// esperar más de cuatro segundos.
export async function printArticle(root) {
    const images = [...root.querySelectorAll('.article-figure img')];
    for (const image of images) image.loading = 'eager';
    await Promise.race([
        Promise.all(images.map((image) => image.decode().catch(() => {}))),
        new Promise((resolve) => { setTimeout(resolve, 4000); })
    ]);
    print();
}
