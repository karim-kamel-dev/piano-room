import { readFile, writeFile, mkdir, cp, rm } from 'node:fs/promises';
import { build } from 'esbuild';

const read = path => readFile(path, 'utf8');
const recorder = await read('web/recorder.js');
const notices = [
  'Piano samples: Salamander Grand Piano V3 by Alexander Holm, CC BY 3.0 (creativecommons.org/licenses/by/3.0).',
  'Electric piano samples: jRhodes3c by Jeffrey Learman, CC BY 4.0 (creativecommons.org/licenses/by/4.0), github.com/sfzinstruments/jlearman.jRhodes3c.',
  'Typeface: IBM Plex Sans Arabic, SIL Open Font License 1.1.',
  'App code: MIT.',
].join('\n');

const app = (
  await build({
    entryPoints: ['web/app.js'],
    bundle: true,
    minify: true,
    write: false,
    format: 'iife',
    target: ['chrome100'],
    define: { RECORDER: JSON.stringify(recorder), NOTICES: JSON.stringify(notices) },
  })
).outputFiles[0].text;

const [fonts, style] = await Promise.all([read('web/fonts.css'), read('web/style.css')]);
const html = (await read('web/index.html'))
  .replace('/*FONTS*/', () => fonts)
  .replace('/*STYLE*/', () => style)
  .replace('/*APP*/', () => app.replace(/<\/script/gi, '<\\/script'));

await rm('build', { recursive: true, force: true });
await mkdir('build', { recursive: true });
await writeFile('build/index.html', html);
await cp('web/packs', 'build/packs', { recursive: true });
console.log(`build/index.html ${(html.length / 1024).toFixed(0)} KB`);
