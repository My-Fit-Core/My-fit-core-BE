import { readFile, writeFile } from 'node:fs/promises';
const base = new URL('../', import.meta.url);
const raw = await readFile(new URL('../openapi.yaml', base), 'utf8');
const spec = JSON.parse(raw.replace(/^#.*\r?\n/gm, ''));
const template = await readFile(new URL('reference.template.html', base), 'utf8');
const html = template.replace('__OPENAPI_DATA__', JSON.stringify(spec).replace(/</g, '\\u003c'));
await writeFile(new URL('api-reference.html', base), html);
console.log(`Generated api-reference.html: ${Object.values(spec.paths).flatMap(p => Object.values(p).filter(o => o.operationId)).length} operations`);
