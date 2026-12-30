-- Biblioteca de fuentes del blog: cada fuente se guarda una vez, con los seis criterios que ya se revisaron, y se usa en varios artículos.
CREATE TABLE sources (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    author TEXT NOT NULL DEFAULT '',
    year INTEGER,
    url TEXT NOT NULL DEFAULT '',
    origin TEXT NOT NULL DEFAULT '',
    topic TEXT NOT NULL DEFAULT '',
    supports TEXT NOT NULL DEFAULT '',
    checks TEXT NOT NULL DEFAULT '',
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX sources_url ON sources (url) WHERE url <> '';
-- Lo que dice Google Search Console de cada artículo, por mes. Lo carga el equipo desde el archivo que descarga de Google.
CREATE TABLE post_performance (
    post_id TEXT NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
    month TEXT NOT NULL,
    clicks INTEGER NOT NULL DEFAULT 0,
    impressions INTEGER NOT NULL DEFAULT 0,
    position REAL,
    PRIMARY KEY (post_id, month)
);
