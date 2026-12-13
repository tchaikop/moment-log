import { useEffect, useMemo, useRef, useState } from 'react';
import {
  deletePost,
  exportBackupFile,
  getAllPosts,
  importBackupSmartMerge,
  savePost,
} from './db';

const POSTS_PER_PAGE = 5;

const THEMES = [
  { key: 'auto', label: '계절 자동' },
  { key: 'christmas', label: '크리스마스' },
  { key: 'winter', label: '겨울 스노우' },
  { key: 'spring', label: '봄 블라썸' },
  { key: 'summer', label: '여름 오션' },
  { key: 'autumn', label: '가을 코지' },
  { key: 'minimal', label: '미니멀 라이트' },
];

const THEME_PARTICLES = {
  christmas: ['❄️', '❅', '✨', '❄️', '🎄', '❄️'],
  winter: ['❄️', '❅', '❆', '❄️', '✨'],
  spring: ['🌸', ' petals', '🌺', '🌸', '✨'].map((v) =>
    v === ' petals' ? '🌷' : v
  ),
  summer: ['🫧', '💧', '✨', '🫧', '🐚'],
  autumn: ['🍁', '🍂', '🍃', '🍁', '🍂'],
  minimal: [''],
};

function getSeasonalThemeKey(date = new Date()) {
  const month = date.getMonth() + 1;
  if (month === 12) return 'christmas';
  if (month === 1 || month === 2) return 'winter';
  if (month >= 3 && month <= 5) return 'spring';
  if (month >= 6 && month <= 8) return 'summer';
  return 'autumn';
}

function toLocalDateStr(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatKoreanDateFromStr(dateStr) {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dateObj = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('ko-KR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  }).format(dateObj);
}

function formatDateTime(ts) {
  if (!ts) return '';
  return new Intl.DateTimeFormat('ko-KR', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts));
}

function mapWeatherCode(code) {
  if (code === 0) return { icon: '☀️', text: '맑음' };
  if ([1, 2].includes(code)) return { icon: '⛅', text: '구름 조금' };
  if (code === 3) return { icon: '☁️', text: '흐림' };
  if ([45, 48].includes(code)) return { icon: '🌫️', text: '안개' };
  if ([51, 53, 55, 61, 63, 65, 80, 81, 82].includes(code)) return { icon: '🌧️', text: '비' };
  if ([71, 73, 75, 77, 85, 86].includes(code)) return { icon: '❄️', text: '눈' };
  if ([95, 96, 99].includes(code)) return { icon: '⛈️', text: '천둥번개' };
  return { icon: '🌤️', text: '쾌적' };
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function AutoGrowTextarea({ value, onChange, placeholder }) {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(180, el.scrollHeight)}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      className="textarea-auto"
      value={value}
      onChange={onChange}
      placeholder={placeholder}
    />
  );
}

// Web Audio API 기반 오르골풍 징글벨 캐롤 플레이어
function useCarolAudio(enabled) {
  useEffect(() => {
    if (!enabled) return;

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    let timerId = null;
    let step = 0;

    // 징글벨 멜로디 (주파수 Hz, 박자 초)
    const melody = [
      [659.25, 0.28], [659.25, 0.28], [659.25, 0.56],
      [659.25, 0.28], [659.25, 0.28], [659.25, 0.56],
      [659.25, 0.28], [783.99, 0.28], [523.25, 0.42], [587.33, 0.16], [659.25, 0.9],
      [698.46, 0.28], [698.46, 0.28], [698.46, 0.42], [698.46, 0.16],
      [698.46, 0.28], [659.25, 0.28], [659.25, 0.28], [659.25, 0.28],
      [659.25, 0.28], [587.33, 0.28], [587.33, 0.28], [659.25, 0.28], [587.33, 0.56], [783.99, 0.65],
    ];

    const playNextNote = () => {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const [freq, dur] = melody[step % melody.length];
      step += 1;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime);

      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.045, ctx.currentTime + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0008, ctx.currentTime + dur * 0.95);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      osc.stop(ctx.currentTime + dur);

      timerId = setTimeout(playNextNote, dur * 1000 + 40);
    };

    playNextNote();

    return () => {
      if (timerId) clearTimeout(timerId);
      ctx.close().catch(() => {});
    };
  }, [enabled]);
}

