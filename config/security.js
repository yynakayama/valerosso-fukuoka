// config/security.js - セキュリティ関連の設定とミドルウェア
const { setUserInfo } = require('../middleware/auth');

/**
 * 基本的なセキュリティヘッダーの設定
 * 現時点では手動でヘッダーを設定（helmetは後で追加可能）
 */
const securityHeaders = (req, res, next) => {
  // XSS保護
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  
  // HTTPS強制（本番環境のみ）
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  
  // Content Security Policy（修正版）
  const csp = [
    "default-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "script-src 'self' 'unsafe-inline' https://www.instagram.com https://platform.instagram.com",
    "frame-src 'self' https://www.instagram.com",
    // 修正：ワイルドカードの位置を正しく設定
    "img-src 'self' data: https: https://scontent.cdninstagram.com https://*.cdninstagram.com",
    "connect-src 'self' https://www.instagram.com https://graph.instagram.com"
  ].join('; ');
  
  res.setHeader('Content-Security-Policy', csp);
  
  next();
};

/**
 * 利用者のIPアドレスを返す（レート制限・アクセスログ用）
 * Railway のエッジプロキシは接続元のIPを X-Real-IP ヘッダーで渡す（X-Forwarded-For は仕様に無い）。
 * プロキシ越しでは req.ip がプロキシ自身のIPになり、全員が同じ人として数えられてしまうため、
 * 本番では X-Real-IP を使う。（Railway docs: Public Networking > Specs & Limits）
 */
const getClientIp = (req) => {
  if (process.env.NODE_ENV === 'production') {
    const realIp = req.get('X-Real-IP');
    if (realIp) return realIp;
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
};

/**
 * 基本的なレート制限の設定
 * 現時点では簡単な実装（express-rate-limitは後で追加可能）
 * onLimit を渡すと、上限超過時に JSON の代わりにその関数で応答する（画面を返したいとき用）
 */
const createLimiter = (windowMs, max, message, onLimit) => {
  // 簡易版のレート制限（メモリベース）
  const requests = new Map();

  return (req, res, next) => {
    const key = getClientIp(req);
    const now = Date.now();
    
    // 期限切れのエントリを削除
    for (const [ip, data] of requests.entries()) {
      if (now - data.firstRequest > windowMs) {
        requests.delete(ip);
      }
    }
    
    // 現在のリクエストを記録
    if (!requests.has(key)) {
      requests.set(key, { count: 1, firstRequest: now });
    } else {
      const data = requests.get(key);
      data.count++;
      
      if (data.count > max) {
        console.warn(`Rate limit exceeded for IP: ${key}`);
        if (onLimit) {
          return onLimit(req, res, message);
        }
        return res.status(429).json({
          error: message,
          retryAfter: Math.ceil((windowMs - (now - data.firstRequest)) / 1000)
        });
      }
    }
    
    next();
  };
};

// 各種リミッターの作成
const generalLimiter = createLimiter(
  15 * 60 * 1000, // 15分
  100, // 最大100リクエスト
  'リクエストが多すぎます。しばらく時間をおいてから再試行してください。'
);

// TODO(簡略化): 成功したログインも回数に数える。回数はメモリ上で数えるので再起動で0に戻る
// （管理者が数人・サーバー1台の現状はこれで足りる。人数や台数が増えたら失敗だけ数える方式やDB保存を検討）
const loginLimiter = createLimiter(
  15 * 60 * 1000, // 15分
  5, // 最大5回
  'ログイン試行回数が上限に達しました。15分後に再試行してください。',
  // ログインはフォーム送信なので、JSON ではなくログイン画面にエラーを出す
  // （req.csrfToken を使うため、ルートでは csrfProtection より後ろに置くこと）
  (req, res, message) => res.status(429).render('admin/login', {
    error: message,
    csrfToken: req.csrfToken()
  })
);

const apiLimiter = createLimiter(
  15 * 60 * 1000, // 15分
  200, // 最大200リクエスト
  'API リクエストが多すぎます。しばらく時間をおいてから再試行してください。'
);

const adminLimiter = createLimiter(
  15 * 60 * 1000, // 15分
  50, // 最大50リクエスト
  '管理画面へのアクセスが多すぎます。しばらく時間をおいてから再試行してください。'
);

/**
 * リクエストログのミドルウェア
 * アクセスログとセキュリティ監視
 */
const requestLogger = (req, res, next) => {
  const start = Date.now();
  
  // レスポンス終了時の処理
  res.on('finish', () => {
    const duration = Date.now() - start;
    const logData = {
      timestamp: new Date().toISOString(),
      method: req.method,
      url: req.originalUrl,
      ip: getClientIp(req),
      userAgent: req.get('User-Agent'),
      status: res.statusCode,
      duration: `${duration}ms`,
      userId: req.session?.userId || 'anonymous'
    };
    
    // 重要なアクセスはログに記録
    if (req.originalUrl.startsWith('/admin') || req.originalUrl.startsWith('/api')) {
      console.log('Request:', JSON.stringify(logData));
    }
    
    // エラーレスポンスは警告として記録
    if (res.statusCode >= 400) {
      console.warn('Error Response:', JSON.stringify(logData));
    }
  });
  
  next();
};

module.exports = {
  securityHeaders,    // セキュリティヘッダー設定
  generalLimiter,     // 一般的なレート制限
  loginLimiter,       // ログイン用レート制限
  apiLimiter,         // API用レート制限
  adminLimiter,       // 管理画面用レート制限
  requestLogger,      // リクエストログ
  getClientIp,        // 利用者のIPアドレス（Railway の X-Real-IP 対応）
  userInfo: setUserInfo // ユーザー情報設定（auth.jsから再エクスポート）
};