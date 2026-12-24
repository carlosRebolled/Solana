-- Opiniones de cursos terminados, con el permiso de cada persona para publicarlas en la portada. Solo agrega: la opinión sigue
-- llegando también como mensaje. Las que se dejaron antes de esta tabla quedan solo en Mensajes, porque nadie dio ese permiso.
-- Para revertirla, ver server/README.md → «Respaldo y reversión».

CREATE TABLE course_reviews (
    id          TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    course_id   TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    rating      INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    body        TEXT NOT NULL,
    language    TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('es', 'en')),
    -- Permiso para publicarla y cómo firma: nombre completo, nombre e inicial o sin nombre.
    publish_ok  INTEGER NOT NULL DEFAULT 0 CHECK (publish_ok IN (0, 1)),
    signature   TEXT NOT NULL DEFAULT 'none' CHECK (signature IN ('full', 'short', 'none')),
    signed_as   TEXT NOT NULL DEFAULT '', -- la firma tal como la persona la vio al dar el permiso
    status      TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'published', 'hidden')),
    decided_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
    decided_at  TEXT,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL,
    UNIQUE (user_id, course_id),
    CHECK (status <> 'published' OR publish_ok = 1)
);
CREATE INDEX idx_course_reviews_status ON course_reviews(status, decided_at);
CREATE INDEX idx_course_reviews_course ON course_reviews(course_id);
