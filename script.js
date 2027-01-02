// ⚙️ CONFIGURAÇÃO
const API_KEY = 'AIzaSyAk1t_xXwzgaaX_GKdXeEv1bOCKe8LOeaE';
const ROOT_FOLDER_ID = '1bKItlwUctANgjJ4pbqZUVS5WdsaAs-wB';
const STATIC_CATALOG_URL = './catalogo.json';
const PUBLIC_READ_ONLY_CATALOG = true;

// Proxy próprio com CORS liberado (Cloudflare Worker)
const CUSTOM_CORS_PROXY = 'https://hqdreaming-proxy.eagleclash123.workers.dev/?url=';

const FOLDER_MIME = 'application/vnd.google-apps.folder';
const CACHE_DB_NAME = 'hqdreaming_db_v5';
const CACHE_STORE = 'catalog_store';
const CACHE_KEY = `unified_saga_v8_${ROOT_FOLDER_ID}`;
const CACHE_TTL_MS = 1000 * 60 * 60 * 24;

const MAX_FOLDERS = 3000;
const FETCH_TIMEOUT_MS = 25000;
const MAX_VISIBLE_PER_SECTION = 150;

const PROGRESS_STORAGE_PREFIX = 'hqdreaming_progress_v1_';
const FAMOUS_KEYWORDS = [
  'guerras secretas', 'secret wars', 'vingadores', 'avengers', 'homem aranha',
  'spider man', 'x men', 'batman', 'watchmen', 'dinastia m', 'guerra civil',
  'crise nas infinitas terras', 'sandman', 'demolidor', 'invencivel'
];

const collator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });

const catalogContainer = document.getElementById('catalogContainer');
const statusEl = document.getElementById('status');
const rootFilter = document.getElementById('rootFilter');
const formatFilter = document.getElementById('formatFilter');
const inspectFormatsBtn = document.getElementById('inspectFormatsBtn');
const searchInput = document.getElementById('searchInput');
const syncBtn = document.getElementById('syncBtn');
const importJsonBtn = document.getElementById('importJsonBtn');
const exportJsonBtn = document.getElementById('exportJsonBtn');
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

const zoomOutBtn = document.getElementById('zoomOutBtn');
const zoomInBtn = document.getElementById('zoomInBtn');
const zoomIndicator = document.getElementById('zoomIndicator');
const fitWidthBtn = document.getElementById('fitWidthBtn');

let unifiedCatalog = [];
let activeComic = null;
let activeVolumeIdx = 0;
let isSyncing = false;

let readerMode = null; // 'pdf' | 'archive' | null
let pdfjsLibCache = null;
let pdfDoc = null;
let archivePages = []; // Array<{ name, url }>
let fflateCache = null;
let unrarCache = null;
let unrarWasmCache = null;

let currentPage = 1;
let totalPages = 1;
let isAnimatingTurn = false;
const pageCache = new Map();
let dragState = null;

let readerZoom = 1;
let fitToWidth = false;

function isAdmin() {
  return Boolean(window.HqAuth?.isAdmin?.());
}

function isFileProtocol() {
  return window.location.protocol === 'file:';
}

function formatRootDisplayName(rootName = '') {
  const norm = normalizeText(rootName);

  if (norm.includes('OBRAS') || norm.includes('ESPETACULARES')) {
    return 'MARVEL OBRAS ESPETACULARES';
  }
  if (norm.includes('PERSONAGENS') || norm.includes('PERSSONAGENS')) {
    return 'MARVEL PERSSONAGENS';
  }
  return rootName;
}

function applyReaderZoom() {
  readerZoom = Math.max(0.8, Math.min(2.6, readerZoom));
  bookSpread.style.setProperty('--zoom', String(readerZoom));
  bookSpread.classList.toggle('fit-width', fitToWidth);
  if (zoomIndicator) {
    zoomIndicator.textContent = fitToWidth ? 'LARG.' : `${Math.round(readerZoom * 100)}%`;
  }
}

zoomInBtn?.addEventListener('click', () => {
  fitToWidth = false;
  readerZoom += 0.25;
  applyReaderZoom();
});

zoomOutBtn?.addEventListener('click', () => {
  fitToWidth = false;
  readerZoom -= 0.25;
  applyReaderZoom();
});

fitWidthBtn?.addEventListener('click', () => {
  fitToWidth = !fitToWidth;
  readerZoom = 1;
  applyReaderZoom();
});

function getComicExtension(name = '') {
  const m = String(name).toLowerCase().match(/\.(pdf|cbz|cbr|zip|rar)$/);
  return m ? m[1] : '';
}

function detectVolumeFormat(vol) {
  const ext = getComicExtension(vol?.name || '');
  if (ext === 'cbz' || ext === 'zip') return 'CBZ';
  if (ext === 'cbr' || ext === 'rar') return 'CBR';
  if (ext === 'pdf') return 'PDF';
  const mime = String(vol?.mimeType || '').toLowerCase();
  if (mime.includes('zip') || mime.includes('cbz')) return 'CBZ';
  if (mime.includes('rar') || mime.includes('cbr')) return 'CBR';
  if (mime.includes('pdf')) return 'PDF';
  return 'OUTRO';
}

