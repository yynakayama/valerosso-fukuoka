const express = require('express');
const csrf = require('csurf');
const router = express.Router();
const { Inquiry } = require('../../models');
const { requireAdminAPI } = require('../../middleware/auth');
const { getClientIp } = require('../../config/security');

// CSRF保護ミドルウェアの設定
const csrfProtection = csrf({ cookie: true });

// お問い合わせの状態として受け付ける値（モデルの ENUM と同じ）
const INQUIRY_STATUSES = Inquiry.getAttributes().status.values;

// レート制限の設定
const rateLimit = (() => {
  const requests = new Map();
  const limit = 2; // 15分あたりのリクエスト数
  const windowMs = 15 * 60 * 1000;  // 15分
  
  return (req, res, next) => {
    const key = getClientIp(req);
    const currentTime = Date.now();

    // 期限切れのリクエストを削除
    for (const [ip, data] of requests.entries()) {
      if (currentTime - data.timestamp > windowMs) {
        requests.delete(ip);
      }
    }

    // 現在のリクエストを記録
    if (!requests.has(key)) {
      requests.set(key, { count: 1, timestamp: currentTime });
    } else {
      const data = requests.get(key);
      if (data.count < limit) {
        data.count += 1;
      } else {
        return res.status(429).json({ message: 'リクエストが多すぎます。しばらく待ってから再試行してください。' });
      }
    }
    next();
  };
})();

// お問い合わせの新規作成
router.post('/', rateLimit, async (req, res) => {
  try {
    const now = new Date();
    const inquiryData = {
      name: req.body.name,
      email: req.body.email,
      phone: req.body.phone,
      inquiry_type: req.body.inquiryType,
      message: req.body.message,
      created_at: now,
      updated_at: now
    };

    // お問い合わせ種類に応じて追加情報を設定
    if (req.body.inquiryType === 'one-day-trial' || req.body.inquiryType === 'join') {
      inquiryData.player_info = {
        grade: req.body.grade,
        experience: req.body.experience,
        position: req.body.position,
        currentTeam: req.body.currentTeam,
        preferredDate: req.body.preferredPlayerDate
      };
    } else if (req.body.inquiryType === 'media') {
      inquiryData.media_info = {
        mediaName: req.body.mediaName,
        mediaType: req.body.mediaType,
        preferredDate: req.body.preferredDate
      };
    }

    const inquiry = await Inquiry.create(inquiryData);
    // 氏名・連絡先・本文などの個人情報はログに出さない（ログは Railway に保存され、閲覧できる人も多いため）
    // type は利用者の入力なので、改行で偽のログ行を作られないよう JSON 文字列にして出す
    console.log(`Inquiry created: id=${inquiry.id}, type=${JSON.stringify(inquiry.inquiry_type)}`);

    res.status(201).json({
      success: true,
      message: 'お問い合わせを受け付けました。'
    });
  } catch (error) {
    // エラーオブジェクト丸ごとだと、実行した SQL と入力値（個人情報）まで出るので名前とメッセージだけ
    console.error('Error creating inquiry:', error.name, error.message);
    res.status(500).json({
      success: false,
      message: 'お問い合わせの送信に失敗しました。'
    });
  }
});

// 管理者用：お問い合わせ一覧の取得
router.get('/', requireAdminAPI, csrfProtection, async (req, res) => {
  try {
    const inquiries = await Inquiry.findAll({
      order: [['created_at', 'DESC']],
      limit: 100
    });
    res.json(inquiries);
  } catch (error) {
    console.error('Error fetching inquiries:', error);
    res.status(500).json({
      success: false,
      message: 'お問い合わせ一覧の取得に失敗しました。'
    });
  }
});

// 管理者用：お問い合わせの詳細取得
router.get('/:id', requireAdminAPI, csrfProtection, async (req, res) => {
  try {
    const inquiry = await Inquiry.findByPk(req.params.id);
    if (!inquiry) {
      return res.status(404).json({
        success: false,
        message: 'お問い合わせが見つかりません。'
      });
    }
    res.json(inquiry);
  } catch (error) {
    console.error('Error fetching inquiry:', error);
    res.status(500).json({
      success: false,
      message: 'お問い合わせの取得に失敗しました。'
    });
  }
});

// 管理者用：お問い合わせのステータス更新
router.patch('/:id/status', requireAdminAPI, csrfProtection, async (req, res) => {
  try {
    const { status } = req.body;
    if (!INQUIRY_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'ステータスの値が正しくありません。'
      });
    }

    const [updatedCount] = await Inquiry.update(
      { status },
      { where: { id: req.params.id } }
    );

    if (updatedCount === 0) {
      return res.status(404).json({
        success: false,
        message: 'お問い合わせが見つかりません。'
      });
    }

    const inquiry = await Inquiry.findByPk(req.params.id);
    res.json(inquiry);
  } catch (error) {
    console.error('Error updating inquiry status:', error);
    res.status(500).json({
      success: false,
      message: 'ステータスの更新に失敗しました。'
    });
  }
});

module.exports = router; 