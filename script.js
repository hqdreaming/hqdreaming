// ⚙️ CONFIGURAÇÃO
const API_KEY = 'AIzaSyAk1t_xXwzgaaX_GKdXeEv1bOCKe8LOeaE';
const ROOT_FOLDER_ID = '1bKItlwUctANgjJ4pbqZUVS5WdsaAs-wB';
const STATIC_CATALOG_URL = './catalogo.json';

// Proxy próprio com CORS liberado (Cloudflare Worker)
const CUSTOM_CORS_PROXY = 'https://hqdreaming-proxy.eagleclash123.workers.dev/?url=';

const FOLDER_MIME = 'application/vnd.google-apps.folder';
const CACHE_DB_NAME = 'hqdreaming_db_v5';
const CACHE_STORE = 'catalog_store';
const CACHE_KEY = `unified_v5_${ROOT_FOLDER_ID}`;
const CACHE_TTL_MS = 1000 * 60 * 60 * 24;

const MAX_FOLDERS = 120;
const FETCH_TIMEOUT_MS = 9000;

const collator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });

const catalogContainer = document.getElementById('catalogContainer');
const statusEl = document.getElementById('status');
const rootFilter = document.getElementById('rootFilter');
const searchInput = document.getElementById('searchInput');
const syncBtn = document.getElementById('syncBtn');
const importJsonBtn = document.getElementById('importJsonBtn');
const jsonFileInput = document.getElementById('jsonFileInput');
const clearCacheBtn = document.getElementById('clearCacheBtn');

const readerModal = document.getElementById('readerModal');
const modalTitle = document.getElementById('modalTitle');
const volumeSelect = document.getElementById('volumeSelect');
const prevVolumeBtn = document.getElementById('prevVolume');
const nextVolumeBtn = document.getElementById('nextVolume');
const externalLink = document.getElementById('externalLink');
const closeModal = document.getElementById('closeModal');

const bookSpread = document.getElementById('bookSpread');
const underCanvas = document.getElementById('underCanvas');
const frontCanvas = document.getElementById('frontCanvas');
const backCanvas = document.getElementById('backCanvas');
const embedStage = document.getElementById('embedStage');
const readerFrame = document.getElementById('readerFrame');
const zonePrev = document.getElementById('zonePrev');
const zoneNext = document.getElementById('zoneNext');
const embedPrev = document.getElementById('embedPrev');
const embedNext = document.getElementById('embedNext');

const readerStatus = document.getElementById('readerStatus');
const readerModeHint = document.getElementById('readerModeHint');
const pageIndicator = document.getElementById('pageIndicator');
const prevPageBtn = document.getElementById('prevPage');
const nextPageBtn = document.getElementById('nextPage');

let unifiedCatalog = [];
let activeComic = null;
let activeVolumeIdx = 0;
let isSyncing = false;

let pdfjsLibCache = null;
let pdfDoc = null;
let currentPage = 1;
let totalPages = 1;
let isAnimatingTurn = false;
const pageCache = new Map();
let dragState = null;

function isFileProtocol() {
  return window.location.protocol === 'file:';
}

function setTurnProgress(progress) {
  const clamped = Math.max(0, Math.min(1, progress));
  const curve = Math.sin(clamped * Math.PI);
  bookSpread.style.setProperty('--turn', String(clamped));
  bookSpread.style.setProperty('--curl-shade', String(curve * 0.65));
  bookSpread.style.setProperty('--curl-glow', String(curve * 0.35));
}

function animateTurnTo(targetProgress, durationMs = 520) {
  return new Promise((resolve) => {
    const startValue = parseFloat(getComputedStyle(bookSpread).getPropertyValue('--turn')) || 0;
    const startTime = performance.now();

    function step(now) {
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setTurnProgress(startValue + (targetProgress - startValue) * eased);
      if (t < 1) requestAnimationFrame(step);
      else resolve();
    }

    requestAnimationFrame(step);
  });
}

