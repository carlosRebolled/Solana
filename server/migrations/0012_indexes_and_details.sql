-- Solo agrega: índices para las consultas que antes recorrían tablas completas y columnas nuevas con su valor
-- por defecto. No cambia ni borra datos. Para revertirla: DROP INDEX de cada índice y, si hiciera falta,
-- ALTER TABLE … DROP COLUMN de cada columna (ver server/README.md → «Respaldo y reversión»).

-- Personas (cursos, gasto y referidos), pedidos, avisos de PayPal, cupones e interesados.
CREATE INDEX idx_users_created ON users(created_at);
CREATE INDEX idx_users_referred_by ON users(referred_by);
CREATE INDEX idx_orders_user_status ON orders(user_id, status, total_cents);
CREATE INDEX idx_orders_created ON orders(created_at);
CREATE INDEX idx_orders_capture ON orders(provider_capture_id);
CREATE INDEX idx_orders_coupon ON orders(coupon_code);
CREATE INDEX idx_order_items_course ON order_items(course_id);
CREATE INDEX idx_enrollments_order ON enrollments(order_id);
CREATE INDEX idx_feedback_user ON feedback(user_id, created_at);
CREATE INDEX idx_sessions_expires ON sessions(expires_at);
CREATE INDEX idx_lessons_video ON lessons(video_key);

-- Pedidos: qué parte del descuento salió de créditos, qué condiciones aceptó la persona al comprar, si al
-- reembolsar se decidió conservar el acceso (se guarda antes de avisar a PayPal, que puede responder primero),
-- desde cuándo se le está cobrando con PayPal (mientras no se sepa el resultado, no se cobra otra vez) y cuánto
-- devolvió PayPal de un pedido que sigue pagado (se resta en los ingresos).
ALTER TABLE orders ADD COLUMN credits_value_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN keep_access INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN terms_version TEXT;
ALTER TABLE orders ADD COLUMN terms_accepted_at TEXT;
ALTER TABLE orders ADD COLUMN capturing_at TEXT;
ALTER TABLE orders ADD COLUMN refunded_cents INTEGER NOT NULL DEFAULT 0;

-- Cursos: cuántas veces cambió el número de sus clases (al moverlas o borrarlas). Una página abierta desde antes
-- numera distinto: con este dato se nota y no marca una clase por otra.
ALTER TABLE courses ADD COLUMN lessons_version INTEGER NOT NULL DEFAULT 0;

-- Interesados («Avísame»): los nombres y teléfonos que había antes con ese correo (cualquiera puede escribir un
-- correo ajeno, así los datos anteriores no se pierden), si aceptó recibir novedades y
-- cuándo se le avisó que el curso ya se puede comprar.
ALTER TABLE course_leads ADD COLUMN previous_contact TEXT;
ALTER TABLE course_leads ADD COLUMN marketing_opt_in INTEGER NOT NULL DEFAULT 0;
ALTER TABLE course_leads ADD COLUMN notified_at TEXT;

-- Blog: título y descripción para buscadores, texto alternativo de la imagen y fuentes. Vacíos, el sitio usa el
-- título, el resumen y el título de la imagen de siempre.
ALTER TABLE posts ADD COLUMN seo_title_es TEXT NOT NULL DEFAULT '';
ALTER TABLE posts ADD COLUMN seo_title_en TEXT NOT NULL DEFAULT '';
ALTER TABLE posts ADD COLUMN seo_description_es TEXT NOT NULL DEFAULT '';
ALTER TABLE posts ADD COLUMN seo_description_en TEXT NOT NULL DEFAULT '';
ALTER TABLE posts ADD COLUMN image_alt_es TEXT NOT NULL DEFAULT '';
ALTER TABLE posts ADD COLUMN image_alt_en TEXT NOT NULL DEFAULT '';
ALTER TABLE posts ADD COLUMN sources TEXT NOT NULL DEFAULT '';
