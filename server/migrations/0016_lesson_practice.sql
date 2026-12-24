-- Subtítulos, idioma del video y preguntas de práctica de cada clase.
--   lessons.video_language  Idioma en que se habla en el video: 'es', 'en' o vacío (sin indicar).
--   lesson_captions         Un texto WebVTT por clase e idioma. Va aparte y no en `lessons` porque el catálogo lee todas las
--                           columnas de las clases en cada visita, y el texto de una hora ronda los 80 KB.
--   lesson_questions        Hasta 10 por clase, para repasar: no dan créditos ni cuentan para el certificado.
--       kind                'choice' (opción múltiple: `options` es una lista JSON de {es, en} y `answer` la correcta, desde 0)
--                           u 'open' (abierta: `answer_es` y `answer_en` son la respuesta para comparar).
--       at_s                Segundo del video donde se explica, o vacío.
--       answered/first_right  Cuántas personas la respondieron y cuántas acertaron a la primera. Son cuentas, sin nombres:
--                           lo de cada persona va en su campus (user_state, 'solara-demo-practice').
ALTER TABLE lessons ADD COLUMN video_language TEXT CHECK (video_language IN ('es', 'en'));

CREATE TABLE lesson_captions (
    lesson_id   TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    language    TEXT NOT NULL CHECK (language IN ('es', 'en')),
    vtt         TEXT NOT NULL,
    lines       INTEGER NOT NULL CHECK (lines > 0),
    ends_at     REAL NOT NULL,
    updated_at  TEXT NOT NULL,
    PRIMARY KEY (lesson_id, language)
);

CREATE TABLE lesson_questions (
    id           TEXT PRIMARY KEY,
    lesson_id    TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    position     INTEGER NOT NULL,
    kind         TEXT NOT NULL CHECK (kind IN ('choice', 'open')),
    prompt_es    TEXT NOT NULL DEFAULT '',
    prompt_en    TEXT NOT NULL DEFAULT '',
    options      TEXT NOT NULL DEFAULT '[]',
    answer       INTEGER,
    answer_es    TEXT NOT NULL DEFAULT '',
    answer_en    TEXT NOT NULL DEFAULT '',
    why_es       TEXT NOT NULL DEFAULT '',
    why_en       TEXT NOT NULL DEFAULT '',
    at_s         INTEGER,
    answered     INTEGER NOT NULL DEFAULT 0,
    first_right  INTEGER NOT NULL DEFAULT 0,
    updated_at   TEXT NOT NULL
);
CREATE INDEX idx_lesson_questions_lesson ON lesson_questions(lesson_id, position);
