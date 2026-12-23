// Comparar textos sin que importen las tildes ni las mayúsculas. Lo usan el buscador de listas y la demostración.
export const plain = (text) => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Cada palabra escrita debe estar en el texto, en cualquier orden.
export function matchesText(text, search) {
    const row = plain(text);
    return plain(search).split(/\s+/).filter(Boolean).every((word) => row.includes(word));
}
