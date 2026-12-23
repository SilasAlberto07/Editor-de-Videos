// Lança uma versão nova do Editor de Vídeos.
//   npm run release          -> 0.3.0 vira 0.3.1 (correções)
//   npm run release minor    -> 0.3.0 vira 0.4.0 (novidades)
//   npm run release major    -> 0.3.0 vira 1.0.0
// Muda a versão, faz o commit e envia. O GitHub monta o instalador e publica no Editor-de-Videos-publico.
const fs = require('fs'), { execSync } = require('child_process');
const run = c => execSync(c, { stdio: 'inherit' }), tipo = process.argv[2] || 'patch';
if (!['patch', 'minor', 'major'].includes(tipo)) { console.error('Use: npm run release, npm run release minor ou npm run release major'); process.exit(1); }
if (execSync('git status --porcelain').toString().trim()) { console.error('\nTem alterações sem commit. Faça o commit antes de lançar a versão.\n'); process.exit(1); }
const ler = f => JSON.parse(fs.readFileSync(f, 'utf8')), gravar = (f, o) => fs.writeFileSync(f, JSON.stringify(o, null, 2) + '\n');
const pkg = ler('package.json'), lock = ler('package-lock.json');
let [a, b, c] = pkg.version.split('.').map(Number);
if (tipo === 'major') { a++; b = 0; c = 0; } else if (tipo === 'minor') { b++; c = 0; } else c++;
const v = `${a}.${b}.${c}`;
pkg.version = lock.version = lock.packages[''].version = v; gravar('package.json', pkg); gravar('package-lock.json', lock);
run('git add package.json package-lock.json'); run(`git commit -m "Versão ${v}"`); run('git push origin HEAD');
console.log(`\nPronto! Versão ${v} enviada. Em uns 15 minutos o instalador aparece em:\nhttps://github.com/SilasAlberto07/Editor-de-Videos-publico/releases\n`);
