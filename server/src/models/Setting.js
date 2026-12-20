// Modelo Setting (tabla settings): ajustes del sitio guardados como JSON, con valores predeterminados.
export const SETTING_DEFAULTS = {
    salesPage: {
        path: 'observador-de-campo',
        introVideo: '',
        students: { value: 0, demo: false },
        rating: { value: 0, reviews: 0, demo: false },
        guarantee: { days: 14, demo: false }
    },
    // Correo de ayuda (alias de info@ en Google Workspace); se cambia en el panel → Ajustes → Contacto.
    contactInfo: { email: 'support@solarafieldschool.com', phone: null, whatsapp: null, location: ['Costa Rica', 'Costa Rica'], hours: null, instagram: null, facebook: null },
    // Sin vista previa: todas las clases quedan bloqueadas hasta comprar (se cambia en el panel → Ajustes).
    access: { freePreviewLessons: 0 },
    discountContactEmail: 'support@solarafieldschool.com'
};

export const SETTING_KEYS = Object.keys(SETTING_DEFAULTS);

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

    save: (db, key, value, userId) => db.prepare(`INSERT INTO settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?)
        ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`)
        .bind(key, JSON.stringify(value), new Date().toISOString(), userId).run()
};
