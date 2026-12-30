// Contesta sola la ventana propia para preguntar (site/js/ask.js) y guarda lo que dijo. `answer.accept` = si sigue adelante
// (con algo sin guardar, sale sin guardarlo) o cancela. Sirve antes o después de abrir la página.
export async function answerAsk(page) {
    const answer = { accept: true, asked: [] };
    await page.exposeBinding('solaraAsk', (source, text) => { answer.asked.push(text); return typeof answer.accept === 'function' ? answer.accept(text) : answer.accept; });
    const watch = () => new MutationObserver((changes) => {
        for (const box of changes.flatMap((change) => [...change.addedNodes]).filter((node) => node.matches?.('dialog.ask'))) {
            const text = [...box.querySelectorAll('h2, p')].map((node) => node.textContent).join(' ');
            window.solaraAsk(text).then((accept) => box.querySelector(accept ? '.is-danger, .is-primary' : '.is-cancel').click());
        }
    }).observe(document, { childList: true, subtree: true });
    await page.addInitScript(watch);
    await page.evaluate(watch);
    return answer;
}
