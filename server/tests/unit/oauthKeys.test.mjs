// Comando que carga las claves del inicio rápido (server/scripts/oauth-keys.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readGoogleClient, setDevVars, missingRedirects, expectedRedirects } from '../../scripts/oauth-keys.mjs';

const web = (extra = {}) => JSON.stringify({ web: { client_id: '123-abc.apps.googleusercontent.com', client_secret: 'GOCSPX-prueba', redirect_uris: expectedRedirects('google'), ...extra } });

test('lee el ID y la clave del JSON de Google', () => {
    const { keys, redirects } = readGoogleClient(web());
    assert.deepEqual(keys, { GOOGLE_CLIENT_ID: '123-abc.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'GOCSPX-prueba' });
    assert.deepEqual(missingRedirects('google', redirects), []);
});

test('explica cuando el archivo no sirve', () => {
    assert.throws(() => readGoogleClient('no es json'), /no es un JSON/);
    assert.throws(() => readGoogleClient(JSON.stringify({ installed: {} })), /Aplicación web/);
    assert.throws(() => readGoogleClient(web({ client_secret: '' })), /clave secreta/);
    assert.throws(() => readGoogleClient(web({ client_id: 'otro' })), /ID de cliente/);
});

test('avisa qué direcciones de regreso faltan en Google', () => {
    const { redirects } = readGoogleClient(web({ redirect_uris: ['http://localhost:8787/api/auth/oauth/google/callback'] }));
    assert.deepEqual(missingRedirects('google', redirects), ['https://solarafieldschool.com/api/auth/oauth/google/callback']);
});

test('cambia solo esas claves en .dev.vars y deja las demás', () => {
    const before = "APP_ENV=development\r\nGOOGLE_CLIENT_ID='viejo'\nMAIL_FROM=info@solarafieldschool.com\n\n";
    const after = setDevVars(before, { GOOGLE_CLIENT_ID: 'nuevo', GOOGLE_CLIENT_SECRET: 'secreto' });
    assert.equal(after, "APP_ENV=development\nMAIL_FROM=info@solarafieldschool.com\nGOOGLE_CLIENT_ID='nuevo'\nGOOGLE_CLIENT_SECRET='secreto'\n");
    assert.equal(setDevVars('', { A: '1' }), "A='1'\n");
});
