// Fechas que otras partes del campus llevan al calendario (#calendar): tareas de los cursos, llamadas con el equipo…
// Cada una se registra con `addDates` y devuelve su lista cada vez que el calendario se dibuja:
// { id, date: 'AAAA-MM-DD', at: Date | null, end: Date | null, kind: 'assignment' | 'lesson' | 'due' | 'ready' | 'call', title, text, href, done, late, link }.
// `date` es el día en este dispositivo; `at` y `end`, solo si tiene hora. `link` es la dirección para entrar a una llamada.
const sources = new Map();
export const addDates = (name, read) => { sources.set(name, read); };

// Si una parte falla, el calendario sigue mostrando las demás.
export const extraDates = () => [...sources.values()].flatMap((read) => { try { return read() ?? []; } catch (error) { console.error(error); return []; } });

// Para avisar que una lista cambió: el calendario y el inicio se vuelven a dibujar.
export const datesChanged = () => { dispatchEvent(new CustomEvent('solara:dates')); };
