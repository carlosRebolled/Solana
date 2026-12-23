// Clases completadas del campus. El navegador guarda una lista de «curso:índice» (el índice empieza en 0).

// La lista sin repetidos ni textos que no son una clase (máximo 2000).
export function progressList(value) {
    let list = [];
    try { list = value ? JSON.parse(value) : []; } catch { list = []; }
    return [...new Set((Array.isArray(list) ? list : []).map(String).filter((item) => /^[a-z0-9-]+:\d{1,5}$/.test(item)))].slice(0, 2000);
}

// La misma lista como [curso, posición] (la posición empieza en 1, como en la base de datos).
export const progressEntries = (value) => progressList(value).map((item) => {
    const [course, index] = item.split(':');
    return [course, Number(index) + 1];
});
