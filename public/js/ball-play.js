// ball-play.js - 各ページのボール（.ball）と、練習日の丸（.days）を、さわると動くようにする
// ・小さいボール（見出しの下・指導方針）: 蹴ると飛んで弾み、転がって元の場所へ戻る
// ・練習日の丸: さわった丸が跳ね、両どなりにも伝わる。休みの日は跳ねない
// ・締めの大きなボール: さわると重そうに弾む
// トップのリフティングは別（js/pages/home.js）。「視差効果を減らす」設定の端末では何も動かさない

document.addEventListener('DOMContentLoaded', function() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !Element.prototype.animate) return;

    document.querySelectorAll('.page-head .ball, .pillars .ball').forEach(makeKickable);
    document.querySelectorAll('.days').forEach(makeDaysHop);
    document.querySelectorAll('.closing').forEach(makeBigBallBounce);

    // 画面に入ってきたら一度だけ順番に跳ねて、さわれることを伝える
    onFirstView('.days', days => {
        days.querySelectorAll('li:not(.off)').forEach((day, i) => hopDay(day, 0.35, i * 80));
    });
    onFirstView('.pillars article', article => {
        const ball = article.querySelector('.ball');
        if (ball) hop(ball, 34, [...article.parentElement.children].indexOf(article) * 110);
    });
});

function onFirstView(selector, callback) {
    if (!window.IntersectionObserver) return;
    const observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            observer.unobserve(entry.target);
            callback(entry.target);
        });
    }, { rootMargin: '0px 0px -20% 0px' });
    document.querySelectorAll(selector).forEach(element => observer.observe(element));
}

// その場で跳ねる。height から始めて、だんだん低く3回弾む
function hop(element, height, delay = 0, options = {}) {
    const UP = 'cubic-bezier(0.333, 0.667, 0.667, 1)', DOWN = 'cubic-bezier(0.333, 0, 0.667, 0.333)'; // 放物線と同じ速さの変化
    const bounces = [1, 0.3, 0.07];
    const total = bounces.reduce((sum, b) => sum + 2 * Math.sqrt(b), 0);
    const frames = [{ translate: '0 0', easing: UP, offset: 0 }];
    let t = 0;
    bounces.forEach(b => {
        const half = Math.sqrt(b) / total;
        frames.push({ translate: `0 ${-height * b}px`, easing: DOWN, offset: t + half });
        t += 2 * half;
        frames.push({ translate: '0 0', easing: UP, offset: Math.min(t, 1) });
    });
    const half = Math.sqrt(2 * height / 1500) * 1000; // 頂点までの時間（重力 1500px/秒²）
    return element.animate(frames, { duration: Math.max(half, 130) * total, delay, composite: 'replace', ...options });
}

