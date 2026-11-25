// Comprueba el backend y el frontend: npm run comprobar
// Lo usa también el hook de git antes de subir. GitHub hace lo mismo y además las pruebas e2e.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('..', import.meta.url));
// El backend se comprueba sin compilar a dist, para no reiniciar la API si está en marcha.
const pasos = [
  ['backend', 'estilo', 'npm run lint'],
  ['backend', 'tipos', 'npx tsc --noEmit -p tsconfig.json'],
  ['backend', 'pruebas', 'npm test'],
  ['frontend', 'estilo', 'npm run lint'],
  ['frontend', 'pruebas', 'npm test'],
  ['frontend', 'compilación y tipos', 'npm run build'],
];

const fallos = [];
for (const [carpeta, nombre, orden] of pasos) {
  process.stdout.write(`${carpeta}: ${nombre}... `);
  const r = spawnSync(orden, { cwd: raiz + carpeta, shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status === 0) console.log('bien');
  else {
    console.log('ERROR');
    console.log(`${r.stdout ?? ''}${r.stderr ?? ''}${r.error ?? ''}`);
    fallos.push(`${carpeta} (${nombre})`);
  }
}

if (fallos.length > 0) {
  console.error(`\nHay errores en: ${fallos.join(', ')}`);
  process.exit(1);
}
console.log('\nFrontend y backend, sin errores.');