function isComicArchiveMime(mimeType = '', name = '') {
  const ext = getComicExtension(name);
  if (['pdf', 'cbz', 'cbr', 'zip', 'rar'].includes(ext)) return true;
  if (mimeType && mimeType.startsWith('image/')) return true;
  return [
    'application/pdf',
    'application/x-cbr',
    'application/x-cbz',
    'application/vnd.comicbook+zip',
    'application/vnd.comicbook-rar',
    'application/vnd.rar',
    'application/x-rar-compressed',
    'application/zip',
    'application/x-zip-compressed',
    'application/octet-stream'
  ].includes(String(mimeType).toLowerCase());
}

function isImageEntryName(name = '') {
  if (/(?:^|\/)__MACOSX\//i.test(name) || /(?:^|\/)\._/i.test(name)) return false;
  return /\.(jpe?g|png|webp|gif|avif)$/i.test(name);
}

function revokeArchiveUrls() {
  for (const p of archivePages) {
    if (p?.url) URL.revokeObjectURL(p.url);
  }
  archivePages = [];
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
    String(rawName || '').replace(/\.(pdf|cbz|cbr|zip|rar|jpg|jpeg|png|webp)$/i, '')
  );

  const editionFolder = parts.length ? parts[parts.length - 1] : '';
  const parentFolder = parts.length > 1 ? parts[parts.length - 2] : '';

  const sourceForYear = `${editionFolder} ${parentFolder} ${fileBase}`;
  const yearMatch = sourceForYear.match(/\b(19\d{2}|20\d{2})\b/);
  const edition = yearMatch ? yearMatch[1] : 'EDIÇÃO PADRÃO';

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
        .replace(/\b(vol(?:ume)?|v|cap(?:itulo|ítulo)?|parte|ed(?:icao|ição)?|n[º°]?)\s*[-_.]?\s*\d{1,4}\b/gi, ' ')
        .replace(/\b(scan|hq|cbr|cbz|pdf|completo|pack|colecao|coleção)\b/gi, ' ')
    ) || rawName;

  const normTitle = normalizeText(title) || normalizeText(fileBase);
  const normEdition = normalizeText(edition);
  const key = `${normTitle}__${normEdition}`;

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
  } while (pageToken && pages < 25);

  return files;
}

async function collectFilesBFS(rootFolder, onProgress) {
  const queue = [{ id: rootFolder.id, pathParts: [] }];
  const visited = new Set([rootFolder.id]);
  const out = [];
  let scanned = 0;
  let errors = 0;

  const workers = Array.from({ length: 3 }, async () => {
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
          if (!visited.has(f.id) && visited.size < MAX_FOLDERS * 3) {
            visited.add(f.id);
            queue.push({ id: f.id, pathParts: [...current.pathParts, f.name] });
          }
        } else if (isComicArchiveMime(f.mimeType, f.name)) {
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
        grouped.set(key, {
          key,
          title,
          edition,
          folderLabels: new Set(),
          cover: '',
          totalSize: 0,
          volumes: []
        });
      }
      const entry = grouped.get(key);
      const folderLabel = (file.pathParts || []).filter(Boolean).join(' / ');
      if (folderLabel) entry.folderLabels.add(folderLabel);
      entry.volumes.push(file);
      entry.totalSize += file.size;
      if (!entry.cover && file.thumbnailLink) {
        entry.cover = file.thumbnailLink.replace('=s220', '=s500');
      }
    }

    const items = Array.from(grouped.values())
      .map((entry) => ({
        key: entry.key,
        title: entry.title,
        edition: entry.edition,
        folderLabel: Array.from(entry.folderLabels).slice(0, 2).join(' • '),
        cover: entry.cover,
        totalSize: entry.totalSize,
        volumes: entry.volumes.sort((a, b) => collator.compare(a.name, b.name))
      }))
      .sort((a, b) => collator.compare(`${a.title} ${a.edition}`, `${b.title} ${b.edition}`));

    return { rootId: root.id, rootName: formatRootDisplayName(root.name), items };
  });
}

function populateRootFilter() {
  const current = rootFilter.value || 'ALL';
  rootFilter.innerHTML = '<option value="ALL">Todas as coleções</option>';
  unifiedCatalog.forEach((r) => {
    const opt = document.createElement('option');
    opt.value = r.rootId;
    opt.textContent = formatRootDisplayName(r.rootName);
    rootFilter.appendChild(opt);
  });
  const exists = Array.from(rootFilter.options).some((opt) => opt.value === current);
  rootFilter.value = exists ? current : 'ALL';
}

function formatSize(bytes) {
  if (!bytes) return '';
  const gb = bytes / (1024 ** 3);
  return gb >= 1 ? `${gb.toFixed(2)} GB` : `${(bytes / (1024 ** 2)).toFixed(1)} MB`;
}

// =========================================================================
// ⭐ PROGRESSO DE LEITURA, MAIS FAMOSAS E RECOMENDAÇÕES
// =========================================================================

function getCurrentUserKey() {
  const auth = window.HqAuth;
  const user =
    auth?.getUser?.() ||
    auth?.currentUser ||
    (typeof auth?.getUserId === 'function' ? { id: auth.getUserId() } : null);

  const rawId =
    user?.id || user?.uid || user?.email || user?.username || user?.name || '';

  if (rawId) return `user_${String(rawId).trim().toLowerCase()}`;
  return auth?.isLoggedIn?.() ? 'user_logado' : 'guest';
}

