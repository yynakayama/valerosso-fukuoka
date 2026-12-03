// common-loader.js - 共通パーツ読み込み＆ナビゲーション制御用JavaScript

// 共通パーツ（header.html / footer.html）の版。中身を変えたら上げる。
// サーバーは静的ファイルを30分キャッシュさせるので、版を付けないと古いヘッダーが新しいページに入ることがある
const PARTS_VERSION = '20261203-3';

class CommonLoader {
    constructor() {
        this.cache = new Map(); // 同じページ内で同じパーツを二度取りに行かない
    }

    /**
     * 共通パーツを読み込んで指定要素に挿入する
     * @param {string} url - 読み込むHTMLファイルのパス
     * @param {string} targetSelector - 挿入先のCSSセレクタ
     * @param {Function} callback - 読み込み完了後のコールバック関数
     */
    async loadComponent(url, targetSelector, callback = null) {
        try {
            let html = this.cache.get(url);

            if (!html) {
                const response = await fetch(url);
                if (!response.ok) {
                    throw new Error(`Failed to load ${url}: ${response.status}`);
                }
                html = await response.text();
                this.cache.set(url, html);
            }

            const targetElement = document.querySelector(targetSelector);
            if (targetElement) {
                targetElement.innerHTML = html;
                if (callback && typeof callback === 'function') {
                    callback();
                }
            } else {
                console.warn(`Target element not found: ${targetSelector}`);
            }

        } catch (error) {
            console.error('Error loading component:', error);
        }
    }

    /**
     * ヘッダーとフッターを一括読み込み
     * @param {string} currentPage - 現在のページ名（例: team, index）
     */
    async loadHeaderAndFooter(currentPage = '') {
        await this.loadComponent(`header.html?v=${PARTS_VERSION}`, 'header', () => {
            this.initializeNavigation(currentPage);
        });

        await this.loadComponent(`footer.html?v=${PARTS_VERSION}`, 'footer', () => {
            this.updateCopyrightYear();
        });
    }

    /**
     * 今いるページのリンクに aria-current を付け、スマホのメニューを使えるようにする
     * /team と /team.html のどちらで開いても同じリンクが選ばれるよう、拡張子を外して比べる
     * @param {string} currentPage - 現在のページ名（拡張子なし）
     */
    initializeNavigation(currentPage) {
        document.querySelectorAll('.nav a').forEach(link => {
            if (link.getAttribute('href').replace(/\.html$/, '') === currentPage) {
                link.setAttribute('aria-current', 'page');
            }
        });
        this.initializeMenu();
    }

    /**
     * スマホの「メニュー」ボタン（幅860px以下で表示）
     */
    initializeMenu() {
        const button = document.querySelector('.menu-btn');
        const nav = document.getElementById('site-nav');
        if (!button || !nav) {
            console.warn('メニューの要素が見つかりません');
            return;
        }

        const setOpen = (open) => {
            nav.classList.toggle('open', open);
            button.setAttribute('aria-expanded', String(open));
        };

        button.addEventListener('click', () => setOpen(!nav.classList.contains('open')));
        nav.querySelectorAll('a').forEach(link => link.addEventListener('click', () => setOpen(false)));
        // メニューの外をさわる・Escキーで閉じる
        document.addEventListener('click', (e) => {
            if (nav.classList.contains('open') && !nav.contains(e.target) && !button.contains(e.target)) setOpen(false);
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && nav.classList.contains('open')) {
                setOpen(false);
                button.focus();
            }
        });
        // 画面が広くなってメニューボタンが消えたら閉じておく（タブレットを横にしたときなど）
        const narrow = window.matchMedia('(max-width: 860px)');
        narrow.addEventListener('change', () => setOpen(false));
    }

    /**
     * ヘッダーを、下にスクロールしたら隠し、上にスクロールしたら出す
     * 次のときは隠さない: ページのいちばん上の近く／メニューを開いているとき／ヘッダー内にキーボードの選択があるとき
     */
    autoHideHeader() {
        const header = document.querySelector('.site-header');
        if (!header) return;

        const THRESHOLD = 6; // これより小さい動きでは切り替えない（指の細かな揺れでちらつかないように）
        let lastY = window.scrollY;
        let ticking = false;

        const update = () => {
            ticking = false;
            const y = window.scrollY;
            const maxY = document.documentElement.scrollHeight - window.innerHeight;
            if (y < 0 || y > maxY) return; // iPhone の引っぱり（上下端のバウンド）は無視

            header.classList.toggle('is-scrolled', y > 0);
            const dy = y - lastY;
            if (Math.abs(dy) < THRESHOLD) return;
            lastY = y;

            const keepShown = y <= header.offsetHeight ||
                header.querySelector('.nav.open') !== null ||
                hasKeyboardFocus(header);
            header.classList.toggle('is-hidden', dy > 0 && !keepShown);
        };

        window.addEventListener('scroll', () => {
            if (!ticking) {
                ticking = true;
                requestAnimationFrame(update);
            }
        }, { passive: true });
        // Tab キーでヘッダーのリンクに来たら出す（タップ・クリックで付いた選択では出さない）。
        // 選ばれている間の表示は site.css（:has(:focus-visible)）がすぐ出す。ここでは外れた後も出したままにする
        header.addEventListener('focusin', () => {
            if (hasKeyboardFocus(header)) header.classList.remove('is-hidden');
        });
    }

    /**
     * フッターの著作権年を更新
     */
    updateCopyrightYear() {
        const currentYear = new Date().getFullYear();
        document.querySelectorAll('.copyright-year').forEach(element => {
            element.textContent = currentYear;
        });
    }

    /**
     * 練習スケジュール（.days）の今日の曜日に印をつける（ホーム・クラブ紹介・入団案内）
     * 練習は日本時間なので、見ている端末の時間帯に関係なく日本時間の曜日を使う
     */
    markToday() {
        const jstDay = new Date(Date.now() + 9 * 3600 * 1000).getUTCDay();
        document.querySelectorAll('.days [data-day="' + jstDay + '"]').forEach(day => {
            day.classList.add('today');
        });
    }
}

// 要素の中に、キーボード（Tab）で選ばれているものがあるか。
// メニューボタンをタップしただけでも選択状態は残るので、:focus-visible で見分ける
function hasKeyboardFocus(element) {
    try {
        return element.querySelector(':focus-visible') !== null;
    } catch (e) {
        return false; // :focus-visible を知らない古いブラウザ
    }
}

// グローバルインスタンスを作成
const commonLoader = new CommonLoader();

// DOMContentLoaded時に自動実行
document.addEventListener('DOMContentLoaded', function() {
    // ページ名を取得（/ → index、/team や /team.html → team）
    const currentPage = (window.location.pathname.split('/').pop() || 'index').replace(/\.html$/, '');

    commonLoader.markToday();
    commonLoader.autoHideHeader();
    commonLoader.loadHeaderAndFooter(currentPage);
});
