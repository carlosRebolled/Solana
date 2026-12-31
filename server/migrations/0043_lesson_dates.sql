-- El día en que un equipo debe ver cada clase. Lo pone quien dirige y vale para todas las personas que tienen el curso asignado. Solo agrega.
CREATE TABLE organization_lesson_dates (
    organization_id TEXT NOT NULL,
    course_id       TEXT NOT NULL,
    lesson_id       TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    due_on          TEXT NOT NULL CHECK (due_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'), -- día de Costa Rica
    PRIMARY KEY (organization_id, lesson_id),
    -- Si el curso sale de la ruta, sus fechas se van con él.
    FOREIGN KEY (organization_id, course_id) REFERENCES organization_courses(organization_id, course_id) ON DELETE CASCADE
);
CREATE INDEX idx_organization_lesson_dates_lesson ON organization_lesson_dates(lesson_id);
