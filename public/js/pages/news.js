// news.js - お知らせ一覧。/api/news から記事を取得して表示する

document.addEventListener('DOMContentLoaded', function() {
    loadNewsList();
});

// 最初の何件分の投稿がそろったら一覧を出すか（Instagram は3件ずつ読み込まれる）
const FIRST_POSTS = 3;
const LIST_TIMEOUT = 10000;  // そろわなくても一覧を出すまでの時間（ms）
const POST_TIMEOUT = 15000;  // 出てこない投稿に「続きを見る」を出すまでの時間（ms）
const POST_GRACE = 2000;     // 投稿の表示と読み込み完了の、片方だけが来たときにもう片方を待つ時間（ms）

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function loadNewsList() {
    const container = document.querySelector('.news-container');
    const utils = window.commonUtils;
    const dribble = startDribble();
    const showList = () => {
        const wait = document.querySelector('.news-wait');
        if (wait) wait.hidden = true; // 公開直後は、ブラウザに残った古い news.html（.news-wait なし）で動くことがある
        container.classList.remove('is-waiting');
    };
    try {
        const newsData = await utils.fetchData('/api/news');
        dribble.advance();

        if (newsData.length === 0) {
            container.innerHTML = '<p class="status-msg">現在お知らせはありません。</p>';
            showList();
            return;
        }

        container.innerHTML = newsData.map(news => createNewsCard(news)).join('');

        // 投稿が出るまで時間がかかるので、最初の数件がそろうまでは読み込み中の画面のままにする。
        // 残りは1件ずつ、出るまで「読み込み中」の面をかぶせておく
        const posts = watchPosts(container);
        const firstPosts = posts.filter(post => post.index < FIRST_POSTS).map(post => post.ready);
        const embeds = posts.length && window.instagramManager ? window.instagramManager.initializeEmbeds() : Promise.resolve();
        embeds.then(dribble.advance, () => {}); // 失敗したときの表示は instagram-manager.js がする
        if (firstPosts.length) firstPosts[0].then(dribble.advance);

        // 待つ投稿がないとき・時間切れや失敗のときは、シュートせずにそのまま一覧を出す
        const allShown = await Promise.race([Promise.all(firstPosts).then(results => results.every(Boolean)), sleep(LIST_TIMEOUT)]);
        if (firstPosts.length && allShown) await dribble.shoot();
        showList();

        // 一覧を出した後で Instagram の読み込みに失敗すると記事の高さが変わるので、移動し直す
        const jump = jumpToLinkedArticle();
        embeds.then(jump, jump);

    } catch (error) {
        console.error('ニュース読み込みエラー:', error);
        // common-utils.js が読み込めなかったときも表示できるよう、ここでは直接書く
        container.innerHTML = '<p class="error-message">お知らせの読み込み中にエラーが発生しました。</p>';
        showList();
    }
}