function DynamicThemeBackground({ activeTheme }) {
  const particles = useMemo(() => {
    const symbols = THEME_PARTICLES[activeTheme] || THEME_PARTICLES.christmas;
    return Array.from({ length: 18 }, (_, i) => {
      const symbol = symbols[i % symbols.length];
      const left = ((i * 19 + 7) % 96) + 2;
      const delay = -((i * 1.3) % 12);
      const duration = 8 + (i % 7) * 1.6;
      const size = activeTheme === 'minimal' ? 36 + (i % 4) * 18 : 13 + (i % 4) * 4;
      const drift = (i % 2 === 0 ? 1 : -1) * (18 + (i % 5) * 8);
      return { id: i, symbol, left, delay, duration, size, drift };
    });
  }, [activeTheme]);

  return (
    <>
      <div className="dynamic-bg-layer" aria-hidden="true">
        {particles.map((p) => (
          <span
            key={`${activeTheme}_${p.id}`}
            className={`bg-particle ${
              activeTheme === 'summer'
                ? 'summer-bubble'
                : activeTheme === 'minimal'
                  ? 'minimal-orb'
                  : ''
            }`}
            style={{
              left: `${p.left}%`,
              top: activeTheme === 'minimal' ? `${(p.id * 17) % 85}%` : undefined,
              width: activeTheme === 'minimal' ? `${p.size}px` : undefined,
              height: activeTheme === 'minimal' ? `${p.size}px` : undefined,
              fontSize: activeTheme === 'minimal' ? undefined : `${p.size}px`,
              animationDelay: `${p.delay}s`,
              animationDuration: `${p.duration}s`,
              '--drift': `${p.drift}px`,
            }}
          >
            {p.symbol}
          </span>
        ))}
      </div>

      {activeTheme === 'christmas' && (
        <div className="santa-flyer" aria-hidden="true">
          🦌🛷🎅✨
        </div>
      )}
    </>
  );
}

