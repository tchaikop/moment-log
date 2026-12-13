const DB_NAME = 'MomentLogDB';
const DB_VERSION = 1;
const STORE_POSTS = 'posts';

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_POSTS)) {
        const store = db.createObjectStore(STORE_POSTS, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function getAllPosts() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_POSTS, 'readonly');
    const store = tx.objectStore(STORE_POSTS);
    const req = store.getAll();
    req.onsuccess = () => {
      const list = req.result || [];
      list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      resolve(list);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function savePost(post) {
  const db = await openDB();
  const now = Date.now();
  const normalized = {
    id: post.id || `post_${now}_${Math.random().toString(36).slice(2, 8)}`,
    title: (post.title || '').trim() || '제목 없는 기록',
    content: post.content || '',
    category: post.category || '감정일기',
    whoWith: post.whoWith || '',
    whereAt: post.whereAt || '',
    location: post.location || null,
    weather: post.weather || null,
    media: Array.isArray(post.media) ? post.media : [],
    likes: typeof post.likes === 'number' ? post.likes : 0,
    likedByMe: Boolean(post.likedByMe),
    comments: Array.isArray(post.comments) ? post.comments : [],
    createdAt: post.createdAt || now,
    updatedAt: now,
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_POSTS, 'readwrite');
    const store = tx.objectStore(STORE_POSTS);
    const req = store.put(normalized);
    req.onsuccess = () => resolve(normalized);
    req.onerror = () => reject(req.error);
  });
}

export async function deletePost(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_POSTS, 'readwrite');
    const store = tx.objectStore(STORE_POSTS);
    const req = store.delete(id);
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error);
  });
}

export async function exportBackupFile() {
  const posts = await getAllPosts();
  const payload = {
    appName: 'MomentLog',
    version: 1,
    exportedAt: new Date().toISOString(),
    count: posts.length,
    posts,
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const dateStr = new Date().toISOString().slice(0, 10);
  const a = document.createElement('a');
  a.href = url;
  a.download = `moment-log-backup-${dateStr}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  localStorage.setItem('moment_log_last_backup', String(Date.now()));
  return posts.length;
}

export async function importBackupSmartMerge(file) {
  const text = await file.text();
  const parsed = JSON.parse(text);
  const incomingPosts = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.posts)
      ? parsed.posts
      : null;

  if (!incomingPosts) {
    throw new Error('올바른 Moment Log 백업 파일 형식이 아닙니다.');
  }

  const existingPosts = await getAllPosts();
  const postMap = new Map();

  for (const item of existingPosts) {
    if (item && item.id) {
      postMap.set(item.id, item);
    }
  }

  let addedCount = 0;
  let updatedCount = 0;

  for (const raw of incomingPosts) {
    if (!raw || !raw.id) continue;
    const prev = postMap.get(raw.id);

    if (!prev) {
      postMap.set(raw.id, raw);
      addedCount += 1;
    } else {
      const prevTime = prev.updatedAt || prev.createdAt || 0;
      const nextTime = raw.updatedAt || raw.createdAt || 0;

      const commentMap = new Map();
      for (const c of prev.comments || []) {
        if (c?.id) commentMap.set(c.id, c);
      }
      for (const c of raw.comments || []) {
        if (c?.id && !commentMap.has(c.id)) {
          commentMap.set(c.id, c);
        }
      }

      const merged = nextTime >= prevTime ? { ...prev, ...raw } : { ...raw, ...prev };
      merged.comments = Array.from(commentMap.values()).sort(
        (a, b) => (a.createdAt || 0) - (b.createdAt || 0)
      );
      merged.likes = Math.max(prev.likes || 0, raw.likes || 0);
      merged.updatedAt = Math.max(prevTime, nextTime);

      postMap.set(raw.id, merged);
      updatedCount += 1;
    }
  }

  const db = await openDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_POSTS, 'readwrite');
    const store = tx.objectStore(STORE_POSTS);
    for (const item of postMap.values()) {
      store.put(item);
    }
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });

  return {
    total: postMap.size,
    addedCount,
    updatedCount,
  };
}
