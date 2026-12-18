-- Blog: artículos que el administrador y los colaboradores escriben desde el panel.
-- El texto va en párrafos separados por una línea en blanco; «## » al inicio de una línea es un subtítulo.
-- El sitio solo muestra los publicados (status = 'published').
CREATE TABLE posts (
    id            TEXT PRIMARY KEY CHECK (id GLOB '[a-z0-9]*' AND id NOT GLOB '*[^a-z0-9-]*'),
    status        TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
    topic         TEXT NOT NULL DEFAULT 'educacion' CHECK (topic IN ('campo', 'biodiversidad', 'educacion')),
    image         TEXT NOT NULL DEFAULT 'field',
    course_id     TEXT REFERENCES courses(id) ON DELETE SET NULL,
    title_es      TEXT NOT NULL,
    title_en      TEXT NOT NULL DEFAULT '',
    excerpt_es    TEXT NOT NULL DEFAULT '',
    excerpt_en    TEXT NOT NULL DEFAULT '',
    body_es       TEXT NOT NULL DEFAULT '',
    body_en       TEXT NOT NULL DEFAULT '',
    author_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
    published_at  TEXT,
    created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_posts_status ON posts(status, published_at);