// 投稿が表示されるのを1件ずつ見張り、出たら「読み込み中」の面を外す。
// 戻り値は { index: 何番目の記事か, ready: 出たら true、失敗なら false で解決する Promise } の配列
function watchPosts(container) {
    return [...container.children].flatMap((card, index) => {
        const preview = card.querySelector('.ig-preview');
        if (!preview) return [];

        const ready = new Promise(resolve => {
            let loaded = false, grace = 0;
            const finish = shown => {
                observer.disconnect();
                clearTimeout(timer);
                clearTimeout(grace);
                preview.classList.remove('is-loading', 'is-late');
                setTimeout(() => preview.querySelector('.ig-wait').remove(), 300); // 消える動き（250ms）が終わってから
                resolve(shown);
            };
            // 面は残したまま理由を書き、「続きを見る」を出す。この後に投稿が出てきたら finish で面を外す
            const giveUp = message => {
                clearTimeout(timer);
                preview.classList.add('is-late');
                preview.querySelector('.ig-wait-text').textContent = message;
                resolve(false);
            };
            const check = () => {
                if (preview.querySelector('.instagram-embed-error')) return finish(false);
                const iframe = preview.querySelector('iframe');
                if (!iframe) return;
                if (!iframe.dataset.watched) {
                    iframe.dataset.watched = 'true';
                    iframe.addEventListener('load', () => {
                        loaded = true;
                        clearTimeout(grace);
                        // 消された投稿では、読み込みが終わっても instagram-media-rendered が付かない
                        grace = setTimeout(() => giveUp('投稿を表示できませんでした'), POST_GRACE);
                        check();
                    });
                }
                // instagram-media-rendered は embed.js が高さを決めたときに付ける。写真はその少し後のことがあるので load も待つ。
                // ただし中の通信が1つ止まるだけで load は来なくなるので、長くは待たない
                if (!iframe.classList.contains('instagram-media-rendered')) return;
                if (loaded) finish(true);
                else if (!grace) grace = setTimeout(() => finish(true), POST_GRACE);
            };
            const observer = new MutationObserver(check);
            observer.observe(preview.querySelector('.ig-clip'), { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
            const timer = setTimeout(() => giveUp('投稿の読み込みに時間がかかっています'), POST_TIMEOUT);
        });
        return [{ index, ready }];
    });
}

// ---------- 読み込み中の画面：コーンを越えてゴールへ ----------
// advance(): 読み込みが1つ進んだ。ボールが次のコーンを越える（記事の取得 → Instagram の準備 → 最初の投稿）
// shoot():   そろった。今いる所からシュートし、ゴールに入ったら解決する
// 待っている間はその場で弾む。さわると高く上がる
function startDribble() {
    const pitch = document.querySelector('.pitch');
    if (!pitch) return { advance() {}, shoot: () => Promise.resolve() }; // 古い news.html が残っているとき
    const ball = pitch.querySelector('.ball'), goal = pitch.querySelector('.side-goal');
    const CONES = pitch.querySelectorAll('.cone').length;
    const GRAVITY = 2200, SHOT_TIME = 0.45;
    const size = ball.offsetWidth, radius = size / 2;
    // i 番目の区画の真ん中（news.css の置き方と同じ割り方）
    const fieldWidth = () => pitch.clientWidth - goal.clientWidth;
    const stationX = i => fieldWidth() * (i + 0.5) / (CONES + 1);
    let steps = 0, station = 0;

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !ball.animate) {
        // 弾ませず、進んだ分だけ場所を移す
        return {
            advance() {
                steps = Math.min(steps + 1, CONES);
                ball.style.transform = `translateX(${stationX(steps) - stationX(0)}px)`;
            },
            shoot: () => Promise.resolve()
        };
    }

    let x = stationX(0), y = 0, vx = 0, vy = 0, angle = 0, spin = 0; // x は中心、y は地面からの高さ（上がプラス）
    let state = 'dribble', scored = null, hitAt = 0, last = performance.now();
    const jumpSpeed = height => Math.sqrt(2 * GRAVITY * height);

    // 地面に着いたとき、次にどう動くかを決める
    function land() {
        y = 0;
        if (state === 'scored') {          // ゴールの中で小さく弾んで止まる
            vy = vy < -120 ? -vy * 0.45 : 0;
            vx *= 0.5;
        } else if (scored) {
            state = 'shot';
            const netX = fieldWidth() + goal.clientWidth * 0.5, netY = goal.clientHeight * 0.35;
            vx = (netX - x) / SHOT_TIME;
            vy = netY / SHOT_TIME + GRAVITY * SHOT_TIME / 2;
        } else if (station < steps) {
            station++;
            vy = jumpSpeed(size * 1.3);
            vx = (stationX(station) - x) / (2 * vy / GRAVITY);
        } else {
            x = stationX(station);         // 画面の幅が変わっても区画の真ん中にいる
            vx = 0;
            vy = jumpSpeed(size * 0.55);
        }
        spin = vx / radius;
    }

    function hitNet() {
        state = 'scored';
        vx = -50; vy = 0; spin = -2;
        hitAt = last;
        setTimeout(scored, 750);
    }

    // ネットを描く。push はふくらみ（0 で news.html と同じ形）。上の枠と地面につながった端は動かない
    function drawNet(push) {
        const p = push, mid = push * 0.64;
        goal.querySelector('.net').setAttribute('d',
            `M5 24H${51 + mid}M5 43H${62 + p}M5 62H${73 + p}M5 81H${84 + mid}` +
            `M17 5Q${26 + p * 0.5} 52 35 100M28 5Q${46.5 + p} 52 65 100M40 5Q${67.5 + p * 2} 52 95 100`);
    }

    function tick(now) {
        if (!pitch.offsetParent) return;   // 一覧に切り替わったら終わり
        const dt = Math.max(0, Math.min((now - last) / 1000, 1 / 30));
        last = now;
        vy -= GRAVITY * dt;
        x += vx * dt; y += vy * dt; angle += spin * dt;
        if (state === 'shot' && x >= fieldWidth() + goal.clientWidth * 0.5) hitNet();
        if (y <= 0 && vy <= 0) land();
        if (hitAt) {
            const t = (now - hitAt) / 1000;
            drawNet(16 * Math.exp(-4.5 * t) * Math.sin(t * 14));
        }
        ball.style.transform = `translate(${x - stationX(0)}px, ${-y}px) rotate(${angle}rad)`;
        requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);

    ball.addEventListener('pointerdown', e => {
        if (e.button !== 0 || !e.isPrimary || state !== 'dribble' || vx !== 0) return;
        vy = jumpSpeed(Math.max(pitch.clientHeight - size - y, 12));
        spin = (Math.random() < 0.5 ? -1 : 1) * 9;
    });

    return {
        advance() { steps = Math.min(steps + 1, CONES); },
        // 裏のタブなどで動きが止まっていても、一覧は必ず出す
        shoot: () => Promise.race([new Promise(resolve => { scored = resolve; }), sleep(2500)])
    };
}

// ホームの題名から来たとき（news.html#news-番号）は、その記事まで移動する。
// 記事は読み込み後に作るので、ブラウザの自動の移動が効かない。
// 文字（Webフォント）や Instagram の読み込みで上の記事の高さが変わるとずれるので、
// その後にも移動し直せるよう関数を返す。読んでいる人が自分でスクロールし始めたら、もう動かさない。
function jumpToLinkedArticle() {
    const target = location.hash ? document.getElementById(location.hash.slice(1)) : null;
    if (!target) return () => {};

    let userMoved = false;
    const stop = () => { userMoved = true; };
    ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(type => window.addEventListener(type, stop, { once: true, passive: true }));

    const go = () => { if (!userMoved) target.scrollIntoView(); };
    go();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(go);
    return go;
}

// 記事1件分のHTML
function createNewsCard(news) {
    const utils = window.commonUtils;
    const esc = utils.escapeHtml;
    const date = utils.formatDate(news.created_at);

    // Instagram埋め込み
    // 貼られたHTMLはそのまま入れない（紛れ込んだスクリプトが動くため）。投稿URLから公式と同じ形に組み立て直す
    // 古い instagram-manager.js（buildEmbedHtml なし）がブラウザのキャッシュに残っている間は埋め込みを出さない
    let instagramEmbed = '';
    const manager = window.instagramManager ? window.instagramManager.constructor : null;
    if (news.instagram_embed_code && news.instagram_embed_code.trim() &&
        manager && typeof manager.buildEmbedHtml === 'function') {
        const embedHtml = manager.buildEmbedHtml(news.instagram_embed_code);

        if (embedHtml) {
            const permalink = manager.getPermalink(news.instagram_embed_code);
            // 投稿ごとに本文の長さが違っても同じ高さで切り、下をぼかして続きはInstagramへ
            instagramEmbed = `
                <div class="ig-preview is-loading">
                    <div class="ig-clip" data-instagram-post="true">
                        ${embedHtml}
                    </div>
                    <div class="ig-wait"><span class="ball" aria-hidden="true"></span><span class="ig-wait-text">読み込み中</span></div>
                </div>
                <a href="${permalink}" class="read-more-link" target="_blank" rel="noopener">Instagramで続きを見る</a>
            `;
        } else {
            instagramEmbed = `
                <div class="instagram-embed-error">
                    <p>Instagram投稿の読み込みに失敗しました</p>
                    <p class="error-detail">埋め込みコードが無効です</p>
                </div>
            `;
        }
    }

    const authorName = news.author ? (news.author.full_name || news.author.username) : '管理者';

    return `
        <article class="news-card" id="news-${Number(news.id)}">
            <time class="news-date num" datetime="${esc(date)}">${esc(date.replace(/-/g, '.'))}</time>
            <h2 class="news-title">${esc(news.title)}</h2>
            <div class="news-content">
                ${news.content ? `<p class="news-text">${esc(news.content)}</p>` : ''}
                ${instagramEmbed}
            </div>
            <p class="news-author">投稿者: ${esc(authorName)}</p>
        </article>
    `;
}
