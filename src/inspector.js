import fs from 'fs/promises';
import path from 'path';

export async function inspectProject(projectPath) {
  const fullPath = path.resolve(projectPath);
  const pkgPath = path.join(fullPath, 'package.json');
  const readmePath = path.join(fullPath, 'README.md');
  const licensePath = path.join(fullPath, 'LICENSE');
  const envPath = path.join(fullPath, '.env');

  const findings = [];
  const evidence = {};

  try {
    const pkg = JSON.parse(await fs.readFile(pkgPath, 'utf-8'));
    evidence.packageJson = pkg;
    
    // License check
    const licenseExists = await fs.stat(licensePath).catch(() => null);
    if (licenseExists && pkg.license && pkg.license !== (await fs.readFile(licensePath, 'utf-8')).trim()) {
      findings.push({ type: 'license-mismatch', detail: 'License in package.json does not match LICENSE file' });
    } else if (!licenseExists && pkg.license) {
        findings.push({ type: 'missing-license-file', detail: 'LICENSE file missing' });
    }

    // Scripts vs README
    const scripts = pkg.scripts || {};
    const readme = await fs.readFile(readmePath, 'utf-8').catch(() => '');
    const npmRunMatches = [...readme.matchAll(/npm run ([a-zA-Z0-9_-]+)/g)];
    for (const match of npmRunMatches) {
        if (!scripts[match[1]]) {
            findings.push({ type: 'missing-script', detail: `README references npm run ${match[1]} but script is missing` });
        }
    }
  } catch (e) {}

  // Env file check
  const envExists = await fs.stat(envPath).catch(() => null);
  if (envExists) {
    findings.push({ type: 'env-committed', detail: '.env file found' });
  }

  // TODO/FIXME check (simple recursive scan)
  async function scanFiles(dir) {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
          if (entry.name === 'node_modules') continue;
          const res = path.join(dir, entry.name);
          if (entry.isDirectory()) {
              await scanFiles(res);
          } else if (entry.name.endsWith('.js') || entry.name.endsWith('.md')) {
              const content = await fs.readFile(res, 'utf-8');
              if (content.includes('TODO') || content.includes('FIXME')) {
                  findings.push({ type: 'stale-todo', detail: `TODO/FIXME found in ${res}` });
              }
          }
      }
  }
  await scanFiles(fullPath);

  return { project: projectPath, findings, evidence };
}
