(() => {
  if (window.__jpReaderLoaded) return;
  window.__jpReaderLoaded = true;
  const host = document.createElement('div');
  host.style.cssText = 'position:absolute;bottom:65px;left:50%;transform:translateX(-50%);z-index:2147483647;pointer-events:none;width:min(90%,960px)';
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `<style>
    .panel{background:#111e;color:white;border-radius:12px;padding:10px;text-align:center;font:18px system-ui;text-shadow:0 1px 2px black}
    .small{font-size:12px;color:#ddd} button,label{pointer-events:auto;font:12px system-ui} #text{white-space:pre-line;overflow-wrap:anywhere} canvas{display:none;width:100%;max-height:180px;object-fit:contain;background:black}
    </style><div class="panel"><div><button id="toggle">Выключить</button> <label><input id="debug" type="checkbox">Область OCR</label></div><div class="small" id="status">Загрузка японского OCR…</div><div id="text"></div></div>`;
  const status = shadow.getElementById('status');
  const output = shadow.getElementById('text');
  const canvas = document.createElement('canvas');
  // Capture is offscreen. Preview must show the frame belonging to the result,
  // rather than the latest frame inspected by change detection.
  const preview = document.createElement('canvas');
  const previewCtx = preview.getContext('2d');
  shadow.querySelector('.panel').append(preview);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const sample = document.createElement('canvas');
  sample.width = 96; sample.height = 32;
  const sampleCtx = sample.getContext('2d', { willReadFrequently: true });
  const iframe = document.createElement('iframe');
  iframe.style.display = 'none';
  iframe.src = chrome.runtime.getURL('ocr.html');
  let port, ready = false, enabled = true, pending = null, generation = 0, sequence = 0;
  let video = null, player = null, previous = null, lastOCR = 0, lastText = 0, lastTime = 0, url = location.href, source = null, recognizedTime = null;
  const clear = () => { generation++; previous = null; recognizedTime = null; output.textContent = ''; lastText = 0; preview.width = 0; };
  shadow.getElementById('debug').onchange = (event) => { preview.style.display = event.target.checked ? 'block' : 'none'; };
  shadow.getElementById('toggle').onclick = (event) => {
    enabled = !enabled; clear();
    event.target.textContent = enabled ? 'Выключить' : 'Включить';
    status.textContent = enabled ? (ready ? 'OCR готов' : 'Загрузка OCR…') : 'Выключено';
  };
  iframe.onload = () => {
    const channel = new MessageChannel();
    port = channel.port1;
    port.onmessage = ({ data }) => {
      if (data.type === 'ready') { ready = true; status.textContent = 'OCR готов'; }
      if (data.type === 'progress' && enabled) status.textContent = `Загрузка OCR: ${data.status} ${Math.round((data.progress || 0) * 100)}%`;
      if (data.type === 'fatal') { ready = false; status.textContent = `Ошибка загрузки OCR: ${data.message}`; }
      if ((data.type === 'result' || data.type === 'error') && pending?.id === data.id) {
        const job = pending; pending = null;
        if (job.generation !== generation || !enabled || video?.seeking || Math.abs((video?.currentTime || 0) - job.time) > 5 || location.href !== job.url) return;
        if (data.type === 'error') { previous = null; status.textContent = `Ошибка OCR: ${data.message}`; return; }
        recognizedTime = job.time;
        preview.width = job.frame.width; preview.height = job.frame.height;
        previewCtx.drawImage(job.frame, 0, 0);
        const text = data.text.normalize('NFKC').split('\n').map(line => line.trim().replace(/[ \t]+/g, ' ')).filter(Boolean).join('\n');
        if (/[\u3040-\u30ff\u3400-\u9fff]/u.test(text) && data.confidence >= 25) {
          output.textContent = text; lastText = performance.now();
        } else { output.textContent = ''; lastText = 0; }
        status.textContent = `OCR: ${Math.round(performance.now() - job.started)} мс · уверенность ${Math.round(data.confidence)}%${data.confidence < 50 ? " (низкая)" : ""} · кадр ${job.time.toFixed(2)} с`;
      }
    };
    iframe.contentWindow.postMessage('jp-ocr-connect', chrome.runtime.getURL('').replace(/\/$/, ''), [channel.port2]);
  };
  document.documentElement.append(iframe);
  function tick() {
    const nextVideo = document.querySelector('video.html5-main-video');
    const nextPlayer = nextVideo?.closest('.html5-video-player');
    if (nextVideo !== video || nextPlayer !== player || url !== location.href || source !== nextVideo?.currentSrc) {
      clear(); video = nextVideo; player = nextPlayer; url = location.href; source = nextVideo?.currentSrc;
      if (player) player.append(host); else host.remove();
      lastTime = video?.currentTime || 0;
    }
    if (pending && performance.now() - pending.started > 60000) {
      clear(); pending = null; ready = false; port?.close();
      status.textContent = 'OCR не ответил за 60 секунд. Перезапуск…';
      iframe.src = chrome.runtime.getURL('ocr.html') + '?restart=' + Date.now();
    }
    if (!video || !player) return;
    const currentTime = video.currentTime;
    if (video.seeking || Math.abs(currentTime - lastTime) > 3) clear();
    lastTime = currentTime;
    if (lastText && performance.now() - lastText > 4000 && !video.paused) { output.textContent = ''; lastText = 0; }
    if (!enabled || !ready || pending || video.seeking || video.readyState < 2 || !video.videoWidth) return;
    // Finish the current paused frame once, including after a seek or enabling OCR.
    if (video.paused && recognizedTime === currentTime) return;
    const now = performance.now();
    if (now - lastOCR < 300) return;
    const width = Math.min(1280, video.videoWidth);
    const cropY = Math.floor(video.videoHeight * 0.7);
    const cropH = video.videoHeight - cropY;
    canvas.width = width; canvas.height = Math.round(width * cropH / video.videoWidth);
    try {
      ctx.drawImage(video, 0, cropY, video.videoWidth, cropH, 0, 0, canvas.width, canvas.height);
      sampleCtx.drawImage(canvas, 0, 0, 96, 32);
      const pixels = sampleCtx.getImageData(0, 0, 96, 32).data;
      let difference = 0;
      if (previous) for (let i = 0; i < pixels.length; i += 4) difference += Math.abs(pixels[i] - previous[i]) + Math.abs(pixels[i + 1] - previous[i + 1]) + Math.abs(pixels[i + 2] - previous[i + 2]);
      // Periodic refresh avoids missing small subtitle changes and confirms static text.
      if (!video.paused && previous && difference / (96 * 32 * 3) < 2 && now - lastOCR < 1000) return;
      previous = new Uint8ClampedArray(pixels); lastOCR = now;
      const image = canvas.toDataURL('image/png');
      const frame = document.createElement('canvas');
      frame.width = canvas.width; frame.height = canvas.height;
      frame.getContext('2d').drawImage(canvas, 0, 0);
      pending = { id: ++sequence, generation, time: currentTime, url, started: now, frame };
      port.postMessage({ type: 'recognize', id: pending.id, image });
      status.textContent = `Распознавание кадра ${currentTime.toFixed(2)} с… Предпросмотр относится к предыдущему результату.`;
    } catch (error) {
      pending = null; output.textContent = '';
      status.textContent = `Захват недоступен: ${error.message || error}`;
      lastOCR = now + 4000;
    }
  }
  const timer = setInterval(tick, 100);
  document.addEventListener('yt-navigate-start', clear);
  document.addEventListener('seeking', (event) => { if (event.target === video) clear(); }, true);
  window.addEventListener('pagehide', () => { clearInterval(timer); port?.close(); iframe.remove(); host.remove(); }, { once: true });
  tick();
})();
