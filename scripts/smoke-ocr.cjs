// Verifies local model/core loading and an actual recognition pass without network.
const { createWorker } = require('tesseract.js');
const bmp = require('bmp-js');
(async () => {
  // Node's worker chooses its core differently from the browser. Initialize the
  // exact packaged browser cores too, so model/config warnings cannot go unnoticed.
  const fs = require('node:fs');
  const zlib = require('node:zlib');
  const model = zlib.gunzipSync(fs.readFileSync('dist/vendor/lang/jpn.traineddata.gz'));
  for (const name of ['tesseract-core', 'tesseract-core-simd']) {
    const warnings = [];
    const core = await require(`../dist/vendor/core/${name}.wasm.js`)({
      printErr: message => warnings.push(message),
    });
    core.FS.writeFile('jpn.traineddata', model);
    const api = new core.TessBaseAPI();
    try {
      if (api.Init(null, 'jpn', 1) !== 0) throw new Error(`${name}: initialization failed`);
      if (warnings.length) throw new Error(`${name}: ${warnings.join('\n')}`);
    } finally { api.End(); core.destroy(api); }
  }
  console.log('PASS: both packaged browser cores initialize Japanese in LSTM mode without warnings.');
  let worker;
  try {
    worker = await createWorker('jpn', 1, {
      langPath: require('node:path').resolve('dist/vendor/lang'),
      cacheMethod: 'none',
    });
    const data = Buffer.alloc(320 * 120 * 4, 255);
    const image = bmp.encode({ data, width: 320, height: 120 }).data;
    const result = await worker.recognize(image);
    if (result.data.text.trim()) throw new Error('Unexpected text on blank image');
    console.log('PASS: local Japanese model initialized; blank image recognized without text.');
  } finally { if (worker) await worker.terminate(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
