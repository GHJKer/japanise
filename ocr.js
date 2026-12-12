/* global Tesseract */
(() => {
  let connected = false;
  window.addEventListener('message', async (event) => {
    if (connected || event.source !== parent || event.origin !== 'https://www.youtube.com' || event.data !== 'jp-ocr-connect' || !event.ports[0]) return;
    connected = true;
    const port = event.ports[0];
    let worker;
    let busy = false;
    try {
      worker = await Tesseract.createWorker('jpn', 1, {
        workerPath: chrome.runtime.getURL('vendor/worker.min.js'),
        corePath: chrome.runtime.getURL('vendor/core'),
        langPath: chrome.runtime.getURL('vendor/lang'),
        workerBlobURL: false,
        // Japanese traineddata includes legacy configuration keys. The full core
        // understands them; OEM 1 still uses LSTM recognition with the small model.
        legacyCore: true,
        logger: ({ status, progress }) => port.postMessage({ type: 'progress', status, progress }),
      });
      await worker.setParameters({ tessedit_pageseg_mode: '11', preserve_interword_spaces: '1' });
      port.onmessage = async ({ data }) => {
        if (busy || data.type !== 'recognize') return;
        busy = true;
        try {
          const result = await worker.recognize(data.image);
          port.postMessage({ type: 'result', id: data.id, text: result.data.text, confidence: result.data.confidence });
        } catch (error) {
          port.postMessage({ type: 'error', id: data.id, message: String(error.message || error) });
        } finally { busy = false; }
      };
      port.postMessage({ type: 'ready' });
    } catch (error) {
      port.postMessage({ type: 'fatal', message: String(error.message || error) });
    }
    window.addEventListener('pagehide', () => worker?.terminate(), { once: true });
  });
})();
