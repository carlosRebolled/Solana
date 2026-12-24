// Pasos «Para practicar» de una clase: los que escribió el equipo en el panel (uno por línea) o, si no hay, los de siempre. Los usan
// el aula y la vista previa de la clase en el panel. `tr`: el del sitio o el del panel.
export function lessonSteps(own, tr) {
    const steps = String(own ?? '').split('\n').map((line) => line.trim()).filter(Boolean);
    return steps.length ? steps : [
        tr('Mira el video y pausa cuando veas algo que quieras recordar.', 'Watch the video and pause when you see something worth remembering.'),
        tr('Guárdalo en «Notas» para volver a ese minuto.', 'Save it in “Notes” to come back to that minute.'),
        tr('Al terminar, escribe en una frase qué harías distinto en tu próxima salida.', 'When you finish, write one sentence on what you would do differently on your next outing.')
    ];
}
