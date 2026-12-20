// Clases completadas del campus: la lista «curso:índice» que guarda el navegador, como [curso, posición].
export function progressEntries(value) {
    let list = [];
    try { list = value ? JSON.parse(value) : []; } catch { list = []; }
    return (Array.isArray(list) ? list : [])
        .map((item) => String(item).match(/^([a-z0-9-]+):(\d+)$/))
        .filter(Boolean)
        .slice(0, 2000)
        .map(([, course, index]) => [course, Number(index) + 1]);
}
