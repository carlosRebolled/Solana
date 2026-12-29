// Modelo Setting (tabla settings): ajustes del sitio guardados como JSON, con valores predeterminados.
export const SETTING_DEFAULTS = {
    salesPage: {
        path: 'observador-de-campo',
        introVideo: '',
        students: { value: 0, demo: false },
        rating: { value: 0, reviews: 0, demo: false },
        // Siete días, como dicen las condiciones de uso.
        guarantee: { days: 7, demo: false }
    },
    // Correo de ayuda (alias de info@ en Google Workspace); se cambia en el panel → Ajustes → Contacto.
    contactInfo: { email: 'support@solarafieldschool.com', phone: null, whatsapp: null, location: ['Costa Rica', 'Costa Rica'], hours: null, instagram: null, facebook: null, tiktok: null, linkedin: null },
    // Sin vista previa: todas las clases quedan bloqueadas hasta comprar (se cambia en el panel → Ajustes).
    access: { freePreviewLessons: 0 },
    // Textos fijos de las páginas cambiados en el panel: { 'Original en inglés': { es, en } } (ver site/js/texts.js).
    texts: {},
    // Preguntas frecuentes y testimonios de la portada (ver site/js/home-content.js). null: los que trae el sitio.
    faq: null,
    // Boletín: avisar por correo de cada artículo nuevo del blog (se cambia en el panel → Interesados → Boletín). `since`: desde cuándo cuentan.
    newsletterAuto: { enabled: true, since: null },
    testimonials: null,
    discountContactEmail: 'support@solarafieldschool.com',
    // Créditos (no se pueden pasar a otra persona). creditCents: cuánto vale 1 crédito al pagar, en
    // centavos; maxPercent: parte máxima del precio que se paga con créditos. El resto son los créditos
    // de cada tarea (purchasePercent: porcentaje de lo pagado que vuelve en créditos).
    rewards: {
        enabled: true, creditCents: 1, maxPercent: 50,
        profile: 50, lesson: 10, course: 200, streak: 100, review: 100, purchasePercent: 5,
        referrer: 500, referred: 500
    }
};

// Cuántas clases de cada curso se ven sin comprar.
export const previewCount = (settings) => Math.max(0, Number(settings.access?.freePreviewLessons) || 0);

export const Setting = {
    async all(db) {
        const { results } = await db.prepare('SELECT key, value FROM settings').all();
        const settings = structuredClone(SETTING_DEFAULTS);
        for (const row of results) {
            try { settings[row.key] = JSON.parse(row.value); } catch { /* valor dañado: se usa el predeterminado */ }
        }
        return settings;
    },

    save: (db, key, value, userId) => Setting.saveStatement(db, key, value, userId).run(),
    saveStatement: (db, key, value, userId) => db.prepare(`INSERT INTO settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?)
        ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`)
        .bind(key, JSON.stringify(value), new Date().toISOString(), userId)
};