function normalizeText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanTitleArtifacts(str) {
  return String(str || '')
    .replace(/\(\s*\)/g, ' ')
    .replace(/\[\s*\]/g, ' ')
    .replace(/\s*[-–—_]+\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractVolumeLabel(rawName) {
  const match = String(rawName || '').match(
    /(?:^|[\s([_-])(?:vol(?:ume)?|v|cap(?:itulo)?|parte|ed(?:icao)?|n[º°]?)\s*[-_.]?\s*(\d{1,4})(?=$|[\s)\]_.-])/i
  );
  if (match) return `VOLUME ${Number(match[1])}`;
  const endNum = String(rawName || '').match(/(?:^|[\s_-])(\d{1,3})(?:\.[a-z0-9]+)?$/i);
  if (endNum) return `VOLUME ${Number(endNum[1])}`;
  return 'EDIÇÃO ÚNICA';
}

function parseEditionKey(rawName, folderParts = []) {
  const parts = (folderParts || []).map((p) => cleanTitleArtifacts(p)).filter(Boolean);
  const fileBase = cleanTitleArtifacts(
    String(rawName || '').replace(/\.(pdf|cbz|cbr|jpg|jpeg|png|webp)$/i, '')
  );

  // Pasta mais específica (ex.: "Fugitivos 2020" ou "Guerra Civil") representa a edição
  const editionFolder = parts.length ? parts[parts.length - 1] : '';
  const parentFolder = parts.length > 1 ? parts[parts.length - 2] : '';

  const sourceForYear = `${editionFolder} ${parentFolder} ${fileBase}`;
  const yearMatch = sourceForYear.match(/\b(19\d{2}|20\d{2})\b/);
  const edition = yearMatch ? yearMatch[1] : 'EDIÇÃO PADRÃO';

  // Evita que o título do card vire apenas "CAPÍTULO 07" / "VOLUME 01" quando existe pasta
  const isGenericChapterName =
    /^(?:vol(?:ume)?|v|cap(?:itulo|ítulo)?|parte|ed(?:icao|ição)?|n[º°]?|hq|scan)?\s*[-_.]?\s*\d{1,4}$/i.test(
      fileBase
    );

  let rawTitle = editionFolder || fileBase || rawName;
  if (editionFolder && isGenericChapterName && parentFolder) {
    rawTitle = `${parentFolder} ${editionFolder}`;
  } else if (!editionFolder && isGenericChapterName) {
    rawTitle = rawName;
  }

  const title =
    cleanTitleArtifacts(
      String(rawTitle)
        .replace(/\b(19\d{2}|20\d{2})\b/g, ' ')
        .replace(/\b(scan|hq|cbr|cbz|pdf|completo)\b/gi, ' ')
    ) || rawName;

  // Agrupa todos os volumes da mesma pasta/edição em um único card
  const groupBase = parts.length ? parts.join('__') : `${title}__${edition}`;
  const key = normalizeText(groupBase) || `${normalizeText(title)}__${normalizeText(edition)}`;

  return { key, title: title.toUpperCase(), edition };
}

function openDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('IndexedDB indisponível'));
    const req = indexedDB.open(CACHE_DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(CACHE_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readCache() {
  try {
    const db = await openDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(CACHE_STORE, 'readonly');
      const req = tx.objectStore(CACHE_STORE).get(CACHE_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function writeCache(data) {
  try {
    const db = await openDB();
    const tx = db.transaction(CACHE_STORE, 'readwrite');
    tx.objectStore(CACHE_STORE).put({ savedAt: Date.now(), data }, CACHE_KEY);
  } catch {}
}

async function fetchJsonWithTimeout(url, timeoutMs = FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status} — ${txt.slice(0, 120) || 'verifique API Key e permissão da pasta'}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function listChildren(folderId) {
  const files = [];
  let pageToken = '';
  let pages = 0;

  do {
    const q = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
    const fields = encodeURIComponent('nextPageToken, files(id, name, mimeType, thumbnailLink, size, webViewLink)');
    const tokenParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const url =
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}` +
      `&pageSize=1000&includeItemsFromAllDrives=true&supportsAllDrives=true&key=${API_KEY}${tokenParam}`;

    const data = await fetchJsonWithTimeout(url);
    files.push(...(data.files || []));
    pageToken = data.nextPageToken || '';
    pages += 1;
  } while (pageToken && pages < 5);

  return files;
}

async function collectFilesBFS(rootFolder, onProgress) {
  const queue = [{ id: rootFolder.id, pathParts: [] }];
  const visited = new Set([rootFolder.id]);
  const out = [];
  let scanned = 0;
  let errors = 0;

  const workers = Array.from({ length: 5 }, async () => {
    while (queue.length > 0 && scanned < MAX_FOLDERS) {
      const current = queue.shift();
      if (!current) return;
      scanned += 1;

      let children = [];
      try {
        children = await listChildren(current.id);
      } catch {
        errors += 1;
        continue;
      }

      for (const f of children) {
        if (f.mimeType === FOLDER_MIME) {
          if (!visited.has(f.id) && visited.size < MAX_FOLDERS * 2) {
            visited.add(f.id);
            queue.push({ id: f.id, pathParts: [...current.pathParts, f.name] });
          }
        } else if (f.mimeType === 'application/pdf' || (f.mimeType && f.mimeType.startsWith('image/'))) {
          out.push({
            id: f.id,
            name: f.name,
            mimeType: f.mimeType,
            volumeLabel: extractVolumeLabel(f.name),
            size: Number(f.size || 0),
            thumbnailLink: f.thumbnailLink || '',
            webViewLink: f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`,
            pathParts: [...current.pathParts]
          });
        }
      }

      if (onProgress && scanned % 4 === 0) onProgress(scanned, out.length, errors);
    }
  });

  await Promise.all(workers);
  return { files: out, scanned, errors };
}

