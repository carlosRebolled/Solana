// Llena en la ventana de un artículo lo que el blog pide para publicarlo o programarlo (site/js/editorial-rules.js).
export async function fillEditorial(form) {
    const texts = { keyword: 'tide pools', sources: 'Example field guide', seo_title_en: 'Tide pools', seo_description_en: 'When to visit a tide pool.', image_alt_en: 'A tide pool' };
    await form.evaluate((node, values) => {
        const put = (name, value) => { const input = node.elements[name]; if (!input || input.value) return; input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); };
        for (const [name, value] of Object.entries(values)) put(name, value);
        put('evidence', 'medium');
        node.elements.approved.checked = true;
    }, texts);
}
