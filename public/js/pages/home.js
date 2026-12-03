// home.js - ホーム固有のJavaScript
// 1. 最新のお知らせ（日付と題名）を表示する
// 2. ヒーローのリフティング（ボールをタップして蹴り上げ、回数を数える）

document.addEventListener('DOMContentLoaded', function() {
    loadLatestNews();
    startLifting();
});

// ---------- 1. 最新のお知らせ ----------
async function loadLatestNews() {
    const list = document.getElementById('latest-news');
    if (!list) return;
    const utils = window.commonUtils;
    try {
        const newsData = await utils.fetchData('/api/news?limit=3');

        if (newsData.length === 0) {
            list.innerHTML = '<li class="status-msg">現在お知らせはありません。</li>';
            return;
        }

        // 題名を押すと、お知らせ一覧のその記事へ（news.js が記事に id="news-番号" を付ける）
        list.innerHTML = newsData.map(news => {
            const date = utils.formatDate(news.created_at);
            const id = Number(news.id);
            return `<li><a href="news.html#news-${id}">` +
                `<time class="num" datetime="${utils.escapeHtml(date)}">${utils.escapeHtml(date.replace(/-/g, '.'))}</time>` +
                `<strong>${utils.escapeHtml(news.title)}</strong></a></li>`;
        }).join('');

    } catch (error) {
        console.error('ニュース読み込みエラー:', error);
        list.innerHTML = '<li class="error-message">お知らせの読み込み中にエラーが発生しました。</li>';
    }
}