function mergeByTitleAndEdition(rootFolders, filesByRoot) {
  return rootFolders.map((root) => {
    const rawFiles = filesByRoot.get(root.id) || [];
    const grouped = new Map();

    for (const file of rawFiles) {
      const { key, title, edition } = parseEditionKey(file.name, file.pathParts);
      if (!grouped.has(key)) {
        const folderLabel = (file.pathParts || []).filter(Boolean).join(' / ');
        grouped.set(key, {
          key,
          title,
          edition,
          folderLabel,
          cover: '',
          totalSize: 0,
          volumes: []
        });
      }
      const entry = grouped.get(key);
      entry.volumes.push(file);
      entry.totalSize += file.size;
      if (!entry.cover && file.thumbnailLink) {
        entry.cover = file.thumbnailLink.replace('=s220', '=s500');
      }
    }

    const items = Array.from(grouped.values())
      .map((entry) => ({
        ...entry,
        volumes: entry.volumes.sort((a, b) => collator.compare(a.name, b.name))
      }))
      .sort((a, b) => collator.compare(`${a.title} ${a.edition}`, `${b.title} ${b.edition}`));

    return { rootId: root.id, rootName: root.name, items };
  });
}

function populateRootFilter() {
  const current = rootFilter.value || 'ALL';
  rootFilter.innerHTML = '<option value="ALL">Todas as pastas</option>';
  unifiedCatalog.forEach((r) => {
    const opt = document.createElement('option');
    opt.value = r.rootId;
    opt.textContent = r.rootName;
    rootFilter.appendChild(opt);
  });
  rootFilter.value = current;
}

function formatSize(bytes) {
  if (!bytes) return '';
  const gb = bytes / (1024 ** 3);
  return gb >= 1 ? `${gb.toFixed(2)} GB` : `${(bytes / (1024 ** 2)).toFixed(1)} MB`;
}

function renderCatalog(extraNote = '') {
  const selectedRoot = rootFilter.value;
  const query = searchInput.value.trim().toLowerCase();

  catalogContainer.innerHTML = '';
  let totalEditions = 0;
  let totalVolumes = 0;

  unifiedCatalog.forEach((root) => {
    if (selectedRoot !== 'ALL' && root.rootId !== selectedRoot) return;

    const filtered = root.items.filter((item) => {
      if (!query) return true;
      return (
        `${item.title} ${item.edition} ${item.folderLabel || ''}`.toLowerCase().includes(query) ||
        item.volumes.some((v) => v.name.toLowerCase().includes(query))
      );
    });

    if (!filtered.length) return;

    const visible = filtered.slice(0, 150);
    const volCount = filtered.reduce((acc, it) => acc + it.volumes.length, 0);
    totalEditions += filtered.length;
    totalVolumes += volCount;

    const section = document.createElement('section');
    section.className = 'root-section';
    section.innerHTML = `
      <div class="root-header">
        <h3>${root.rootName}</h3>
        <span>${filtered.length} edição(ões) • ${volCount} volume(s) agrupado(s)</span>
      </div>
      <div class="grid"></div>
    `;

    const grid = section.querySelector('.grid');
    const frag = document.createDocumentFragment();

    visible.forEach((comic) => {
      const card = document.createElement('article');
      card.className = 'comic-card';

      const coverHtml = comic.cover
        ? `<img src="${comic.cover}" alt="${comic.title}" loading="lazy">`
        : `<div style="height:100%;display:grid;place-items:center;font-size:2.4rem;">🦸</div>`;

      card.innerHTML = `
        <div class="comic-cover">
          ${coverHtml}
          <span class="vol-badge">${comic.volumes.length} VOL.</span>
        </div>
        <div class="comic-body">
          <div class="comic-title">${comic.title}</div>
          <div class="comic-edition">${comic.edition}</div>
          <div class="comic-meta">${[comic.folderLabel, formatSize(comic.totalSize)].filter(Boolean).join(' • ')}</div>
          <div class="comic-actions">
            <button type="button" class="btn-read">Ler compilado</button>
          </div>
        </div>
      `;

      card.querySelector('.btn-read').addEventListener('click', () => openUnifiedReader(comic, 0));
      frag.appendChild(card);
    });

    grid.appendChild(frag);
    catalogContainer.appendChild(section);
  });

  const protoNote = isFileProtocol() ? 'abra via Live Server para folhear páginas' : '';
  const combinedNote = [extraNote, protoNote].filter(Boolean).join(' • ');
  statusEl.textContent = !totalEditions
    ? (combinedNote || 'Nenhuma HQ encontrada.')
    : `${totalEditions} edição(ões) • ${totalVolumes} volume(s)${combinedNote ? ` • ${combinedNote}` : ''}`;
}

