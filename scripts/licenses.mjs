import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Runtime libraries bundled by the browser and server production builds.
const runtime = ['lucide-react', 'react', 'react-dom', 'scheduler', 'ws'];
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
const sections = [];
for (const name of runtime) {
  const path = join('node_modules', name);
  // package-lock.json 的键统一用 '/' 分隔；Windows 的 path.join 会产出 '\'，
  // 直接拿键去查会全部查不到（Linux 构建机看不出来）
  const version = lock.packages[`node_modules/${name}`].version;
  const documents = readdirSync(path, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /^(licen[cs]e|notice|copying)(\.|$)/i.test(entry.name));
  if (documents.length === 0) throw new Error(`No license file for ${name}@${version}`);
  for (const document of documents) {
    sections.push(`==== ${name}@${version} / ${document.name} ====\n${readFileSync(join(path, document.name), 'utf8')}`);
  }
}
writeFileSync(process.argv[2], sections.join('\n\n') + '\n');