// ---------- 蹴ると飛ぶ小さいボール ----------
function makeKickable(ball) {
    const GRAVITY = 1500;
    let x = 0, y = 0, vx = 0, vy = 0;   // 元の場所からのずれ（y は上がマイナス）と速さ
    let radius = 0, minX = 0, maxX = 0, room = 0, last = 0, raf = 0;

    ball.addEventListener('pointerdown', e => {
        if (e.button !== 0 || !e.isPrimary) return;
        const rect = ball.getBoundingClientRect();
        ball.getAnimations().forEach(animation => animation.cancel()); // 転がってくる途中・跳ねている途中でも蹴れる
        radius = ball.offsetWidth / 2;
        minX = -ball.offsetLeft;
        maxX = ball.parentElement.clientWidth - ball.offsetLeft - ball.offsetWidth;
        room = ball.offsetTop > 0 ? ball.offsetTop - 8 : 110; // 見出しでは帯の上端まで、指導方針では110pxまで
        if (!raf) {
            // 動きの途中で止めた場合は、見えていた場所から続ける
            const home = ball.getBoundingClientRect();
            x = rect.left + rect.width / 2 - (home.left + home.width / 2);
            x = Math.max(minX, Math.min(maxX, x));
            y = Math.min(0, rect.top + rect.height / 2 - (home.top + home.height / 2));
        }
        // さわった場所と反対の向きへ飛ぶ（左をさわれば右へ）
        const side = Math.max(-1, Math.min(1, (rect.left + rect.width / 2 - e.clientX) / radius));
        vx = side * 260 + (Math.random() - 0.5) * 160;
        vy = -Math.sqrt(2 * GRAVITY * Math.max(room + y, 12) * (0.75 + Math.random() * 0.25));
        if (!raf) {
            last = performance.now();
            raf = requestAnimationFrame(tick);
        }
    });

    function tick(now) {
        const dt = Math.max(0, Math.min((now - last) / 1000, 1 / 30));
        last = now;
        if (y < 0 || vy < 0) {
            vy += GRAVITY * dt;
            y += vy * dt;
            if (y >= 0 && vy > 0) { // 最初のコマは経過時間が0のことがあるので、落ちてきたときだけ着地とみなす
                y = 0;
                vy = vy > 130 ? -vy * 0.55 : 0;
            }
        } else {
            vx += (-7 * x - 4.6 * vx) * dt;  // 地面に着いたら、元の場所へ転がって戻る
        }
        x += vx * dt;
        if (x < minX) { x = minX; vx = Math.abs(vx) * 0.7; }
        if (x > maxX) { x = maxX; vx = -Math.abs(vx) * 0.7; }

        if (y === 0 && vy === 0 && Math.abs(x) < 0.3 && Math.abs(vx) < 3) {
            x = vx = 0;
            raf = 0;
            ball.style.transform = '';
            return;
        }
        // 角度はいつも「進んだ距離 ÷ 半径」。戻れば模様の向きも元どおりになる
        ball.style.transform = `translate(${x}px, ${y}px) rotate(${x / radius}rad)`;
        raf = requestAnimationFrame(tick);
    }
}

// ---------- 練習日 ----------
function makeDaysHop(days) {
    const items = [...days.children];
    days.addEventListener('pointerdown', e => {
        const index = items.indexOf(e.target.closest('li'));
        if (index < 0 || e.button !== 0 || !e.isPrimary || items[index].classList.contains('off')) return;
        items.forEach((day, i) => {
            const distance = Math.abs(i - index);
            if (distance <= 2) hopDay(day, [0.95, 0.35, 0.14][distance], distance * 70);
        });
    });
}

function hopDay(day, ratio, delay) {
    const circle = day.querySelector('.d');
    if (!circle || day.classList.contains('off')) return;
    const height = circle.offsetHeight * ratio;
    const motion = hop(circle, height, delay);
    // 「今日」の札はボールにのせて、ボールより少し高く上げる（同じ時間で動かすので重ならない）
    if (day.classList.contains('today')) {
        hop(day, height * 1.3, delay, { pseudoElement: '::before', duration: motion.effect.getTiming().duration });
    }
}

// ---------- 締めの大きなボール ----------
function makeBigBallBounce(closing) {
    const ball = closing.querySelector('.ball');
    if (!ball) return;
    // ボールの手前に文章の箱が重なっているので、箱ではなくさわった位置で見分ける
    closing.addEventListener('pointerdown', e => {
        if (e.button !== 0 || !e.isPrimary || e.target.closest('a, button')) return;
        const rect = ball.getBoundingClientRect();
        const dx = rect.left + rect.width / 2 - e.clientX, dy = rect.top + rect.height / 2 - e.clientY;
        if (Math.hypot(dx, dy) > ball.offsetWidth / 2) return;
        ball.animate([
            { transform: 'none', easing: 'ease-out' },
            { transform: 'scale(1.05, 0.93)', offset: 0.1, easing: 'cubic-bezier(0.333, 0.667, 0.667, 1)' },
            { transform: 'translateY(-64px) rotate(-14deg)', offset: 0.42, easing: 'cubic-bezier(0.333, 0, 0.667, 0.333)' },
            { transform: 'scale(1.04, 0.95)', offset: 0.72, easing: 'ease-out' },
            { transform: 'translateY(-10px)', offset: 0.84, easing: 'ease-in' },
            { transform: 'none' }
        ], { duration: 950 });
    });
}
