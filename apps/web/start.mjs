import {cpSync, existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const app = path.dirname(fileURLToPath(import.meta.url));
const target = path.join(app, '.next/standalone/apps/web');
if (!existsSync(path.join(target,'server.js'))) {
  throw new Error('Run npm run build before starting the standalone server.');
}
for (const folder of ['public', '.next/static']) {
  cpSync(path.join(app,folder),path.join(target,folder),{recursive:true});
}
process.env.HOSTNAME = '127.0.0.1';
await import('./.next/standalone/apps/web/server.js');
