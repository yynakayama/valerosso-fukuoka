// news.js - お知らせ一覧。/api/news から記事を取得して表示する

document.addEventListener('DOMContentLoaded', function() {
    loadNewsList();
});

async function loadNewsList() {
    const container = document.querySelector('.news-container');
    const utils = window.commonUtils;
    try {
        const newsData = await utils.fetchData('/api/news');
        utils.removeLoading();

        if (newsData.length === 0) {
            container.innerHTML = '<p class="status-msg">現在お知らせはありません。</p>';
            return;
        }

        container.innerHTML = newsData.map(news => createNewsCard(news)).join('');

        const jump = jumpToLinkedArticle();

        // Instagram埋め込みを初期化（少し遅延させる）。読み込みに失敗すると記事の高さが変わるので、終わったら移動し直す
        setTimeout(() => {
            if (window.instagramManager) window.instagramManager.initializeEmbeds().then(jump, jump);
        }, 500);

    } catch (error) {
        console.error('ニュース読み込みエラー:', error);
        // common-utils.js が読み込めなかったときも表示できるよう、ここでは直接書く
        container.innerHTML = '<p class="error-message">お知らせの読み込み中にエラーが発生しました。</p>';
    }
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
                <div class="ig-preview">
                    <div class="ig-clip" data-instagram-post="true">
                        ${embedHtml}
                    </div>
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
