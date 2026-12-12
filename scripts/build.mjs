import { mkdir, copyFile, cp, readdir } from 'node:fs/promises';
await mkdir('dist', { recursive: true });
for (const name of ['manifest.json', 'content.js', 'ocr.html', 'ocr.js']) await copyFile(name, `dist/${name}`);
await mkdir('dist/vendor/core', { recursive: true });
await copyFile('node_modules/tesseract.js/dist/tesseract.min.js', 'dist/vendor/tesseract.min.js');
await copyFile('node_modules/tesseract.js/dist/worker.min.js', 'dist/vendor/worker.min.js');
for (const name of await readdir('node_modules/tesseract.js-core')) {
  if (/\.wasm(\.js)?$/.test(name)) await copyFile(`node_modules/tesseract.js-core/${name}`, `dist/vendor/core/${name}`);
}
await cp('node_modules/@tesseract.js-data/jpn/4.0.0_best_int', 'dist/vendor/lang', { recursive: true });
console.log('Built dist/ — load this directory in Chrome.');