async function getPdfJs() {
  if (pdfjsLibCache) return pdfjsLibCache;
  const mod = await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.7.76/build/pdf.min.mjs');
  mod.GlobalWorkerOptions.workerSrc =
    'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.7.76/build/pdf.worker.min.mjs';
  pdfjsLibCache = mod;
  return mod;
}

async function fetchPdfBytesWithFallback(fileId) {
  const driveUrl = `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media&key=${API_KEY}`;
  const candidates = [driveUrl];

  if (CUSTOM_CORS_PROXY) {
    candidates.unshift(`${CUSTOM_CORS_PROXY}${encodeURIComponent(driveUrl)}`);
  }

  for (const url of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) continue;
      const buf = await res.arrayBuffer();
      const head = new Uint8Array(buf.slice(0, 5));
      const isPdfHeader = head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46;
      if (isPdfHeader) return new Uint8Array(buf);
    } catch {
      // tenta próxima origem
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

function copyCanvasBitmap(source, target) {
  if (!source || !source.width || !source.height) return;
  target.width = source.width;
  target.height = source.height;
  const ctx = target.getContext('2d');
  ctx.clearRect(0, 0, target.width, target.height);
  ctx.drawImage(source, 0, 0);
}

async function renderPageToBitmap(pageNum) {
  if (pageCache.has(pageNum)) return pageCache.get(pageNum);
  const page = await pdfDoc.getPage(pageNum);
  const viewport = page.getViewport({ scale: 1.35 });
  const temp = document.createElement('canvas');
  temp.width = viewport.width;
  temp.height = viewport.height;
  await page.render({ canvasContext: temp.getContext('2d'), viewport }).promise;
  pageCache.set(pageNum, temp);
  return temp;
}

function updateReaderControls() {
  if (pdfDoc) {
    pageIndicator.textContent = `Página ${currentPage} / ${totalPages}`;
    prevPageBtn.disabled = currentPage <= 1 || isAnimatingTurn;
    nextPageBtn.disabled = currentPage >= totalPages || isAnimatingTurn;
    zonePrev.disabled = prevPageBtn.disabled;
    zoneNext.disabled = nextPageBtn.disabled;
  } else {
    pageIndicator.textContent = `Vol. ${activeVolumeIdx + 1} / ${activeComic ? activeComic.volumes.length : 1}`;
    prevPageBtn.disabled = activeVolumeIdx <= 0;
    nextPageBtn.disabled = !activeComic || activeVolumeIdx >= activeComic.volumes.length - 1;
    embedPrev.disabled = prevPageBtn.disabled;
    embedNext.disabled = nextPageBtn.disabled;
  }
}

async function showStaticPage(pageNum) {
  const bmp = await renderPageToBitmap(pageNum);
  copyCanvasBitmap(bmp, underCanvas);
  copyCanvasBitmap(bmp, frontCanvas);
  copyCanvasBitmap(bmp, backCanvas);
  bookSpread.classList.remove('reverse-direction', 'dragging');
  setTurnProgress(0);
  currentPage = pageNum;
  updateReaderControls();

  if (pageNum + 1 <= totalPages) renderPageToBitmap(pageNum + 1).catch(() => {});
  if (pageNum - 1 >= 1) renderPageToBitmap(pageNum - 1).catch(() => {});
}

async function goHorizontal(direction) {
  if (!activeComic) return;

  if (pdfDoc) {
    const target = direction === 'next' ? currentPage + 1 : currentPage - 1;
    if (isAnimatingTurn || target < 1 || target > totalPages) return;

    isAnimatingTurn = true;
    updateReaderControls();

    const fromBmp = await renderPageToBitmap(currentPage);
    const toBmp = await renderPageToBitmap(target);

    bookSpread.classList.toggle('reverse-direction', direction === 'prev');
    copyCanvasBitmap(toBmp, underCanvas);
    copyCanvasBitmap(fromBmp, frontCanvas);
    copyCanvasBitmap(toBmp, backCanvas);

    bookSpread.classList.remove('dragging');
    setTurnProgress(0);
    await animateTurnTo(1, 520);

    currentPage = target;
    await showStaticPage(currentPage);
    isAnimatingTurn = false;
    updateReaderControls();
    return;
  }

  const targetVol = direction === 'next' ? activeVolumeIdx + 1 : activeVolumeIdx - 1;
  if (targetVol >= 0 && targetVol < activeComic.volumes.length) {
    setActiveVolume(targetVol);
  }
}

function activateVolumeFallback(vol, msg) {
  readerStatus.classList.remove('hidden');
  readerStatus.innerHTML =
    `${msg} — <a href="${vol.webViewLink}" target="_blank" rel="noopener" style="color:#facc15;text-decoration:underline;">Abrir no Drive ↗</a>`;
  bookSpread.classList.add('hidden');
  embedStage.classList.remove('hidden');
  readerFrame.src = `https://drive.google.com/file/d/${vol.id}/preview`;
  readerModeHint.textContent = 'Drive bloqueou bytes diretos (use ← → para trocar volume)';
  updateReaderControls();
}

function openUnifiedReader(comic, startIdx = 0) {
  activeComic = comic;
  volumeSelect.innerHTML = '';

  comic.volumes.forEach((vol, idx) => {
    const opt = document.createElement('option');
    opt.value = String(idx);
    opt.textContent = `${vol.volumeLabel} — ${vol.name}`;
    volumeSelect.appendChild(opt);
  });

  setActiveVolume(startIdx);
  readerModal.classList.remove('hidden');
}

async function setActiveVolume(idx) {
  if (!activeComic) return;
  activeVolumeIdx = Math.max(0, Math.min(idx, activeComic.volumes.length - 1));
  const vol = activeComic.volumes[activeVolumeIdx];

  modalTitle.textContent = `${activeComic.title} (${activeComic.edition})`;
  volumeSelect.value = String(activeVolumeIdx);
  externalLink.href = vol.webViewLink;

  prevVolumeBtn.disabled = activeVolumeIdx === 0;
  nextVolumeBtn.disabled = activeVolumeIdx === activeComic.volumes.length - 1;

  pdfDoc = null;
  pageCache.clear();
  readerFrame.src = '';
  embedStage.classList.add('hidden');
  bookSpread.classList.remove('hidden');
  readerStatus.classList.remove('hidden');
  readerStatus.textContent = 'Carregando páginas para folhear...';
  pageIndicator.textContent = 'Carregando...';

  const isPdf = /\.pdf$/i.test(vol.name);
  if (!isPdf || isFileProtocol()) {
    activateVolumeFallback(vol, isFileProtocol() ? 'Abra com Live Server para folhear' : 'Arquivo não-PDF');
    return;
  }

  const bytes = await fetchPdfBytesWithFallback(vol.id);
  if (!bytes) {
    activateVolumeFallback(vol, 'CORS bloqueou o folheado direto');
    return;
  }

  try {
    const pdfjsLib = await getPdfJs();
    pdfDoc = await pdfjsLib.getDocument({ data: bytes }).promise;
    totalPages = pdfDoc.numPages;
    readerStatus.classList.add('hidden');
    readerModeHint.textContent = 'Arraste para o lado, clique nas bordas ou use ← →';
    await showStaticPage(1);
  } catch {
    activateVolumeFallback(vol, 'Falha ao decodificar PDF');
  }
}

bookSpread.addEventListener('pointerdown', (e) => {
  if (!pdfDoc || isAnimatingTurn) return;
  if (e.target === zonePrev || e.target === zoneNext) return;
  dragState = { startX: e.clientX, dir: null };
  bookSpread.classList.add('dragging');
  bookSpread.setPointerCapture(e.pointerId);
});

bookSpread.addEventListener('pointermove', (e) => {
  if (!dragState) return;
  const dx = e.clientX - dragState.startX;
  if (!dragState.dir && Math.abs(dx) > 12) {
    dragState.dir = dx < 0 ? 'next' : 'prev';
    if ((dragState.dir === 'prev' && currentPage <= 1) || (dragState.dir === 'next' && currentPage >= totalPages)) {
      dragState.dir = null;
      return;
    }
    bookSpread.classList.toggle('reverse-direction', dragState.dir === 'prev');
    const target = dragState.dir === 'next' ? currentPage + 1 : currentPage - 1;
    Promise.all([renderPageToBitmap(currentPage), renderPageToBitmap(target)]).then(([fromBmp, toBmp]) => {
      copyCanvasBitmap(toBmp, underCanvas);
      copyCanvasBitmap(fromBmp, frontCanvas);
      copyCanvasBitmap(toBmp, backCanvas);
    });
  }
  if (dragState.dir) {
    setTurnProgress(Math.min(1, Math.abs(dx) / (bookSpread.clientWidth * 0.65)));
  }
});

bookSpread.addEventListener('pointerup', async (e) => {
  if (!dragState) return;
  const dx = e.clientX - dragState.startX;
  const dir = dragState.dir;
  dragState = null;
  bookSpread.classList.remove('dragging');
  if (bookSpread.hasPointerCapture(e.pointerId)) bookSpread.releasePointerCapture(e.pointerId);

  if (dir && Math.abs(dx) > bookSpread.clientWidth * 0.18) {
    await goHorizontal(dir);
  } else {
    await animateTurnTo(0, 240);
  }
});

prevPageBtn.addEventListener('click', () => goHorizontal('prev'));
nextPageBtn.addEventListener('click', () => goHorizontal('next'));
zonePrev.addEventListener('click', () => goHorizontal('prev'));
zoneNext.addEventListener('click', () => goHorizontal('next'));
embedPrev.addEventListener('click', () => goHorizontal('prev'));
embedNext.addEventListener('click', () => goHorizontal('next'));

document.addEventListener('keydown', (e) => {
  if (readerModal.classList.contains('hidden') || !activeComic) return;
  if (e.key === 'ArrowRight') goHorizontal('next');
  if (e.key === 'ArrowLeft') goHorizontal('prev');
});

volumeSelect.addEventListener('change', (e) => setActiveVolume(Number(e.target.value)));
prevVolumeBtn.addEventListener('click', () => setActiveVolume(activeVolumeIdx - 1));
nextVolumeBtn.addEventListener('click', () => setActiveVolume(activeVolumeIdx + 1));

closeModal.addEventListener('click', () => {
  readerModal.classList.add('hidden');
  readerFrame.src = '';
  pdfDoc = null;
  pageCache.clear();
  activeComic = null;
});

rootFilter.addEventListener('change', () => renderCatalog());
searchInput.addEventListener('input', () => renderCatalog());

function normalizeImportedCatalog(raw) {
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw?.catalog)) return raw.catalog;
  if (Array.isArray(raw?.data)) return raw.data;
  return [];
}

