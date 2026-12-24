// Ordenar una lista arrastrando, con el ratón o con el dedo. Cada fila tiene un asa ([data-grip]) y la fila se va acomodando entre
// las demás mientras se mueve. Los botones de subir y bajar siguen ahí para el teclado: el asa no recibe el cursor.
// `list`: selector de la lista dentro de `root` (se busca cada vez, porque la lista se vuelve a dibujar). `item`: selector de las filas.
// `onDrop(ids)`: el orden nuevo, con el `data-id` de cada fila. Solo se llama si cambió.
export function bindDragOrder(root, { list, item, onDrop }) {
    root.addEventListener('pointerdown', (start) => {
        const grip = start.target.closest('[data-grip]');
        const row = grip?.closest(item);
        const box = row?.closest(list);
        if (!box || start.button !== 0) return;
        start.preventDefault();
        const rows = () => [...box.children].filter((child) => child.matches(item));
        const ids = () => rows().map((child) => child.dataset.id);
        const [before, after] = [ids(), row.nextSibling];
        let y = start.clientY;
        let moving = false;
        let frame = 0;
        const place = () => {
            const next = rows().filter((other) => other !== row).find((other) => { const { top, height } = other.getBoundingClientRect(); return y < top + height / 2; }) ?? null;
            if (next !== row.nextElementSibling && next !== row) box.insertBefore(row, next);
        };
        // Cerca del borde de la pantalla, la página sube o baja sola.
        const scroll = () => {
            const speed = y < 90 ? -10 : y > innerHeight - 90 ? 10 : 0;
            if (speed) { scrollBy(0, speed); place(); }
            frame = requestAnimationFrame(scroll);
        };
        const onMove = (event) => {
            if (event.pointerId !== start.pointerId) return;
            y = event.clientY;
            if (!moving && Math.abs(y - start.clientY) < 5) return;
            if (!moving) { moving = true; row.classList.add('is-moving'); box.classList.add('is-sorting'); frame = requestAnimationFrame(scroll); }
            place();
        };
        const end = (keep) => {
            cancelAnimationFrame(frame);
            row.classList.remove('is-moving');
            box.classList.remove('is-sorting');
            document.removeEventListener('pointermove', onMove);
            document.removeEventListener('pointerup', onUp);
            document.removeEventListener('pointercancel', onCancel);
            document.removeEventListener('keydown', onKey, true);
            if (!moving) return;
            if (!keep) box.insertBefore(row, after);
            else if (ids().join() !== before.join()) onDrop(ids());
        };
        const onUp = (event) => { if (event.pointerId === start.pointerId) end(true); };
        const onCancel = (event) => { if (event.pointerId === start.pointerId) end(false); };
        const onKey = (event) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); end(false); } };
        document.addEventListener('pointermove', onMove);
        document.addEventListener('pointerup', onUp);
        document.addEventListener('pointercancel', onCancel);
        document.addEventListener('keydown', onKey, true);
    });
}