// ---------- 2. リフティング ----------
// ボールは .stage（文字とボタンの下／PCでは右半分）の中だけを飛ぶ。
// 文字やボタンの上に来ると、ボールを狙ったタップがボタンに入ってしまうため。
function startLifting() {
    const hero = document.getElementById('hero');
    const stage = document.getElementById('stage');
    const cv = document.getElementById('lift-ball');
    if (!hero || !stage || !cv || !cv.getContext) return;

    const ctx = cv.getContext('2d');
    const countBox = document.getElementById('lift-count'), countEl = countBox.firstElementChild;
    const msgEl = document.getElementById('lift-msg'), bestEl = document.getElementById('lift-best'), hint = document.getElementById('lift-hint');
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const NAVY = '#18296a', LIME = '#bae306';
    const GAP = 12;                                  // ボールの上端と、上の文字・ボタンとのすき間
    let W = 0, H = 0, r = 44, g = 1500, dpr = 1;
    let left = 0, top = 0;                           // ボールが飛べる範囲の左端と上端（ヒーロー内の座標）
    const b = { x: 0, y: 0, vx: 0, vy: 0, a: 0, va: 0, rest: true };
    const COOLDOWN = 300;                            // 蹴ってから次に蹴れるまで（ms）。連打で数を稼げないように
    let count = 0, best = 0, alive = false, played = false, raf = 0, last = 0, squash = 0, chips = [], lastKick = -Infinity;
    try { best = +localStorage.getItem('vso-lift-best') || 0; } catch (e) {}

    function showBest() {
        bestEl.textContent = best;
    }
    function showCount() {
        countEl.textContent = count;
        countBox.className = 'count num' + (count > 99 ? ' d3' : count > 9 ? ' d2' : '');
    }
    const minX = () => left + r, maxX = () => W - r, ceil = () => top + r + GAP, ground = () => H - r;

    function size() {
        const w = hero.clientWidth, h = hero.clientHeight;
        if (!w || !h) return;                        // まだ大きさが決まっていないときは何もしない
        const hb = hero.getBoundingClientRect(), sb = stage.getBoundingClientRect();
        const oldMin = W ? minX() : 0, oldMax = W ? maxX() : 0;
        left = sb.left - hb.left; top = sb.top - hb.top;
        W = w; H = h; dpr = Math.min(window.devicePixelRatio || 1, 2);
        cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
        r = Math.max(40, Math.min(60, W * 0.11)); g = 2.2 * H;
        // 幅が変わったら、ボールは飛べる範囲の中で同じ割合の位置に置き直す
        b.x = oldMax > oldMin ? minX() + (b.x - oldMin) / (oldMax - oldMin) * (maxX() - minX()) : (minX() + maxX()) / 2;
        b.x = Math.max(minX(), Math.min(maxX(), b.x));
        if (b.rest || b.y > ground()) b.y = ground();
        draw();
    }

    function kick(px) {
        if (!b.rest && b.vy < -60) return;           // 上がっている途中のボールは蹴れない（連打で数を稼げないように）
        const now = performance.now();
        if (now - lastKick < COOLDOWN) return;      // 天井近くでは上がる量が小さいので、時間でも間を空ける
        lastKick = now;
        if (!alive) { count = 0; alive = true; }
        played = true; hint.hidden = true; msgEl.textContent = '';
        count++; showCount();
        if (!reduce) countEl.animate([{ transform: 'scale(1.07)' }, { transform: 'scale(1)' }], { duration: 150, easing: 'ease-out' });
        // 蹴り上げる高さ。飛べる範囲の上端（文字・ボタンの下）より上には行かない
        const room = Math.max(b.y - ceil(), 0);
        const rise = Math.min(H * (0.42 + Math.random() * 0.2), room * (0.75 + Math.random() * 0.25));
        b.vy = -Math.sqrt(2 * g * rise);
        const off = Math.max(-1, Math.min(1, (b.x - px) / r));
        b.vx = b.vx * 0.25 + off * 0.36 * Math.min(W - left, 760) + (Math.random() - 0.5) * 50;
        b.va = b.vx / r; b.rest = false; squash = 0.6;
        wake();
    }
    function drop() {
        alive = false;
        if (count > best) { best = count; try { localStorage.setItem('vso-lift-best', best); } catch (e) {} }
        showBest();
        const word = count >= 50 ? 'すごい。その足、練習で見せてくれ。' : count >= 20 ? 'うまい。' : count >= 5 ? 'いい感じ。' : 'もう1回。';
        msgEl.textContent = '記録' + count + '回。' + word;
    }
    function splash(v) {
        const n = Math.min(12, 4 + Math.floor(v / 220));
        for (let i = 0; i < n; i++) chips.push({ x: b.x + (Math.random() - 0.5) * r * 1.4, y: H - 2, vx: (Math.random() - 0.5) * 320, vy: -(120 + Math.random() * v * 0.3), s: 1.6 + Math.random() * 2.2, t: 0 });
    }
    function step(dt) {
        if (!b.rest) {
            b.vy += g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.va * dt;
            if (b.x < minX()) { b.x = minX(); b.vx = -b.vx * 0.8; b.va = -b.va * 0.5; }
            if (b.x > maxX()) { b.x = maxX(); b.vx = -b.vx * 0.8; b.va = -b.va * 0.5; }
            if (b.y < ceil() && b.vy < 0) { b.y = ceil(); b.vy = -b.vy * 0.4; }
            if (b.y >= ground()) {
                b.y = ground();
                if (alive) drop();
                if (b.vy > 160) { if (!reduce) splash(b.vy); squash = 1; b.vy = -b.vy * 0.48; b.vx *= 0.78; }
                else { b.vy = 0; b.vx *= Math.pow(0.12, dt); if (Math.abs(b.vx) < 8) { b.vx = 0; b.rest = true; } }
                b.va = b.vx / r;
            }
        }
        squash *= Math.pow(0.0005, dt);
        for (const c of chips) { c.t += dt; c.vy += g * 0.9 * dt; c.x += c.vx * dt; c.y += c.vy * dt; }
        chips = chips.filter(c => c.t < 0.7 && c.y < H + 4);
    }
    function poly(n, rad, rot) {
        ctx.beginPath();
        for (let i = 0; i < n; i++) { const t = rot + i * Math.PI * 2 / n; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(t) * rad, Math.sin(t) * rad); }
        ctx.closePath();
    }
    function draw() {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, W, H);
        // 飛べる範囲の外（文字・ボタンの上）には描かない。最初に上から落ちてくるときも、範囲の上端から現れる
        ctx.save();
        ctx.beginPath(); ctx.rect(left, top, W - left, H - top); ctx.clip();
        // 影
        const hN = Math.max(0, Math.min(1, (H - r - b.y) / (H * 0.7)));
        ctx.fillStyle = 'rgba(24,41,106,' + (0.2 * (1 - hN * 0.75)) + ')';
        ctx.beginPath(); ctx.ellipse(b.x, H - 3, r * (1 - hN * 0.55), 5, 0, 0, 7); ctx.fill();
        // 人工芝のゴムチップ
        ctx.fillStyle = NAVY;
        for (const c of chips) { ctx.globalAlpha = 1 - c.t / 0.7; ctx.beginPath(); ctx.arc(c.x, c.y, c.s, 0, 7); ctx.fill(); }
        ctx.globalAlpha = 1;
        // ボール
        const sq = reduce ? 0 : squash;
        ctx.save();
        ctx.translate(b.x, b.y + r * sq * 0.1); ctx.scale(1 + sq * 0.08, 1 - sq * 0.1); ctx.rotate(b.a);
        ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fillStyle = LIME; ctx.fill();
        ctx.save(); ctx.clip();
        ctx.fillStyle = NAVY; ctx.strokeStyle = NAVY; ctx.lineWidth = Math.max(2, r * 0.06); ctx.lineJoin = 'round';
        poly(5, r * 0.36, -Math.PI / 2); ctx.fill();
        for (let i = 0; i < 5; i++) {
            const t = -Math.PI / 2 + i * Math.PI * 2 / 5, c = Math.cos(t), s = Math.sin(t);
            ctx.beginPath(); ctx.moveTo(c * r * 0.36, s * r * 0.36); ctx.lineTo(c * r * 0.7, s * r * 0.7); ctx.stroke();
            ctx.save(); ctx.translate(c * r * 1.04, s * r * 1.04); poly(5, r * 0.38, t + Math.PI); ctx.fill(); ctx.restore();
        }
        ctx.restore();
        ctx.beginPath(); ctx.arc(0, 0, r - 1.5, 0, 7); ctx.lineWidth = 3; ctx.strokeStyle = NAVY; ctx.stroke();
        ctx.restore();
        ctx.restore();                               // 範囲の切り取りを戻す
        if (!played) { hint.style.left = b.x + 'px'; hint.style.top = (b.y - r - 16) + 'px'; }
    }
    function tick(t) {
        const dt = Math.max(0, Math.min((t - last) / 1000, 1 / 30)); last = t; // 最初のコマは t が last より前になることがある
        step(dt); draw();
        raf = (!b.rest || chips.length || squash > 0.01) ? requestAnimationFrame(tick) : 0;
    }
    function wake() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } }

    hero.addEventListener('pointerdown', e => {
        if (e.button !== 0 || !e.isPrimary) return;  // 右クリック・2本目の指では蹴らない
        if (e.target.closest('a, button')) return;
        const box = cv.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top;
        if (b.y + r <= top) return;                  // まだ範囲の上端より上にいて見えていないボール
        if (Math.hypot(x - b.x, y - b.y) <= r * 1.25 + 22) kick(x);
    });
    document.getElementById('kick-key').addEventListener('click', () => kick(b.x + (Math.random() - 0.5) * r));
    showBest(); size();
    if (window.ResizeObserver) { const ro = new ResizeObserver(size); ro.observe(hero); ro.observe(stage); } else addEventListener('resize', size);
    // 開いたときに一度だけ、ボールが上から落ちてくる（飛べる範囲の上端の外から）
    if (!reduce && W) { b.y = top - r; b.rest = false; hint.hidden = true; wake(); const iv = setInterval(() => { if (b.rest) { clearInterval(iv); if (!played) { hint.hidden = false; draw(); } } }, 120); }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(size);
}
