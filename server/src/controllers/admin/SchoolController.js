// Escuelas y rutas de aprendizaje desde el panel.
import { json, readJson } from '../../lib/http.js';
import { audit } from '../../lib/audit.js';
import { authorize } from '../../policies/StaffPolicy.js';
import { School } from '../../models/School.js';
import { LearningPath } from '../../models/LearningPath.js';
import * as catalog from '../../services/CourseService.js';
import { schoolRequest, pathRequest, identifier } from '../../requests/catalog.js';

export async function index(request, env) {
    await authorize(env, request, 'catalog');
    const [schools, paths, finals] = await Promise.all([School.allWithCounts(env.DB), LearningPath.all(env.DB), LearningPath.finals(env.DB)]);
    return json({ schools, paths, finals });
}

// POST crea (el id va en el cuerpo); PUT /:id edita.
export async function save(request, env, params) {
    const user = await authorize(env, request, 'catalog');
    const body = await readJson(request);
    const data = await schoolRequest(env.DB, body);
    if (params.id) {
        await catalog.updateSchool(env, params.id, data, body.before);
        await audit(env, request, user, 'school.update', params.id, { title: data.title_es });
        return json({ ok: true });
    }
    const id = identifier(body);
    await catalog.createSchool(env, id, data);
    await audit(env, request, user, 'school.create', id, { title: data.title_es });
    return json({ id }, { status: 201 });
}

export async function destroy(request, env, { id }) {
    const user = await authorize(env, request, 'catalog');
    await catalog.deleteSchool(env, id);
    await audit(env, request, user, 'school.delete', id);
    return json({ ok: true });
}

export async function savePath(request, env, params) {
    const user = await authorize(env, request, 'catalog');
    const body = await readJson(request);
    const id = params.id ?? identifier(body);
    const data = await pathRequest(env.DB, body, id);
    if (params.id) {
        await catalog.updatePath(env, id, data, body.before);
        await audit(env, request, user, 'path.update', id, { title: data.title_es });
        return json({ ok: true });
    }
    await catalog.createPath(env, id, data);
    await audit(env, request, user, 'path.create', id, { title: data.title_es });
    return json({ id }, { status: 201 });
}

export async function destroyPath(request, env, { id }) {
    const user = await authorize(env, request, 'catalog');
    await catalog.deletePath(env, id);
    await audit(env, request, user, 'path.delete', id);
    return json({ ok: true });
}
