/* =====================================================================
   🎬 КИНО «Посмотреть нашу историю»
   Полноэкранное слайд-шоу из воспоминаний (user_memories), по датам.
   Отдельный файл: если удалить movie.js и movie.css, сайт работает как раньше.

   Как пользоваться:
   - Музыка: положи файл music.mp3 рядом с index.html. Нет файла — кино идёт без звука.
   - Управление: тап слева — назад, справа — вперёд, по центру — пауза.
     На компьютере: ← → пробел, Esc — выйти.
   ===================================================================== */
(function () {
    'use strict';

    // ---------- НАСТРОЙКИ (можно менять) ----------
    const CONFIG = {
        names: ['Сабина', 'Аким'],
        startDate: '2025-05-25',          // как в index.html (счётчик «Дней вместе»)
        music: 'music.mp3',               // файл музыки рядом с index.html
        musicVolume: 0.7,
        closingLines: ['И это только начало', 'Люблю тебя ❤️'],
        showYearCards: true,              // заставка «2025», «2026» перед новым годом
        photoMs: 6500,                    // сколько показывать фото (мс), плюс время на текст
        textMs: 5000,                     // сколько показывать слайд без фото (мс), плюс время на текст
        msPerChar: 40,                    // добавка за каждый символ текста
        maxMs: 14000
    };
    // ---------------------------------------------

    const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

    function parseDate(s) {
        if (!s || !String(s).includes('.')) return null;
        const [d, m, y] = String(s).split('.').map(Number);
        if (!d || !m || !y) return null;
        return new Date(y, m - 1, d);
    }
    function prettyDate(s) {
        const d = parseDate(s);
        return d ? `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}` : (s || '');
    }
    function daysTogether() {
        return Math.floor((Date.now() - new Date(CONFIG.startDate).getTime()) / 86400000);
    }
    function el(tag, cls, text) {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }
    function textDuration(base, text) {
        return Math.min(CONFIG.maxMs, base + String(text || '').length * CONFIG.msPerChar);
    }
    function wordForDays(n) {
        const a = n % 10, b = n % 100;
        if (a === 1 && b !== 11) return 'день';
        if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return 'дня';
        return 'дней';
    }

    // ---------- Сценарий: список слайдов ----------
    function buildScript(memories) {
        const items = memories
            .map(m => ({ ...m, _d: parseDate(m.date) }))
            .sort((a, b) => (a._d || 0) - (b._d || 0));

        const start = new Date(CONFIG.startDate);
        const script = [{ kind: 'intro', ms: 5500 }];
        let lastYear = null;
        items.forEach(m => {
            const y = m._d ? m._d.getFullYear() : null;
            if (CONFIG.showYearCards && y && y !== lastYear) {
                // первую заставку года не показываем, если это год начала (его видно на интро)
                if (lastYear !== null || y !== start.getFullYear()) script.push({ kind: 'year', year: y, ms: 2800 });
                lastYear = y;
            }
            const hasPhoto = m.type === 'photo' && m.image;
            script.push({
                kind: 'memory', m, photo: hasPhoto ? m.image : null,
                ms: textDuration(hasPhoto ? CONFIG.photoMs : CONFIG.textMs, (m.title || '') + (m.text || ''))
            });
        });
        script.push({ kind: 'end', ms: 0 }); // финал стоит, пока не закроют
        return script;
    }

    // ---------- Предзагрузка фото ----------
    const imgCache = {};
    function loadImage(url) {
        if (!url) return Promise.resolve(null);
        if (!imgCache[url]) {
            imgCache[url] = new Promise(resolve => {
                const img = new Image();
                img.decoding = 'async';
                img.onload = () => resolve(img);
                img.onerror = () => resolve(null);
                img.src = url;
            });
        }
        // если фото грузится дольше 5 секунд — показываем слайд без него
        return Promise.race([imgCache[url], new Promise(r => setTimeout(() => r(null), 5000))]);
    }

    // ---------- Плеер ----------
    let root, stage, barsBox, bars, btnPause, btnSound, audio, wakeLock;
    let script = [], idx = -1, timer = null, slideStart = 0, remaining = 0, paused = false, idleTimer = null;
    let showToken = 0, kbCounter = 0;

    function open() {
        const memories = Array.isArray(window.ourMemories) ? window.ourMemories : [];
        if (!memories.length) {
            alert('Воспоминания ещё загружаются, попробуй через пару секунд ❤️');
            return;
        }
        if (root) return;
        script = buildScript(memories);

        // Музыку запускаем прямо в момент нажатия — так телефоны разрешают звук
        startMusic();

        root = el('div', 'movie');
        root.setAttribute('role', 'dialog');
        root.setAttribute('aria-label', 'Наша история — кино');
        stage = el('div'); root.appendChild(stage);

        const top = el('div', 'movie-top');
        barsBox = el('div', 'movie-bars');
        bars = script.map(() => { const b = el('div', 'movie-bar'); b.appendChild(el('i')); barsBox.appendChild(b); return b; });
        top.appendChild(barsBox);
        const buttons = el('div', 'movie-buttons');
        btnSound = el('button', null, '🔊'); btnSound.title = 'Звук'; btnSound.hidden = true;
        btnPause = el('button', null, '⏸'); btnPause.title = 'Пауза';
        const btnNext = el('button', null, '⏭'); btnNext.title = 'Дальше';
        const btnClose = el('button', null, '✕'); btnClose.title = 'Выйти';
        buttons.append(btnSound, btnPause, btnNext, btnClose);
        top.appendChild(buttons);
        root.appendChild(top);
        root.appendChild(el('div', 'movie-pause-badge', '⏸'));
        root.appendChild(el('div', 'movie-hint', '‹ назад   ·   пауза   ·   вперёд ›'));

        btnSound.onclick = (e) => { e.stopPropagation(); toggleSound(); };
        btnPause.onclick = (e) => { e.stopPropagation(); togglePause(); };
        btnNext.onclick = (e) => { e.stopPropagation(); go(idx + 1); };
        btnClose.onclick = (e) => { e.stopPropagation(); close(); };
        root.addEventListener('click', onTap);
        root.addEventListener('mousemove', wake);
        document.addEventListener('keydown', onKey);
        document.addEventListener('visibilitychange', onVisibility);

        document.body.appendChild(root);
        document.documentElement.style.overflow = 'hidden';
        requestAnimationFrame(() => root.classList.add('visible'));

        // Полный экран (Android/компьютер; на iPhone просто на всё окно)
        try { if (root.requestFullscreen) root.requestFullscreen().catch(() => {}); } catch (e) {}
        // Не даём экрану погаснуть во время кино
        try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then(l => { wakeLock = l; }).catch(() => {}); } catch (e) {}
        // Кнопка «назад» на Android закрывает кино, а не сайт
        history.pushState({ movie: true }, '');
        window.addEventListener('popstate', onPop);

        paused = false; idx = -1;
        wake();
        go(0);
    }

    function close(fromPop) {
        if (!root) return;
        clearTimeout(timer); clearTimeout(idleTimer);
        showToken++;
        document.removeEventListener('keydown', onKey);
        document.removeEventListener('visibilitychange', onVisibility);
        window.removeEventListener('popstate', onPop);
        if (!fromPop && history.state && history.state.movie) history.back();
        try { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); } catch (e) {}
        try { if (wakeLock) wakeLock.release(); } catch (e) {}
        wakeLock = null;
        fadeMusic(0, 700, () => { if (audio) { audio.pause(); audio = null; } });
        const r = root; root = null;
        r.classList.remove('visible');
        setTimeout(() => r.remove(), 800);
        document.documentElement.style.overflow = '';
    }
    function onPop() { close(true); }

    // ---------- Музыка ----------
    function startMusic() {
        try {
            audio = new Audio(CONFIG.music);
            audio.loop = true;
            audio.volume = 0;
            audio.addEventListener('error', () => { if (btnSound) btnSound.hidden = true; audio = null; });
            const p = audio.play();
            if (p && p.then) {
                p.then(() => { if (btnSound) btnSound.hidden = false; fadeMusic(CONFIG.musicVolume, 2500); })
                 .catch(() => { // файла нет или браузер запретил — кнопка звука даст включить вручную
                     if (audio && btnSound && !audio.error) { btnSound.hidden = false; btnSound.textContent = '🔇'; }
                 });
            }
        } catch (e) { audio = null; }
    }
    let fadeTimer = null;
    function fadeMusic(target, ms, done) {
        clearInterval(fadeTimer);
        if (!audio) { done && done(); return; }
        const from = audio.volume, steps = Math.max(1, Math.round(ms / 50)); let i = 0;
        fadeTimer = setInterval(() => {
            i++;
            try { audio.volume = Math.max(0, Math.min(1, from + (target - from) * i / steps)); } catch (e) {}
            if (i >= steps) { clearInterval(fadeTimer); done && done(); }
        }, 50);
    }
    function toggleSound() {
        if (!audio) return;
        if (audio.paused || audio.muted) {
            audio.muted = false;
            audio.play().then(() => { btnSound.textContent = '🔊'; fadeMusic(CONFIG.musicVolume, 800); }).catch(() => {});
        } else {
            audio.muted = true; btnSound.textContent = '🔇';
        }
    }

    // ---------- Управление ----------
    function onTap(e) {
        if (e.target.closest('button')) return;
        wake();
        if (Date.now() - lastScroll < 600) return;          // это был скролл текста, а не тап
        if (e.target.closest('.movie-text.scrollable')) {    // тап по длинному тексту = пауза/продолжить
            togglePause(); return;
        }
        const x = e.clientX / window.innerWidth;
        if (x < 0.3) go(idx - 1);
        else if (x > 0.7) go(idx + 1);
        else togglePause();
    }
    function onKey(e) {
        if (e.key === 'Escape') close();
        else if (e.key === 'ArrowRight') go(idx + 1);
        else if (e.key === 'ArrowLeft') go(idx - 1);
        else if (e.key === ' ') { e.preventDefault(); togglePause(); }
        else return;
        wake();
    }
    // Пауза кино НЕ останавливает музыку (выключить звук — кнопкой 🔊).
    // Музыка замолкает только когда сайт свёрнут или экран заблокирован.
    function onVisibility() {
        if (document.hidden) {
            if (!paused) togglePause();
            if (audio && !audio.paused) audio.pause();
        } else if (audio && audio.paused && !audio.muted && btnSound && btnSound.textContent === '🔊') {
            audio.play().catch(() => {});
        }
    }
    function wake() {
        if (!root) return;
        root.classList.remove('idle');
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => { if (root && !paused) root.classList.add('idle'); }, 3500);
    }

    // ---------- Длинный текст: листаем пальцем ----------
    let lastScroll = 0;
    function setupScroll(t, s) {
        const check = () => {
            const over = t.scrollHeight > t.clientHeight + 4;
            t.classList.toggle('scrollable', over);
            t.classList.toggle('at-end', t.scrollTop + t.clientHeight >= t.scrollHeight - 4);
            if (over && root && script[idx] === s && !s.extended) {
                // если текст не помещается — даём на слайд больше времени
                s.extended = true;
                const extra = Math.min(12000, Math.round((t.scrollHeight - t.clientHeight) * 25));
                s.ms += extra;
                if (!paused) { remaining = remaining - (Date.now() - slideStart) + extra; schedule(remaining); }
                else remaining += extra;
                const bar = bars[idx]; bar.classList.remove('now'); bar.style.setProperty('--dur', s.ms + 'ms');
                void bar.offsetWidth; bar.classList.add('now');
            }
        };
        setTimeout(check, 50);
        const startReading = () => {
            lastScroll = Date.now();
            if (!paused) { togglePause(); root && root.classList.add('reading'); }
        };
        t.addEventListener('scroll', () => { lastScroll = Date.now(); t.classList.toggle('at-end', t.scrollTop + t.clientHeight >= t.scrollHeight - 4); }, { passive: true });
        t.addEventListener('touchmove', startReading, { passive: true });
        t.addEventListener('wheel', startReading, { passive: true });
    }

    function togglePause() {
        if (!root) return;
        paused = !paused;
        root.classList.toggle('paused', paused);
        if (!paused) root.classList.remove('reading');
        btnPause.textContent = paused ? '▶' : '⏸';
        if (paused) {
            clearTimeout(timer);
            remaining = Math.max(0, remaining - (Date.now() - slideStart));
            root.classList.remove('idle');
        } else {
            schedule(remaining);
            wake();
        }
    }

    function schedule(ms) {
        clearTimeout(timer);
        if (!ms) return;
        slideStart = Date.now(); remaining = ms;
        timer = setTimeout(() => go(idx + 1), ms);
    }

    // ---------- Показ слайда ----------
    async function go(n) {
        if (!root) return;
        n = Math.max(0, Math.min(script.length - 1, n));
        if (n === idx) return;
        idx = n;
        const token = ++showToken;
        clearTimeout(timer);
        const s = script[n];

        // предзагружаем следующие фото заранее
        script.slice(n + 1, n + 3).forEach(x => x.photo && loadImage(x.photo));

        let img = null;
        if (s.photo) img = await loadImage(s.photo);
        if (token !== showToken || !root) return;

        const slide = render(s, img);
        slide.style.setProperty('--dur', (s.ms || 8000) + 1500 + 'ms');

        // полоски прогресса
        bars.forEach((b, i) => {
            b.classList.toggle('done', i < n);
            b.classList.remove('now');
        });
        const bar = bars[n];
        bar.style.setProperty('--dur', (s.ms || 1) + 'ms');
        void bar.offsetWidth;
        if (s.ms) bar.classList.add('now'); else bar.classList.add('done');

        // плавная смена: новый слайд проявляется поверх старого
        const old = Array.from(stage.children);
        stage.appendChild(slide);
        requestAnimationFrame(() => requestAnimationFrame(() => slide.classList.add('in')));
        setTimeout(() => old.forEach(o => o.remove()), 1600);

        if (s.kind === 'end') fadeMusic(CONFIG.musicVolume * 0.4, 4000);
        else if (audio && audio.volume < CONFIG.musicVolume * 0.9 && !audio.paused) fadeMusic(CONFIG.musicVolume, 1500);

        if (paused) { remaining = s.ms; return; }
        schedule(s.ms);
    }

    function render(s, img) {
        const slide = el('div', 'movie-slide');

        if (s.kind === 'intro') {
            slide.classList.add('movie-card');
            const c = el('div', 'movie-caption');
            c.appendChild(el('div', 'movie-kicker movie-line', 'Наша история'));
            const names = el('h1', 'movie-names movie-line');
            names.append(CONFIG.names[0] + ' ', el('span', 'amp', '&'), ' ' + CONFIG.names[1]);
            c.appendChild(names);
            const d = new Date(CONFIG.startDate);
            c.appendChild(el('div', 'movie-sub movie-line', `с ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`));
            slide.appendChild(c);
            return slide;
        }

        if (s.kind === 'year') {
            slide.classList.add('movie-card');
            const c = el('div', 'movie-caption');
            c.appendChild(el('div', 'movie-year movie-line', String(s.year)));
            slide.appendChild(c);
            return slide;
        }

        if (s.kind === 'end') {
            slide.classList.add('movie-card');
            const c = el('div', 'movie-caption');
            const days = daysTogether();
            c.appendChild(el('div', 'movie-kicker movie-line', 'Мы вместе уже'));
            const big = el('div', 'movie-big movie-line', '0');
            c.appendChild(big);
            c.appendChild(el('div', 'movie-sub movie-line', wordForDays(days)));
            CONFIG.closingLines.forEach((t, i) => {
                const line = el('div', i === 0 ? 'movie-title movie-line' : 'movie-sub movie-line', t);
                if (i === 0) line.style.marginTop = '26px';
                c.appendChild(line);
            });
            const actions = el('div', 'movie-end-actions movie-line');
            const again = el('button', 'main', '↻ Ещё раз');
            const exit = el('button', null, 'Выйти');
            again.onclick = (e) => { e.stopPropagation(); fadeMusic(CONFIG.musicVolume, 1500); if (audio) { try { audio.currentTime = 0; } catch (er) {} } go(0); };
            exit.onclick = (e) => { e.stopPropagation(); close(); };
            actions.append(again, exit);
            c.appendChild(actions);
            slide.appendChild(c);
            // счётчик дней «набегает»
            const t0 = performance.now() + 800, dur = 2200;
            (function tick(now) {
                if (!big.isConnected && now > t0 + 100) return;
                const p = Math.max(0, Math.min(1, (now - t0) / dur));
                big.textContent = Math.round(days * (1 - Math.pow(1 - p, 3)));
                if (p < 1) requestAnimationFrame(tick);
            })(performance.now());
            return slide;
        }

        // воспоминание
        const m = s.m;
        if (img) {
            const bg = el('div', 'movie-bg');
            bg.style.backgroundImage = `url("${String(s.photo).replace(/"/g, '%22')}")`;
            slide.appendChild(bg);
            const photo = el('img', 'movie-photo kb' + (1 + (kbCounter++ % 4)));
            photo.src = img.src; photo.alt = m.title || '';
            // если пропорции фото сильно не совпадают с экраном — показываем фото целиком на размытом фоне
            const ia = img.naturalWidth / img.naturalHeight, sa = window.innerWidth / window.innerHeight;
            if (Math.max(ia / sa, sa / ia) > 1.6) photo.classList.add('contain');
            slide.appendChild(photo);
            slide.appendChild(el('div', 'movie-shade'));
        } else {
            slide.classList.add('textonly');
        }

        const c = el('div', 'movie-caption');
        if (m.date) c.appendChild(el('div', 'movie-date', prettyDate(m.date)));
        if (m.title) c.appendChild(el('h2', 'movie-title', m.title));
        if (m.text) {
            const isChat = m.type !== 'photo' && m.type !== 'event';
            const t = el('div', 'movie-text' + (isChat ? ' quote' : ''));
            if (isChat) { t.appendChild(el('span', 'who', (m.sender || 'Мы') + ':')); t.append('«' + m.text + '»'); }
            else t.textContent = m.text;
            c.appendChild(t);
            c.appendChild(el('div', 'movie-scroll-hint', '↓ листай, чтобы дочитать'));
            setupScroll(t, s);
        }
        slide.appendChild(c);
        return slide;
    }

    // ---------- Кнопка на странице ----------
    window.openOurMovie = open;
    document.addEventListener('click', (e) => {
        if (e.target.closest && e.target.closest('#open-movie-btn')) open();
    });
})();
