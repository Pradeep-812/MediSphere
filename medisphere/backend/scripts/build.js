/**
 * MediSphere production build.
 *
 * Produces backend/dist/public (deployable SPA + API host layout):
 *  1. Generates the Prisma client against the current schema.
 *  2. Copies ../frontend into dist/public, rewriting src/config.js so the
 *     SPA talks to the same origin it is served from (no CORS, no hardcoded
 *     localhost).
 *  3. Emits dist/.env.example and dist/DEPLOY.md with run instructions.
 *
 * Usage: npm run build   (from backend/)
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const backendRoot = path.resolve(__dirname, '..');
const projectRoot = path.resolve(backendRoot, '..');
const frontendDir = path.join(projectRoot, 'frontend');
const distDir = path.join(backendRoot, 'dist');
const publicDir = path.join(distDir, 'public');

function step(name, fn) {
  process.stdout.write(`[build] ${name} ... `);
  fn();
  process.stdout.write('ok\n');
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

step('prisma generate', () => {
  const prismaCli = path.join(backendRoot, 'node_modules', 'prisma', 'build', 'index.js');
  const res = spawnSync(process.execPath, [prismaCli, 'generate'], {
    cwd: backendRoot,
    stdio: 'inherit',
  });
  if (res.status !== 0) throw new Error('prisma generate failed');
});

step(`copy frontend -> ${path.relative(projectRoot, publicDir)}`, () => {
  if (!fs.existsSync(path.join(frontendDir, 'index.html'))) {
    throw new Error(`frontend not found at ${frontendDir}`);
  }
  fs.rmSync(publicDir, { recursive: true, force: true });
  copyDir(frontendDir, publicDir);
});

step('rewrite runtime config for same-origin API', () => {
  const cfgPath = path.join(publicDir, 'src', 'config.js');
  fs.writeFileSync(
    cfgPath,
    [
      '/* Production build: no API-base override.',
      ' * api.js falls back to location.origin, and the Express server hosts',
      ' * this bundle from the same origin — requests never leave the site. */',
      '',
    ].join('\n')
  );
});

step('write .env.example', () => {
  fs.writeFileSync(
    path.join(distDir, '.env.example'),
    [
      '# MediSphere API — production environment',
      'NODE_ENV=production',
      'PORT=4000',
      'DATABASE_URL=postgresql://user:password@host:5432/medisphere',
      'JWT_SECRET=<generate-with: node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))">',
      'JWT_EXPIRES_IN=12h',
      '# Comma-separated list of allowed browser origins (leave empty when the SPA is served by this API)',
      'CORS_ORIGIN=',
      'AI_SERVICE_URL=http://localhost:8000',
      'AI_TIMEOUT_MS=15000',
      'UPLOAD_DIR=storage/uploads',
      'MAX_UPLOAD_MB=10',
      '# STATIC_DIR=./dist/public',
    ].join('\n')
  );
});

step('write DEPLOY.md', () => {
  fs.writeFileSync(
    path.join(distDir, 'DEPLOY.md'),
    [
      '# Deploying MediSphere',
      '',
      '`dist/public` is the production frontend bundle; the backend in `backend/`',
      'serves it automatically from the same origin (see STATIC_DIR).',
      '',
      '## 1. Database',
      '```',
      'cp .env.example .env   # then edit values',
      'cd backend',
      'npx prisma migrate deploy   # first time: npx prisma migrate dev',
      '```',
      '',
      '## 2. Run',
      '```',
      'npm ci --omit=dev',
      'npm start',
      '```',
      'The API listens on PORT (default 4000) and serves the SPA at `/`.',
      '',
      '## Health check',
      '```',
      'curl http://localhost:4000/api/health',
      '```',
      '',
      '## Notes',
      '- JWT_SECRET is mandatory in production (server refuses to boot without it).',
      '- The AI gateway defaults to AI_SERVICE_URL; when unreachable, screening',
      '  endpoints return an explicit honest "not connected" state.',
      '- Reminders queue locally until a messaging provider is connected.',
    ].join('\n')
  );
});

process.stdout.write('\n[build] done → backend/dist/public\n');
