-- Datos de la cuenta según las políticas 1.0 (Condiciones §3 y Privacidad §3):
-- obligatorios al registrarse: nombre, apellidos, correo y país de residencia;
-- opcionales: teléfono, profesión u ocupación y último nivel educativo.
-- También se guarda qué versión de las condiciones aceptó, cuándo confirmó ser mayor de edad
-- y si quiere recibir novedades y promociones (consentimiento aparte de las condiciones).
ALTER TABLE users ADD COLUMN first_name TEXT;
ALTER TABLE users ADD COLUMN last_name TEXT;
ALTER TABLE users ADD COLUMN phone TEXT;
ALTER TABLE users ADD COLUMN profession TEXT;
ALTER TABLE users ADD COLUMN education_level TEXT;
ALTER TABLE users ADD COLUMN terms_version TEXT;
ALTER TABLE users ADD COLUMN terms_accepted_at TEXT;
ALTER TABLE users ADD COLUMN adult_confirmed_at TEXT;
ALTER TABLE users ADD COLUMN marketing_opt_in INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN marketing_updated_at TEXT;

-- Cuentas que ya existían: el nombre completo se separa en la primera palabra y el resto.
UPDATE users SET
    first_name = CASE WHEN instr(trim(full_name), ' ') > 0 THEN substr(trim(full_name), 1, instr(trim(full_name), ' ') - 1) ELSE trim(full_name) END,
    last_name = CASE WHEN instr(trim(full_name), ' ') > 0 THEN trim(substr(trim(full_name), instr(trim(full_name), ' ') + 1)) ELSE '' END;
