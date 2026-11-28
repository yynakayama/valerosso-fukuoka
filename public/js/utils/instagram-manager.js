/**
 * Instagram埋め込み管理クラス
 * 複数ページで使用されるInstagram埋め込み機能を統合管理
 */
class InstagramManager {
    constructor() {
        this.isScriptLoaded = false;
        this.isProcessing = false;
    }

    /**
     * Instagram埋め込みを初期化
     * @param {number} delay - 初期化までの遅延時間（ミリ秒）
     */
    async initializeEmbeds(delay = 0) {
        if (delay > 0) {
            await new Promise(resolve => setTimeout(resolve, delay));
        }

        console.log('Instagram埋め込み初期化開始');
        
        // 既存のスクリプトをクリーンアップ
        this.cleanupExistingScripts();
        
        // 新しいスクリプトを読み込み
        await this.loadScript();
    }

    /**
     * 既存のInstagramスクリプトをクリーンアップ
     */
    cleanupExistingScripts() {
        const existingScripts = document.querySelectorAll('script[src*="instagram.com/embed.js"]');
        existingScripts.forEach(script => {
            script.remove();
            console.log('既存のInstagramスクリプトを除去しました');
        });

        // window.instgrmをリセット
        if (window.instgrm) {
            delete window.instgrm;
            console.log('Instagram埋め込みオブジェクトをリセットしました');
        }
    }

    /**
     * Instagramスクリプトを読み込み
     */
    async loadScript() {
        // 既に読み込み済みかチェック
        if (document.querySelector('script[src*="instagram.com/embed.js"]')) {
            console.log('Instagramスクリプトは既に読み込まれています');
            this.processEmbeds();
            return;
        }

        return new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = 'https://www.instagram.com/embed.js';
            script.async = true;
            script.defer = true;

            script.onload = () => {
                console.log('Instagramスクリプトが読み込まれました');
                this.isScriptLoaded = true;
                this.processEmbeds();
                resolve();
            };

            script.onerror = () => {
                console.error('Instagramスクリプトの読み込みに失敗しました');
                this.showErrorMessages();
                reject(new Error('Instagram script load failed'));
            };

            document.head.appendChild(script);
        });
    }

    /**
     * 埋め込み処理を実行
     */
    processEmbeds() {
        if (window.instgrm && !this.isProcessing) {
            try {
                this.isProcessing = true;
                window.instgrm.Embeds.process();
                console.log('Instagram埋め込みの処理が完了しました');
            } catch (error) {
                console.error('Instagram埋め込み処理でエラー:', error);
                this.showErrorMessages();
            } finally {
                this.isProcessing = false;
            }
        }
    }

    /**
     * エラーメッセージを表示
     */
    showErrorMessages() {
        const errorElements = document.querySelectorAll('[data-instagram-post="true"]');
        errorElements.forEach(element => {
            element.innerHTML = `
                <div class="instagram-embed-error">
                    <p>⚠️ Instagram投稿の読み込みに失敗しました</p>
                    <p class="error-detail">ネットワーク接続を確認してページを再読み込みしてください</p>
                </div>
            `;
        });
    }

    /**
     * 埋め込みコード（またはURLだけ）から、Instagram公式の埋め込みと同じ形のHTMLを組み立てる。
     * 管理画面で貼られたHTMLをそのまま innerHTML に入れると、紛れ込んだスクリプトが
     * サイトを見た人（ログイン中の管理者を含む）のブラウザで動いてしまう。
     * そこで投稿URL・版数・キャプション有無だけを取り出し、HTMLはこちらで決めた形で作り直す。
     * @param {string} embedCode - 埋め込みコード
     * @returns {string|null} 投稿URLが見つからなければ null
     */
    static buildEmbedHtml(embedCode) {
        // getPermalink は英数字・._- だけからなるURLを返すので、属性にそのまま入れて安全
        const permalink = InstagramManager.getPermalink(embedCode);
        if (!permalink) return null;

        const versionMatch = embedCode.match(/data-instgrm-version="(\d+)"/);
        const version = versionMatch ? versionMatch[1] : '14';
        // URLだけ貼られた場合も、公式コードと同じくキャプション付きで表示する
        const captioned = embedCode.includes('data-instgrm-captioned') || !embedCode.includes('<');

        return `<blockquote class="instagram-media"${captioned ? ' data-instgrm-captioned' : ''}`
            + ` data-instgrm-permalink="${permalink}" data-instgrm-version="${version}"`
            + ' style="background:#FFF; border:0; border-radius:3px; box-shadow:0 0 1px 0 rgba(0,0,0,0.5),0 1px 10px 0 rgba(0,0,0,0.15);'
            + ' margin: 1px; max-width:540px; min-width:326px; padding:0; width:99.375%; width:-webkit-calc(100% - 2px); width:calc(100% - 2px);">'
            + `<a href="${permalink}" target="_blank" rel="noopener">Instagramでこの投稿を見る</a>`
            + '</blockquote>';
    }

    /**
     * 埋め込みコードが有効か（投稿URLを取り出せるか）チェック
     * 下の cleanEmbedCode と同じく、キャッシュに残った古い news.js / home.js 用に残している
     * @param {string} embedCode - 埋め込みコード
     * @returns {boolean} 有効かどうか
     */
    static isValidEmbed(embedCode) {
        return InstagramManager.getPermalink(embedCode) !== null;
    }

    /**
     * 表示用の埋め込みHTMLを返す（中身は buildEmbedHtml と同じ）
     * 新しいページのJSは buildEmbedHtml を使う。これは、ブラウザのキャッシュに残った古い
     * news.js / home.js がこの関数を呼んで貼られたHTMLをそのまま表示しないように残している
     * @param {string} embedCode - 埋め込みコード
     * @returns {string} 安全な埋め込みHTML（投稿URLが無ければ空文字）
     */
    static cleanEmbedCode(embedCode) {
        return InstagramManager.buildEmbedHtml(embedCode) || '';
    }

    /**
     * 埋め込みコード（またはURLだけ貼られた場合はそのURL）から投稿のURLを取り出す
     * 「Instagramで続きを見る」リンク用。埋め込みコードでは最初に出てくるURLが投稿のURL
     * @param {string} embedCode - 埋め込みコード
     * @returns {string|null} 例: https://www.instagram.com/p/XXXX/ 。見つからなければ null
     */
    static getPermalink(embedCode) {
        // http:// やスキーム無し、m.instagram.com で貼られても https://www.instagram.com/… にそろえる
        const match = embedCode.match(/(?:https?:\/\/)?(?:www\.|m\.)?instagram\.com\/(?:[\w.]+\/)?((?:p|reel|tv)\/[\w-]+)/);
        return match ? `https://www.instagram.com/${match[1]}/` : null;
    }
}

// グローバルインスタンスを作成
window.instagramManager = new InstagramManager(); 