async function tryLoadStaticCatalog(timeoutMs = 1500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(STATIC_CATALOG_URL, { signal: ctrl.signal, cache: 'no-store' });
    if (!res.ok) return null;
    const parsed = normalizeImportedCatalog(await res.json());
    return parsed.length ? parsed : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function syncDrive(silent = false) {
  if (isSyncing) return;
  isSyncing = true;
  syncBtn.disabled = true;

  try {
    const selectedRoot = rootFilter.value;
    if (selectedRoot && selectedRoot !== 'ALL' && selectedRoot !== ROOT_FOLDER_ID) {
      const targetRoot = unifiedCatalog.find((r) => r.rootId === selectedRoot) || {
        id: selectedRoot,
        name: 'Pasta selecionada'
      };
      if (!silent) statusEl.textContent = `Sincronizando ${targetRoot.rootName || targetRoot.name}...`;
      const res = await collectFilesBFS(
        { id: selectedRoot, name: targetRoot.rootName || targetRoot.name },
        (scanned, found) => {
          statusEl.textContent = `📁 ${scanned} pastas • ${found} HQs`;
        }
      );
      const [updatedSection] = mergeByTitleAndEdition(
        [{ id: selectedRoot, name: targetRoot.rootName || targetRoot.name }],
        new Map([[selectedRoot, res.files]])
      );
      unifiedCatalog = unifiedCatalog.map((r) => (r.rootId === selectedRoot ? updatedSection : r));
      await writeCache(unifiedCatalog);
      renderCatalog('escopo atualizado');
      return;
    }

    if (!silent) statusEl.textContent = 'Conectando ao Google Drive...';
    const rootChildren = await listChildren(ROOT_FOLDER_ID);
    const rootFolders = rootChildren
      .filter((f) => f.mimeType === FOLDER_MIME)
      .sort((a, b) => collator.compare(a.name, b.name));

    const filesByRoot = new Map();

    if (rootFolders.length > 0) {
      for (const root of rootFolders) filesByRoot.set(root.id, []);
      unifiedCatalog = mergeByTitleAndEdition(rootFolders, filesByRoot);
      populateRootFilter();
      renderCatalog('varrendo subpastas...');

      for (const root of rootFolders) {
        const res = await collectFilesBFS(root, (scanned, found, errs) => {
          statusEl.textContent = `📁 ${root.name}: ${scanned} pastas • ${found} HQs${errs ? ` • ${errs} bloqueadas` : ''}`;
        });
        filesByRoot.set(root.id, res.files);
        unifiedCatalog = mergeByTitleAndEdition(rootFolders, filesByRoot);
        renderCatalog();
      }
    } else {
      const directFiles = rootChildren
        .filter((f) => f.mimeType === 'application/pdf' || (f.mimeType && f.mimeType.startsWith('image/')))
        .map((f) => ({
          id: f.id,
          name: f.name,
          mimeType: f.mimeType,
          volumeLabel: extractVolumeLabel(f.name),
          size: Number(f.size || 0),
          thumbnailLink: f.thumbnailLink || '',
          webViewLink: f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`,
          pathParts: []
        }));

      const fallbackRoot = [{ id: ROOT_FOLDER_ID, name: 'HqDreaming' }];
      filesByRoot.set(ROOT_FOLDER_ID, directFiles);
      unifiedCatalog = mergeByTitleAndEdition(fallbackRoot, filesByRoot);
      populateRootFilter();
      renderCatalog();
    }

    await writeCache(unifiedCatalog);
  } catch (err) {
    console.error(err);
    if (!silent) statusEl.textContent = `❌ ${err.message}`;
  } finally {
    isSyncing = false;
    syncBtn.disabled = false;
  }
}

syncBtn.addEventListener('click', () => syncDrive(false));
importJsonBtn?.addEventListener('click', () => jsonFileInput?.click());

jsonFileInput?.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const parsed = normalizeImportedCatalog(JSON.parse(await file.text()));
    if (!parsed.length) throw new Error('JSON sem catálogo válido.');
    unifiedCatalog = parsed;
    await writeCache(unifiedCatalog);
    populateRootFilter();
    renderCatalog(`importado: ${file.name}`);
  } catch (err) {
    statusEl.textContent = `❌ ${err.message}`;
  } finally {
    e.target.value = '';
  }
});

clearCacheBtn?.addEventListener('click', async () => {
  try {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE, 'readwrite');
      const req = tx.objectStore(CACHE_STORE).delete(CACHE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    statusEl.textContent = 'Cache limpo. Clique em Sincronizar Drive.';
  } catch {
    statusEl.textContent = 'Não foi possível limpar o cache.';
  }
});

async function init() {
  const cached = await readCache();
  if (cached?.data?.length) {
    unifiedCatalog = cached.data;
    populateRootFilter();
    renderCatalog('cache');
    if (Date.now() - cached.savedAt > CACHE_TTL_MS) syncDrive(true);
    return;
  }

  const staticCatalog = await tryLoadStaticCatalog();
  if (staticCatalog) {
    unifiedCatalog = staticCatalog;
    await writeCache(unifiedCatalog);
    populateRootFilter();
    renderCatalog('catalogo.json');
    return;
  }

  await syncDrive(false);
}

init();