function loadReadingProgressMap() {
  try {
    const raw = localStorage.getItem(`${PROGRESS_STORAGE_PREFIX}${getCurrentUserKey()}`);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveReadingProgressMap(map) {
  try {
    localStorage.setItem(`${PROGRESS_STORAGE_PREFIX}${getCurrentUserKey()}`, JSON.stringify(map));
  } catch {}
}

function getComicProgressKey(rootId, comic) {
  return `${rootId || 'root'}::${comic?.key || comic?.title || ''}`;
}

function saveReadingProgress(patch = {}) {
  if (!activeComic) return;
  const rootObj = unifiedCatalog.find((r) => (r.items || []).includes(activeComic));
  const rootId = rootObj?.rootId || 'ALL';
  const key = getComicProgressKey(rootId, activeComic);

  const map = loadReadingProgressMap();
  const prev = map[key] || {};

  const nextVolumeIdx =
    typeof patch.volumeIdx === 'number' ? patch.volumeIdx : activeVolumeIdx;
  const nextPage =
    typeof patch.page === 'number'
      ? patch.page
      : (hasReadablePages() ? currentPage : (prev.page || 1));
  const nextTotalPages =
    typeof patch.totalPages === 'number'
      ? patch.totalPages
      : (hasReadablePages() ? totalPages : (prev.totalPages || 0));

  map[key] = {
    rootId,
    rootName: formatRootDisplayName(rootObj?.rootName || ''),
    comicKey: activeComic.key,
    title: activeComic.title,
    edition: activeComic.edition,
    volumeIdx: nextVolumeIdx,
    volumeName: activeComic.volumes?.[nextVolumeIdx]?.name || '',
    page: Math.max(1, nextPage),
    totalPages: Math.max(0, nextTotalPages),
    updatedAt: Date.now()
  };

  saveReadingProgressMap(map);
  renderCuratedSections();
}

function findCatalogComicEntry(progressItem) {
  for (const root of unifiedCatalog) {
    if (progressItem.rootId && progressItem.rootId !== 'ALL' && root.rootId !== progressItem.rootId) {
      continue;
    }
    const found = (root.items || []).find(
      (c) => c.key === progressItem.comicKey || c.title === progressItem.title
    );
    if (found) return { root, comic: found };
  }
  return null;
}

function buildFeatureCard(comic, options = {}) {
  const card = document.createElement('article');
  card.className = 'comic-card';

  const coverHtml = comic.cover
    ? `<img src="${comic.cover}" alt="${comic.title}" loading="lazy">`
    : `<div style="height:100%;display:grid;place-items:center;font-size:2.4rem;">🦸</div>`;

  const formatsBadge = [...new Set((comic.volumes || []).map(detectVolumeFormat))].join('/');
  const prog = options.progress;

  let progressHtml = '';
  let actionLabel = options.actionLabel || 'Ler compilado';

  if (prog) {
    const volNum = (prog.volumeIdx || 0) + 1;
    const pct =
      prog.totalPages > 0 ? Math.min(100, Math.round((prog.page / prog.totalPages) * 100)) : 0;
    actionLabel = `Continuar (Vol. ${volNum} • Pág. ${prog.page || 1})`;
    progressHtml = `
      <div class="progress-bar-wrap">
        <div class="progress-bar-fill" style="width:${pct}%"></div>
      </div>
    `;
  }

  card.innerHTML = `
    <div class="comic-cover">
      ${coverHtml}
      <span class="vol-badge">${comic.volumes.length} VOL. • ${formatsBadge}</span>
    </div>
    <div class="comic-body">
      <div class="comic-title">${comic.title}</div>
      <div class="comic-edition">${comic.edition}</div>
      <div class="comic-meta">${options.meta || [comic.folderLabel, formatSize(comic.totalSize)].filter(Boolean).join(' • ')}</div>
      ${progressHtml}
      <div class="comic-actions">
        <button type="button" class="btn-read">${actionLabel}</button>
      </div>
    </div>
  `;

  card.querySelector('.btn-read').addEventListener('click', () => {
    const startVol = prog ? Math.min(prog.volumeIdx || 0, comic.volumes.length - 1) : 0;
    openUnifiedReader(comic, startVol, prog?.page || 1);
  });

  return card;
}

function getFamousComics(limit = 6) {
  const all = [];
  for (const root of unifiedCatalog) {
    for (const comic of root.items || []) {
      const norm = normalizeText(`${comic.title} ${comic.folderLabel || ''}`).toLowerCase();
      const keywordBoost = FAMOUS_KEYWORDS.some((kw) => norm.includes(kw)) ? 1000 : 0;
      const score = keywordBoost + (comic.volumes?.length || 0) * 10 + (comic.totalSize || 0) / (1024 * 1024 * 50);
      all.push({ root, comic, score });
    }
  }
  return all.sort((a, b) => b.score - a.score).slice(0, limit);
}

function getRecommendedComics(progressList, limit = 6) {
  const readKeys = new Set(progressList.map((p) => p.comicKey));
  const preferredTokens = new Set();

  for (const p of progressList) {
    normalizeText(`${p.title} ${p.rootName || ''}`)
      .split(/\s+/)
      .filter((t) => t.length >= 4)
      .forEach((t) => preferredTokens.add(t));
  }

  const candidates = [];
  for (const root of unifiedCatalog) {
    for (const comic of root.items || []) {
      if (readKeys.has(comic.key)) continue;
      const hay = normalizeText(`${comic.title} ${comic.edition} ${comic.folderLabel || ''} ${formatRootDisplayName(root.rootName)}`);
      let overlap = 0;
      for (const tok of preferredTokens) {
        if (hay.includes(tok)) overlap += 1;
      }
      const score = overlap * 50 + Math.min(20, comic.volumes?.length || 0);
      candidates.push({ root, comic, overlap, score });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, limit);
}

function renderCuratedSections() {
  const continueSection = document.getElementById('continueReadingSection');
  const continueGrid = document.getElementById('continueReadingGrid');
  const continueMeta = document.getElementById('continueReadingMeta');

  const famousSection = document.getElementById('famousComicsSection');
  const famousGrid = document.getElementById('famousComicsGrid');

  const recSection = document.getElementById('recommendationsSection');
  const recGrid = document.getElementById('recommendationsGrid');
  const recMeta = document.getElementById('recommendationsMeta');

  if (!unifiedCatalog.length) return;

  // 1. Continuar lendo
  const map = loadReadingProgressMap();
  const progressList = Object.values(map).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

  if (continueSection && continueGrid) {
    continueGrid.innerHTML = '';
    const resolved = progressList
      .map((p) => ({ progress: p, match: findCatalogComicEntry(p) }))
      .filter((x) => x.match)
      .slice(0, 6);

    if (resolved.length) {
      const userLabel = window.HqAuth?.isLoggedIn?.() ? 'Conta conectada' : 'Sessão local';
      if (continueMeta) continueMeta.textContent = `${userLabel} • ${resolved.length} em andamento`;
      resolved.forEach(({ progress, match }) => {
        continueGrid.appendChild(
          buildFeatureCard(match.comic, {
            progress,
            meta: `${formatRootDisplayName(match.root.rootName)} • Vol. ${(progress.volumeIdx || 0) + 1}/${match.comic.volumes.length}`
          })
        );
      });
      continueSection.classList.remove('hidden');
    } else {
      continueSection.classList.add('hidden');
    }
  }

  // 2. HQs mais famosas
  if (famousSection && famousGrid) {
    famousGrid.innerHTML = '';
    const famous = getFamousComics(6);
    if (famous.length) {
      famous.forEach(({ root, comic }) => {
        famousGrid.appendChild(
          buildFeatureCard(comic, {
            meta: `${formatRootDisplayName(root.rootName)} • ${comic.volumes.length} vol(s)`,
            actionLabel: 'Ler destaque'
          })
        );
      });
      famousSection.classList.remove('hidden');
    } else {
      famousSection.classList.add('hidden');
    }
  }

  // 3. Recomendações de HQs
  if (recSection && recGrid) {
    recGrid.innerHTML = '';
    const recs = getRecommendedComics(progressList, 6);
    if (recs.length) {
      const hasHistory = recs.some((r) => r.overlap > 0);
      if (recMeta) {
        recMeta.textContent = hasHistory
          ? 'Baseadas nas sagas e coleções que você abriu'
          : 'Seleção inicial para começar';
      }
      recs.forEach(({ root, comic }) => {
        recGrid.appendChild(
          buildFeatureCard(comic, {
            meta: `${formatRootDisplayName(root.rootName)} • ${comic.edition}`,
            actionLabel: 'Recomendar leitura'
          })
        );
      });
      recSection.classList.remove('hidden');
    } else {
      recSection.classList.add('hidden');
    }
  }
}

// =========================================================================

function inspectFormats() {
  if (!isAdmin()) return;
  const rows = [];
  const counts = { CBZ: 0, CBR: 0, PDF: 0, OUTRO: 0 };

  for (const root of unifiedCatalog) {
    for (const comic of root.items || []) {
      for (const vol of comic.volumes || []) {
        const fmt = detectVolumeFormat(vol);
        counts[fmt] = (counts[fmt] || 0) + 1;
        rows.push({
          pasta: formatRootDisplayName(root.rootName),
          edicao: comic.title,
          arquivo: vol.name,
          formato: fmt,
          mime: vol.mimeType || ''
        });
      }
    }
  }

  console.table(rows);
  statusEl.textContent =
    `Formatos -> CBZ: ${counts.CBZ} • CBR: ${counts.CBR} • PDF: ${counts.PDF}` +
    (counts.OUTRO ? ` • OUTRO: ${counts.OUTRO}` : '') +
    ' (tabela completa no Console F12)';
}

function exportCatalogJson(filename = 'catalogo.json') {
  if (!isAdmin()) {
    statusEl.textContent = 'Apenas Admin pode exportar o catálogo.';
    return;
  }
  if (!Array.isArray(unifiedCatalog) || !unifiedCatalog.length) {
    statusEl.textContent = 'Nada para exportar. Sincronize o Drive primeiro.';
    return;
  }

  try {
    const selectedRoot = rootFilter?.value || 'ALL';
    const payload =
      selectedRoot === 'ALL'
        ? unifiedCatalog
        : unifiedCatalog.filter((r) => r.rootId === selectedRoot);

    const jsonText = JSON.stringify(payload);
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = selectedRoot === 'ALL' ? filename : `catalogo-${selectedRoot}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();

    setTimeout(() => URL.revokeObjectURL(url), 2000);
    statusEl.textContent = `✅ Exportado (${(blob.size / (1024 * 1024)).toFixed(2)} MB).`;
  } catch (err) {
    console.error(err);
    statusEl.textContent = `❌ Falha ao exportar JSON: ${err.message}`;
  }
}

function renderCatalog(extraNote = '') {
  const selectedRoot = rootFilter.value;
  const selectedFormat = formatFilter?.value || 'ALL';
  const query = searchInput.value.trim().toLowerCase();

  catalogContainer.innerHTML = '';
  let totalEditions = 0;
  let totalVolumes = 0;

  unifiedCatalog.forEach((root) => {
    if (selectedRoot !== 'ALL' && root.rootId !== selectedRoot) return;

    const filtered = (root.items || [])
      .map((item) => {
        const matchingVolumes =
          selectedFormat === 'ALL'
            ? (item.volumes || [])
            : (item.volumes || []).filter((v) => detectVolumeFormat(v) === selectedFormat);

        if (!matchingVolumes.length) return null;

        if (!query) return { ...item, volumes: matchingVolumes };

        const matchText =
          `${item.title} ${item.edition} ${item.folderLabel || ''}`.toLowerCase().includes(query) ||
          matchingVolumes.some((v) => v.name.toLowerCase().includes(query));

        return matchText ? { ...item, volumes: matchingVolumes } : null;
      })
      .filter(Boolean);

    if (!filtered.length) return;

    const visible = query ? filtered : filtered.slice(0, MAX_VISIBLE_PER_SECTION);
    const volCount = filtered.reduce((acc, it) => acc + it.volumes.length, 0);
    totalEditions += filtered.length;
    totalVolumes += volCount;

    const section = document.createElement('section');
    section.className = 'root-section';
    section.innerHTML = `
      <div class="root-header">
        <h3>${formatRootDisplayName(root.rootName)}</h3>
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

      const formatsBadge = [...new Set(comic.volumes.map(detectVolumeFormat))].join('/');

      card.innerHTML = `
        <div class="comic-cover">
          ${coverHtml}
          <span class="vol-badge">${comic.volumes.length} VOL. • ${formatsBadge}</span>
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

  renderCuratedSections();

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

function matchesArchiveSignature(bytes, expectedKind) {
  const isPdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  const isRar = bytes[0] === 0x52 && bytes[1] === 0x61 && bytes[2] === 0x72 && bytes[3] === 0x21;

  if (expectedKind === 'pdf') return isPdf;
  if (expectedKind === 'cbz') return isZip;
  if (expectedKind === 'cbr') return isRar || isZip;
  return true;
}

async function fetchArchiveBytesWithFallback(fileId, expectedKind = 'pdf') {
  const driveUrl = `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media&key=${API_KEY}`;
  const candidates = [driveUrl];

  if (CUSTOM_CORS_PROXY) {
    candidates.unshift(`${CUSTOM_CORS_PROXY}${encodeURIComponent(driveUrl)}`);
  }

  for (const url of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) continue;
      const buf = await res.arrayBuffer();
      const bytes = new Uint8Array(buf);
      if (bytes.length < 16) continue;
      if (!matchesArchiveSignature(bytes, expectedKind)) continue;
      return bytes;
    } catch {
      // tenta próxima origem
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

async function loadZipLikePages(bytes) {
  if (!fflateCache) {
    fflateCache = await import('https://cdn.jsdelivr.net/npm/fflate@0.8.2/esm/browser.js');
  }
  const entries = fflateCache.unzipSync(bytes);
  const files = Object.entries(entries)
    .filter(([name, data]) => isImageEntryName(name) && data && data.byteLength > 0)
    .sort(([a], [b]) => collator.compare(a, b));

  return files.map(([name, data]) => {
    const ext = name.split('.').pop().toLowerCase();
    const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    const blob = new Blob([data], { type: mime });
    return { name, url: URL.createObjectURL(blob) };
  });
}

async function loadCbrPages(bytes) {
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (isZip) return loadZipLikePages(bytes);

  if (!unrarCache) {
    unrarCache = await import('https://cdn.jsdelivr.net/npm/node-unrar-js@0.2.6/esm/index.js');
  }
  if (!unrarWasmCache) {
    const wasmUrls = [
      'https://cdn.jsdelivr.net/npm/node-unrar-js@0.2.6/esm/js/unrar.wasm',
      'https://unpkg.com/node-unrar-js@0.2.6/esm/js/unrar.wasm'
    ];
    for (const u of wasmUrls) {
      const r = await fetch(u).catch(() => null);
      if (r && r.ok) {
        unrarWasmCache = await r.arrayBuffer();
        break;
      }
    }
  }
  if (!unrarWasmCache) throw new Error('WASM do unrar indisponível');

  const extractor = await unrarCache.createExtractorFromData({
    wasmBinary: unrarWasmCache,
    data: bytes
  });
  const extracted = extractor.extract({
    filepathFilter: (entryPath) => isImageEntryName(entryPath)
  });

  const pages = [];
  for (const file of extracted.files) {
    const header = file.fileHeader;
    if (header?.flags?.directory || !file.extraction?.length) continue;
    const ext = header.name.split('.').pop().toLowerCase();
    const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    const blob = new Blob([file.extraction], { type: mime });
    pages.push({ name: header.name, url: URL.createObjectURL(blob) });
  }

  return pages.sort((a, b) => collator.compare(a.name, b.name));
}

function loadImageBitmapFromUrl(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth || img.width;
      c.height = img.naturalHeight || img.height;
      c.getContext('2d').drawImage(img, 0, 0);
      resolve(c);
    };
    img.onerror = reject;
    img.src = url;
  });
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

  if (readerMode === 'archive') {
    const entry = archivePages[pageNum - 1];
    if (!entry) throw new Error('Página inválida');
    const bmp = await loadImageBitmapFromUrl(entry.url);
    pageCache.set(pageNum, bmp);
    return bmp;
  }

  const page = await pdfDoc.getPage(pageNum);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const viewport = page.getViewport({ scale: 2.0 * dpr });
  const temp = document.createElement('canvas');
  temp.width = viewport.width;
  temp.height = viewport.height;
  await page.render({ canvasContext: temp.getContext('2d'), viewport }).promise;
  pageCache.set(pageNum, temp);
  return temp;
}

function hasReadablePages() {
  return (readerMode === 'pdf' && Boolean(pdfDoc)) || (readerMode === 'archive' && archivePages.length > 0);
}

function updateReaderControls() {
  if (hasReadablePages()) {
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
  saveReadingProgress({ page: pageNum, totalPages });

  if (pageNum + 1 <= totalPages) renderPageToBitmap(pageNum + 1).catch(() => {});
  if (pageNum - 1 >= 1) renderPageToBitmap(pageNum - 1).catch(() => {});
}

async function goHorizontal(direction) {
  if (!activeComic) return;

  if (hasReadablePages()) {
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
  readerMode = null;
  readerStatus.classList.remove('hidden');
  readerStatus.innerHTML =
    `${msg} — <a href="${vol.webViewLink}" target="_blank" rel="noopener" style="color:#facc15;text-decoration:underline;">Abrir no Drive ↗</a>`;
  bookSpread.classList.add('hidden');
  embedStage.classList.remove('hidden');
  readerFrame.src = `https://drive.google.com/file/d/${vol.id}/preview`;
  readerModeHint.textContent = 'Drive bloqueou bytes diretos (use ← → para trocar volume)';
  updateReaderControls();
}

function openUnifiedReader(comic, startIdx = 0, startPage = 1) {
  activeComic = comic;
  volumeSelect.innerHTML = '';

  comic.volumes.forEach((vol, idx) => {
    const opt = document.createElement('option');
    opt.value = String(idx);
    opt.textContent = `${vol.volumeLabel} — ${vol.name}`;
    volumeSelect.appendChild(opt);
  });

  applyReaderZoom();
  setActiveVolume(startIdx, startPage);
  readerModal.classList.remove('hidden');
}

async function setActiveVolume(idx, initialPage = 1) {
  if (!activeComic) return;
  activeVolumeIdx = Math.max(0, Math.min(idx, activeComic.volumes.length - 1));
  const vol = activeComic.volumes[activeVolumeIdx];
  const safeStartPage = Math.max(1, Number(initialPage) || 1);

  modalTitle.textContent = `${activeComic.title} (${activeComic.edition})`;
  volumeSelect.value = String(activeVolumeIdx);
  externalLink.href = vol.webViewLink;

  prevVolumeBtn.disabled = activeVolumeIdx === 0;
  nextVolumeBtn.disabled = activeVolumeIdx === activeComic.volumes.length - 1;

  saveReadingProgress({ volumeIdx: activeVolumeIdx, page: safeStartPage });

  readerMode = null;
  pdfDoc = null;
  revokeArchiveUrls();
  pageCache.clear();
  readerFrame.src = '';
  embedStage.classList.add('hidden');
  bookSpread.classList.remove('hidden');
  readerStatus.classList.remove('hidden');
  readerStatus.textContent = 'Carregando páginas para folhear...';
  pageIndicator.textContent = 'Carregando...';

  if (isFileProtocol()) {
    activateVolumeFallback(vol, 'Abra com Live Server para folhear');
    return;
  }

  const fmt = detectVolumeFormat(vol);

  if (fmt === 'CBZ' || fmt === 'CBR') {
    readerStatus.textContent = `Baixando e extraindo ${fmt}...`;
    const bytes = await fetchArchiveBytesWithFallback(vol.id, fmt.toLowerCase());
    if (!bytes) {
      activateVolumeFallback(vol, `Falha ao baixar ${fmt} (CORS, permissão ou tamanho)`);
      return;
    }

    try {
      const pages = fmt === 'CBZ' ? await loadZipLikePages(bytes) : await loadCbrPages(bytes);
      if (!pages.length) {
        activateVolumeFallback(vol, `Nenhuma imagem encontrada no ${fmt}`);
        return;
      }
      archivePages = pages;
      readerMode = 'archive';
      totalPages = archivePages.length;
      readerStatus.classList.add('hidden');
      readerModeHint.textContent = `${fmt} • Arraste para o lado, clique nas bordas ou use ← →`;
      await showStaticPage(Math.min(safeStartPage, totalPages));
    } catch (err) {
      console.error(err);
      activateVolumeFallback(vol, `Falha ao descompactar ${fmt} (RAR5/corrompido)`);
    }
    return;
  }

  if (fmt !== 'PDF') {
    activateVolumeFallback(vol, 'Formato não suportado para folhear');
    return;
  }

  const bytes = await fetchArchiveBytesWithFallback(vol.id, 'pdf');
  if (!bytes) {
    activateVolumeFallback(vol, 'CORS bloqueou o folheado direto');
    return;
  }

  try {
    const pdfjsLib = await getPdfJs();
    pdfDoc = await pdfjsLib.getDocument({ data: bytes }).promise;
    readerMode = 'pdf';
    totalPages = pdfDoc.numPages;
    readerStatus.classList.add('hidden');
    readerModeHint.textContent = 'Arraste para o lado, clique nas bordas ou use ← →';
    await showStaticPage(Math.min(safeStartPage, totalPages));
  } catch {
    activateVolumeFallback(vol, 'Falha ao decodificar PDF');
  }
}

bookSpread.addEventListener('pointerdown', (e) => {
  if (!hasReadablePages() || isAnimatingTurn) return;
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

volumeSelect.addEventListener('change', (e) => setActiveVolume(Number(e.target.value), 1));
prevVolumeBtn.addEventListener('click', () => setActiveVolume(activeVolumeIdx - 1, 1));
nextVolumeBtn.addEventListener('click', () => setActiveVolume(activeVolumeIdx + 1, 1));

closeModal.addEventListener('click', () => {
  saveReadingProgress();
  readerModal.classList.add('hidden');
  readerFrame.src = '';
  readerMode = null;
  pdfDoc = null;
  revokeArchiveUrls();
  pageCache.clear();
  activeComic = null;
});

rootFilter.addEventListener('change', () => renderCatalog());
formatFilter?.addEventListener('change', () => renderCatalog());
inspectFormatsBtn?.addEventListener('click', inspectFormats);
searchInput.addEventListener('input', () => renderCatalog());

function canonicalSeriesKey(comic) {
  const folderText = String(comic?.folderLabel || '');
  const parts = folderText
    .split(/\s*(?:\/|•)\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  const rawTitle = String(comic?.title || '');
  const edition = String(comic?.edition || '');
  const firstVolName = String(comic?.volumes?.[0]?.name || '');

  const yearMatch = `${edition} ${folderText} ${rawTitle} ${firstVolName}`.match(/\b(19\d{2}|20\d{2})\b/);
  const year = yearMatch ? yearMatch[1] : 'PADRAO';

  // Se vier de uma árvore tipo "Guerras Secretas / 2015 / 01 - ...", agrupa pela saga + ano
  if (parts.length >= 2) {
    const sagaCandidate = parts[0]
      .replace(/\b(19\d{2}|20\d{2})\b/g, ' ')
      .replace(/\b(marvel|dc|scan|hq|cbr|cbz|pdf|completo|pack)\b/gi, ' ');
    const sagaNorm = normalizeText(sagaCandidate);
    if (sagaNorm && sagaNorm.length >= 3) {
      return `SAGA__${sagaNorm}__${year}`;
    }
  }

  const baseTitle = normalizeText(
    rawTitle
      .replace(/^\d{1,3}\s*[-–._]?\s*/, '')
      .replace(/#\d+\b/g, ' ')
      .replace(/\b(parte|pt|vol|volume|ed|edicao|edição|cap|capitulo|capítulo|n|num|numero|número)\s*[-_.]?\s*\d+\b/gi, ' ')
      .replace(/\b(19\d{2}|20\d{2})\b/g, ' ')
      .replace(/\b(marvel|dc|scan|hq|cbr|cbz|pdf|completo|pack|omnibus|capa dura)\b/gi, ' ')
  );

  return `${baseTitle || normalizeText(rawTitle)}__${year}`;
}

function remergeCatalog(catalog) {
  if (!Array.isArray(catalog)) return [];

  return catalog.map((root) => {
    const grouped = new Map();

    for (const comic of root.items || []) {
      const key = canonicalSeriesKey(comic);
      if (!grouped.has(key)) {
        const yearMatch = `${comic.edition || ''} ${comic.folderLabel || ''} ${comic.title || ''}`.match(/\b(19\d{2}|20\d{2})\b/);

        const sagaTitle =
          key.startsWith('SAGA__') && comic.folderLabel
            ? cleanTitleArtifacts(
                comic.folderLabel.split(/\s*(?:\/|•)\s*/)[0].replace(/\b(19\d{2}|20\d{2})\b/g, ' ')
              ).toUpperCase()
            : '';

        const displayTitle =
          sagaTitle ||
          cleanTitleArtifacts(
            String(comic.title || '')
              .replace(/^\d{1,3}\s*[-–._]?\s*/, '')
              .replace(/#\d+\b/g, ' ')
              .replace(/\b(19\d{2}|20\d{2})\b/g, ' ')
          ).toUpperCase() ||
          comic.title;

        grouped.set(key, {
          key,
          title: displayTitle,
          edition: yearMatch ? yearMatch[1] : (comic.edition || 'EDIÇÃO PADRÃO'),
          folderLabels: new Set(comic.folderLabel ? [comic.folderLabel] : []),
          cover: comic.cover || '',
          totalSize: 0,
          volumesById: new Map()
        });
      }

      const entry = grouped.get(key);
      if (comic.folderLabel) entry.folderLabels.add(comic.folderLabel);
      if (!entry.cover && comic.cover) entry.cover = comic.cover;
      entry.totalSize += Number(comic.totalSize || 0);

      for (const vol of comic.volumes || []) {
        const volKey = vol.id || `${vol.name}__${vol.size || 0}`;
        if (!entry.volumesById.has(volKey)) {
          entry.volumesById.set(volKey, vol);
        }
      }
    }

    const items = Array.from(grouped.values())
      .map((entry) => ({
        key: entry.key,
        title: entry.title,
        edition: entry.edition,
        folderLabel: Array.from(entry.folderLabels).slice(0, 2).join(' • '),
        cover: entry.cover,
        totalSize: entry.totalSize,
        volumes: Array.from(entry.volumesById.values()).sort((a, b) =>
          collator.compare(a.name, b.name)
        )
      }))
      .sort((a, b) => collator.compare(`${a.title} ${a.edition}`, `${b.title} ${b.edition}`));

    return { ...root, rootName: formatRootDisplayName(root.rootName), items };
  });
}

function normalizeImportedCatalog(raw) {
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.catalog)
      ? raw.catalog
      : Array.isArray(raw?.data)
        ? raw.data
        : [];

  if (!list.length) return [];

  const normalized = !list[0]?.items && (list[0]?.title || list[0]?.volumes)
    ? [{ rootId: ROOT_FOLDER_ID, rootName: 'HqDreaming', items: list }]
    : list;

  return remergeCatalog(normalized);
}

async function tryLoadStaticCatalog(timeoutMs = 12000) {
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
  if (!isAdmin()) return;
  if (isSyncing) return;
  isSyncing = true;
  if (syncBtn) syncBtn.disabled = true;

  try {
    const selectedRoot = rootFilter.value;
    if (selectedRoot && selectedRoot !== 'ALL' && selectedRoot !== ROOT_FOLDER_ID) {
      const targetRoot = unifiedCatalog.find((r) => r.rootId === selectedRoot) || {
        id: selectedRoot,
        name: 'Pasta selecionada'
      };
      if (!silent) statusEl.textContent = `Sincronizando ${formatRootDisplayName(targetRoot.rootName || targetRoot.name)}...`;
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
          statusEl.textContent = `📁 ${formatRootDisplayName(root.name)}: ${scanned} pastas • ${found} HQs${errs ? ` • ${errs} bloqueadas` : ''}`;
        });
        filesByRoot.set(root.id, res.files);
        unifiedCatalog = mergeByTitleAndEdition(rootFolders, filesByRoot);
        renderCatalog();
      }
    } else {
      const directFiles = rootChildren
        .filter((f) => isComicArchiveMime(f.mimeType, f.name))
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
    if (syncBtn) syncBtn.disabled = false;
  }
}

syncBtn?.addEventListener('click', () => {
  if (!isAdmin()) return;
  syncDrive(false);
});

exportJsonBtn?.addEventListener('click', () => {
  exportCatalogJson('catalogo.json');
});

importJsonBtn?.addEventListener('click', () => {
  if (!isAdmin()) return;
  jsonFileInput?.click();
});

jsonFileInput?.addEventListener('change', async (e) => {
  if (!isAdmin()) {
    e.target.value = '';
    return;
  }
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
  if (!isAdmin()) return;
  try {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE, 'readwrite');
      const req = tx.objectStore(CACHE_STORE).delete(CACHE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    statusEl.textContent = 'Cache limpo. Recarregue para ler o catalogo.json.';
  } catch {
    statusEl.textContent = 'Não foi possível limpar o cache.';
  }
});

async function init() {
  const cached = await readCache();
  if (cached?.data?.length) {
    unifiedCatalog = normalizeImportedCatalog(cached.data);
    populateRootFilter();
    renderCatalog('cache local');

    if (isAdmin() && !PUBLIC_READ_ONLY_CATALOG) {
      const fresh = await tryLoadStaticCatalog();
      if (fresh?.length) {
        unifiedCatalog = fresh;
        await writeCache(unifiedCatalog);
        populateRootFilter();
        renderCatalog('catalogo.json');
      }
    }
    return;
  }

  const staticCatalog = await tryLoadStaticCatalog(12000);
  if (staticCatalog?.length) {
    unifiedCatalog = staticCatalog;
    await writeCache(unifiedCatalog);
    populateRootFilter();
    renderCatalog('catalogo.json');
    return;
  }

  if (isAdmin()) {
    statusEl.textContent = 'catalogo.json não encontrado. Sincronize o Drive e exporte o JSON.';
  } else {
    statusEl.textContent = 'Catálogo estático indisponível no momento.';
  }
}

init();