export default function App() {
  const todayStr = useMemo(() => toLocalDateStr(new Date()), []);
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [isDateFiltered, setIsDateFiltered] = useState(false);

  const [posts, setPosts] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [view, setView] = useState('list'); // 'list' | 'editor' | 'detail'
  const [selectedId, setSelectedId] = useState(null);
  const [editingPost, setEditingPost] = useState(null);

  // Editor states
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [mediaList, setMediaList] = useState([]);
  const [locationInfo, setLocationInfo] = useState(null);
  const [isLocating, setIsLocating] = useState(false);

  // Comment state
  const [commentInput, setCommentInput] = useState('');

  // Theme, Carol & Drawer & Weather
  const [themePref, setThemePref] = useState(
    () => localStorage.getItem('moment_log_theme_pref') || 'auto'
  );
  const [carolOn, setCarolOn] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [weather, setWeather] = useState(null);
  const [toast, setToast] = useState('');

  const datePickerRef = useRef(null);
  const galleryInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const backupFileInputRef = useRef(null);

  const activeTheme = useMemo(() => {
    if (themePref === 'auto') return getSeasonalThemeKey(new Date());
    return themePref;
  }, [themePref]);

  useEffect(() => {
    document.documentElement.dataset.theme = activeTheme;
  }, [activeTheme]);

  useCarolAudio(carolOn);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? '' : prev));
    }, 2600);
  };

  const refreshPosts = async () => {
    const list = await getAllPosts();
    setPosts(list);
  };

  useEffect(() => {
    refreshPosts().catch(() => showToast('데이터를 불러오는 중 문제가 발생했어.'));
  }, []);

  // Open-Meteo real-time weather
  useEffect(() => {
    const fetchWeatherForCoords = async (lat, lon) => {
      try {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code`;
        const res = await fetch(url);
        if (!res.ok) return;
        const data = await res.json();
        const temp = data?.current?.temperature_2m;
        const code = data?.current?.weather_code;
        if (typeof temp === 'number') {
          const mapped = mapWeatherCode(code);
          setWeather({
            ...mapped,
            temp: Math.round(temp),
          });
        }
      } catch {
        // Ignore network error quietly
      }
    };

    fetchWeatherForCoords(37.675, 126.751);

    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          fetchWeatherForCoords(pos.coords.latitude, pos.coords.longitude);
        },
        () => {},
        { timeout: 5000 }
      );
    }
  }, []);

  const filteredPosts = useMemo(() => {
    if (!isDateFiltered) return posts;
    return posts.filter((p) => toLocalDateStr(p.createdAt) === selectedDate);
  }, [posts, isDateFiltered, selectedDate]);

  const totalPages = Math.max(1, Math.ceil(filteredPosts.length / POSTS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const pagedPosts = useMemo(() => {
    const start = (safePage - 1) * POSTS_PER_PAGE;
    return filteredPosts.slice(start, start + POSTS_PER_PAGE);
  }, [filteredPosts, safePage]);

  const selectedPost = useMemo(
    () => posts.find((p) => p.id === selectedId) || null,
    [posts, selectedId]
  );

  const handleOpenDatePicker = () => {
    const el = datePickerRef.current;
    if (!el) return;
    if (typeof el.showPicker === 'function') {
      el.showPicker();
    } else {
      el.click();
    }
  };

  const handleDateChange = (e) => {
    const nextDate = e.target.value;
    if (!nextDate) return;
    setSelectedDate(nextDate);
    setIsDateFiltered(true);
    setCurrentPage(1);
    setView('list');
  };

  const handleClearDateFilter = () => {
    setIsDateFiltered(false);
    setSelectedDate(todayStr);
    setCurrentPage(1);
  };

  const handleSelectTheme = (key) => {
    setThemePref(key);
    localStorage.setItem('moment_log_theme_pref', key);
    const label = THEMES.find((t) => t.key === key)?.label || key;
    showToast(`테마가 '${label}'으로 전체 적용됐어.`);
  };

  const handleFetchLocation = () => {
    if (!('geolocation' in navigator)) {
      showToast('이 기기에서는 위치 정보를 지원하지 않아.');
      return;
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lon = Number(pos.coords.longitude.toFixed(5));
        const mapUrl = `https://www.google.com/maps?q=${lat},${lon}`;
        setLocationInfo({ lat, lon, mapUrl });
        setIsLocating(false);
        showToast('현재 위치 좌표와 구글 지도 링크를 기록했어.');
      },
      () => {
        setIsLocating(false);
        showToast('위치 권한을 허용해 줘야 좌표를 기록할 수 있어.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const openNewEditor = () => {
    setEditingPost(null);
    setTitle('');
    setContent('');
    setMediaList([]);
    setLocationInfo(null);
    setView('editor');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openEditEditor = (post) => {
    setEditingPost(post);
    setTitle(post.title || '');
    setContent(post.content || '');
    setMediaList(Array.isArray(post.media) ? post.media : []);
    setLocationInfo(post.location || null);
    setView('editor');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleFilesSelected = async (event) => {
    const files = Array.from(event.target.files || []);
    if (files.length === 0) return;

    const added = [];
    for (const file of files) {
      const isVideo = file.type.startsWith('video/');
      const isImage = file.type.startsWith('image/');
      if (!isVideo && !isImage) continue;
      if (file.size > 35 * 1024 * 1024) {
        showToast(`${file.name}은 35MB를 넘어서 건너뛰었어.`);
        continue;
      }
      const dataUrl = await fileToDataUrl(file);
      added.push({
        id: `media_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        type: isVideo ? 'video' : 'image',
        name: file.name,
        dataUrl,
      });
    }

    setMediaList((prev) => [...prev, ...added]);
    event.target.value = '';
    if (added.length > 0) {
      showToast(`${added.length}개 미디어를 첨부했어.`);
    }
  };

  const handleRemoveMedia = (mediaId) => {
    setMediaList((prev) => prev.filter((m) => m.id !== mediaId));
  };

  const buildCreatedTimestamp = () => {
    if (editingPost?.createdAt) return editingPost.createdAt;
    if (!isDateFiltered || selectedDate === todayStr) return Date.now();
    const now = new Date();
    const [y, m, d] = selectedDate.split('-').map(Number);
    return new Date(
      y,
      m - 1,
      d,
      now.getHours(),
      now.getMinutes(),
      now.getSeconds()
    ).getTime();
  };

  const handleSavePost = async () => {
    const saved = await savePost({
      ...(editingPost || {}),
      title,
      content,
      media: mediaList,
      location: locationInfo,
      weather: editingPost?.weather || weather || null,
      createdAt: buildCreatedTimestamp(),
    });
    await refreshPosts();
    setSelectedId(saved.id);
    setView('detail');
    showToast(editingPost ? '기록을 수정했어.' : '새 기록을 저장했어.');
  };

  const handleDeletePost = async (postId) => {
    await deletePost(postId);
    await refreshPosts();
    setSelectedId(null);
    setView('list');
    showToast('기록을 삭제했어.');
  };

  const handleToggleLike = async (post) => {
    const nextLiked = !post.likedByMe;
    const nextLikes = Math.max(0, (post.likes || 0) + (nextLiked ? 1 : -1));
    await savePost({
      ...post,
      likedByMe: nextLiked,
      likes: nextLikes,
    });
    await refreshPosts();
  };

  const handleAddComment = async (post, e) => {
    e.preventDefault();
    const trimmed = commentInput.trim();
    if (!trimmed) return;
    const nextComments = [
      ...(post.comments || []),
      {
        id: `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        text: trimmed,
        createdAt: Date.now(),
      },
    ];
    await savePost({
      ...post,
      comments: nextComments,
    });
    setCommentInput('');
    await refreshPosts();
  };

  const handleDeleteComment = async (post, commentId) => {
    const nextComments = (post.comments || []).filter((c) => c.id !== commentId);
    await savePost({
      ...post,
      comments: nextComments,
    });
    await refreshPosts();
  };

  const handleExportBackup = async () => {
    try {
      const count = await exportBackupFile();
      showToast(`전체 ${count}개 기록 백업 파일을 저장했어.`);
    } catch {
      showToast('백업 내보내기 중 오류가 발생했어.');
    }
  };

  const handleImportBackup = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const result = await importBackupSmartMerge(file);
      await refreshPosts();
      showToast(
        `병합 완료! 새 글 ${result.addedCount}개 추가, 총 ${result.total}개 보관 중.`
      );
    } catch (err) {
      showToast(err?.message || '백업 파일을 읽을 수 없어.');
    }
  };

  const currentThemeLabel =
    THEMES.find((t) => t.key === activeTheme)?.label || activeTheme;

  return (
    <>
      <DynamicThemeBackground activeTheme={activeTheme} />

      <div className="app-shell">
        <header className="sticky-header">
          <div className="header-top-row">
            <h1
              className="brand-title"
              style={{ cursor: 'pointer' }}
              onClick={() => {
                handleClearDateFilter();
                setView('list');
              }}
            >
              <span>Moment Log</span>
              <span className="theme-pill">{currentThemeLabel}</span>
            </h1>
            <div className="header-actions">
              {view === 'list' && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={openNewEditor}
                >
                  + 새 글
                </button>
              )}
              <button
                type="button"
                className="btn icon-btn"
                aria-label="메뉴 열기"
                onClick={() => setDrawerOpen(true)}
              >
                ☰
              </button>
            </div>
          </div>

          <div className="date-weather-bar">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                position: 'relative',
                minWidth: 0,
              }}
            >
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleOpenDatePicker}
                title="날짜를 눌러 해당 날짜 기록 보기"
                style={{
                  padding: '4px 9px',
                  fontWeight: 700,
                  fontSize: '0.78rem',
                  background: isDateFiltered
                    ? 'var(--accent)'
                    : 'var(--surface-elevated)',
                  color: isDateFiltered
                    ? 'var(--accent-contrast)'
                    : 'var(--text-main)',
                }}
              >
                📅 {formatKoreanDateFromStr(selectedDate)}
              </button>

              <input
                ref={datePickerRef}
                type="date"
                value={selectedDate}
                onChange={handleDateChange}
                aria-label="날짜 선택"
                style={{
                  position: 'absolute',
                  opacity: 0,
                  width: '1px',
                  height: '1px',
                  pointerEvents: 'none',
                }}
              />

              {isDateFiltered && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={handleClearDateFilter}
                  style={{ padding: '4px 7px', fontSize: '0.72rem' }}
                >
                  전체
                </button>
              )}
            </div>

            {weather && (
              <span className="weather-chip" style={{ fontSize: '0.76rem' }}>
                <span>{weather.icon}</span>
                <span>{weather.text}</span>
                <strong>{weather.temp}°C</strong>
              </span>
            )}
          </div>
        </header>

        <main className="main-container">
          {view === 'list' && (
            <>
              {isDateFiltered && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: '0.84rem',
                    color: 'var(--text-sub)',
                    padding: '0 4px',
                  }}
                >
                  <span>
                    {formatKoreanDateFromStr(selectedDate)} 기록 ({filteredPosts.length}건)
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={handleClearDateFilter}
                  >
                    전체 목록으로
                  </button>
                </div>
              )}

              {pagedPosts.length === 0 ? (
                <div className="card empty-box">
                  <p>
                    {isDateFiltered
                      ? `${formatKoreanDateFromStr(selectedDate)}에 기록된 글이 없어.`
                      : '아직 기록된 글이 없어.'}
                  </p>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={openNewEditor}
                  >
                    {isDateFiltered ? '이 날짜에 기록 남기기' : '첫 기록 남기기'}
                  </button>
                </div>
              ) : (
                <div className="post-list">
                  {pagedPosts.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="post-item"
                      onClick={() => {
                        setSelectedId(item.id);
                        setView('detail');
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                    >
                      <div className="post-item-title">{item.title}</div>
                      <div className="post-item-meta">
                        <span>{formatDateTime(item.createdAt)}</span>
                        <div className="post-item-badges">
                          {item.media?.length > 0 && (
                            <span>📎 {item.media.length}</span>
                          )}
                          <span>♥ {item.likes || 0}</span>
                          <span>💬 {item.comments?.length || 0}</span>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {filteredPosts.length > 0 && (
                <nav className="pagination-bar" aria-label="페이지 이동">
                  {Array.from({ length: totalPages }, (_, idx) => idx + 1).map(
                    (pageNum) => (
                      <button
                        key={pageNum}
                        type="button"
                        className={`page-num-btn ${
                          pageNum === safePage ? 'active' : ''
                        }`}
                        onClick={() => {
                          setCurrentPage(pageNum);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                      >
                        {pageNum}
                      </button>
                    )
                  )}
                </nav>
              )}
            </>
          )}

          {view === 'editor' && (
            <div className="card">
              <div className="editor-sticky-bar">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setView(editingPost ? 'detail' : 'list')}
                >
                  취소
                </button>
                <strong>{editingPost ? '기록 수정' : '새 기록 작성'}</strong>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleSavePost}
                >
                  저장
                </button>
              </div>

              <div className="field-group">
                <label className="field-label">제목</label>
                <input
                  type="text"
                  className="input-text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="제목을 입력하세요"
                />
              </div>

              <div className="field-group">
                <label className="field-label">내용</label>
                <AutoGrowTextarea
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="오늘의 이야기, 감정, 기록을 자유롭게 적어보세요..."
                />
              </div>

              <div className="field-group">
                <label className="field-label">현재 위치 (구글 지도 연동)</label>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={handleFetchLocation}
                    disabled={isLocating}
                  >
                    {isLocating ? '위치 확인 중...' : '📍 현재 위치 자동 기록'}
                  </button>
                  {locationInfo && (
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => setLocationInfo(null)}
                    >
                      위치 제거
                    </button>
                  )}
                </div>
                {locationInfo && (
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-sub)' }}>
                    위도 {locationInfo.lat}, 경도 {locationInfo.lon} ·{' '}
                    <a
                      href={locationInfo.mapUrl}
                      target="_blank"
                      rel="noreferrer"
                      style={{ color: 'var(--accent)' }}
                    >
                      구글 지도 열기
                    </a>
                  </div>
                )}
              </div>

              <div className="field-group">
                <label className="field-label">사진(다중 선택) · 동영상 · 직접 촬영</label>
                <div className="media-toolbar">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => galleryInputRef.current?.click()}
                  >
                    🖼️ 갤러리 선택(사진·동영상)
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => cameraInputRef.current?.click()}
                  >
                    📷 직접 사진 찍기
                  </button>
                </div>

                <input
                  ref={galleryInputRef}
                  type="file"
                  accept="image/*,video/*"
                  multiple
                  style={{ display: 'none' }}
                  onChange={handleFilesSelected}
                />
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  style={{ display: 'none' }}
                  onChange={handleFilesSelected}
                />

                {mediaList.length > 0 && (
                  <div className="media-grid">
                    {mediaList.map((m) => (
                      <div key={m.id} className="media-card">
                        {m.type === 'video' ? (
                          <video
                            src={m.dataUrl}
                            className="media-preview"
                            controls
                          />
                        ) : (
                          <img
                            src={m.dataUrl}
                            alt={m.name}
                            className="media-preview"
                          />
                        )}
                        <button
                          type="button"
                          className="media-remove-btn"
                          aria-label="첨부 삭제"
                          onClick={() => handleRemoveMedia(m.id)}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {view === 'detail' && selectedPost && (
            <article className="card">
              <div className="editor-sticky-bar">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setView('list')}
                >
                  ← 목록
                </button>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => openEditEditor(selectedPost)}
                  >
                    수정
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => handleDeletePost(selectedPost.id)}
                  >
                    삭제
                  </button>
                </div>
              </div>

              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {formatDateTime(selectedPost.createdAt)}
                {selectedPost.weather
                  ? ` · ${selectedPost.weather.icon} ${selectedPost.weather.temp}°C`
                  : ''}
              </div>

              <h2 style={{ margin: '8px 0 10px', fontSize: '1.25rem' }}>
                {selectedPost.title}
              </h2>

              {selectedPost.location && (
                <div
                  style={{
                    fontSize: '0.85rem',
                    color: 'var(--text-sub)',
                    marginBottom: '12px',
                  }}
                >
                  위치:{' '}
                  <a
                    href={selectedPost.location.mapUrl}
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: 'var(--accent)' }}
                  >
                    구글 지도에서 보기 ({selectedPost.location.lat},{' '}
                    {selectedPost.location.lon})
                  </a>
                </div>
              )}

              {selectedPost.media?.length > 0 && (
                <div className="detail-media-list">
                  {selectedPost.media.map((m) =>
                    m.type === 'video' ? (
                      <video
                        key={m.id}
                        src={m.dataUrl}
                        className="detail-media-item"
                        controls
                      />
                    ) : (
                      <img
                        key={m.id}
                        src={m.dataUrl}
                        alt={m.name}
                        className="detail-media-item"
                      />
                    )
                  )}
                </div>
              )}

              <p
                style={{
                  whiteSpace: 'pre-wrap',
                  lineHeight: 1.65,
                  margin: '12px 0 18px',
                  fontSize: '0.96rem',
                }}
              >
                {selectedPost.content}
              </p>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <button
                  type="button"
                  className={`btn btn-sm ${
                    selectedPost.likedByMe ? 'btn-primary' : ''
                  }`}
                  onClick={() => handleToggleLike(selectedPost)}
                >
                  ♥ 좋아요 {selectedPost.likes || 0}
                </button>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  댓글 {selectedPost.comments?.length || 0}개
                </span>
              </div>

              <hr
                style={{
                  border: 'none',
                  borderTop: '1px solid var(--border)',
                  margin: '16px 0',
                }}
              />

              <form
                onSubmit={(e) => handleAddComment(selectedPost, e)}
                style={{ display: 'flex', gap: '8px' }}
              >
                <input
                  type="text"
                  className="input-text"
                  value={commentInput}
                  onChange={(e) => setCommentInput(e.target.value)}
                  placeholder="댓글을 남겨봐..."
                />
                <button type="submit" className="btn btn-primary btn-sm">
                  등록
                </button>
              </form>

              <div className="comment-list">
                {(selectedPost.comments || []).map((c) => (
                  <div key={c.id} className="comment-item">
                    <div>
                      <div>{c.text}</div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        {formatDateTime(c.createdAt)}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => handleDeleteComment(selectedPost, c.id)}
                    >
                      삭제
                    </button>
                  </div>
                ))}
              </div>
            </article>
          )}
        </main>

        {drawerOpen && (
          <div
            className="drawer-backdrop"
            onClick={() => setDrawerOpen(false)}
          >
            <aside
              className="drawer-panel"
              onClick={(e) => e.stopPropagation()}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <h3 style={{ margin: 0 }}>메뉴 & 백업</h3>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setDrawerOpen(false)}
                >
                  닫기 ✕
                </button>
              </div>

              <div>
                <div className="field-label" style={{ marginBottom: '8px' }}>
                  테마 선택 (동적 배경 일괄 적용)
                </div>
                <div className="theme-grid">
                  {THEMES.map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      className={`btn btn-sm ${
                        themePref === t.key ? 'btn-primary' : ''
                      }`}
                      onClick={() => handleSelectTheme(t.key)}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div className="field-label">배경 음악 (크리스마스 캐롤)</div>
                <button
                  type="button"
                  className={`btn ${carolOn ? 'btn-primary' : ''}`}
                  onClick={() => {
                    const next = !carolOn;
                    setCarolOn(next);
                    showToast(
                      next
                        ? '크리스마스 캐롤(징글벨) 재생 시작!'
                        : '배경음악을 껐어.'
                    );
                  }}
                >
                  {carolOn ? '🔔 캐롤 끄기 (재생 중)' : '🔕 캐롤 켜기 (징글벨)'}
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div className="field-label">데이터 백업 & 복원 (스마트 병합)</div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleExportBackup}
                >
                  전체 데이터 백업 내보내기 (.json)
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => backupFileInputRef.current?.click()}
                >
                  백업 파일 불러오기 (중복 제거 병합)
                </button>
                <input
                  ref={backupFileInputRef}
                  type="file"
                  accept="application/json,.json"
                  style={{ display: 'none' }}
                  onChange={handleImportBackup}
                />
                <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', margin: 0 }}>
                  내보낸 백업 파일을 불러오면 기존 글은 유지하면서 새 기록만 누적 병합돼.
                </p>
              </div>
            </aside>
          </div>
        )}

        {toast && <div className="toast-banner">{toast}</div>}
      </div>
    </>
  );
}
