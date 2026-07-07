// lib/shared.js
// content / background / popup 間で共有する定数とユーティリティ。
// メッセージは { type, payload, requestId } 形式、
// 応答は { ok, data?, error?: { code, message } } 形式に統一する。

// メッセージ種別
export const MSG = {
  PRODUCT_DETECTED: "PRODUCT_DETECTED", // content → background: 商品を検出
  GET_STATE: "GET_STATE",               // popup → background: 現在タブの状態を要求
  SET_ALERT: "SET_ALERT",               // popup → background: 価格アラート設定
  CLEAR_ALERT: "CLEAR_ALERT"            // popup → background: アラート解除
};

// chrome.storage.local のキー
export const STORE = {
  HISTORY_PREFIX: "hist:",  // hist:<productKey> → [{ t, price }]
  ALERT_PREFIX: "alert:"    // alert:<productKey> → { target, notifiedAt }
};

// 応答オブジェクトの生成ヘルパ
export function ok(data) {
  return { ok: true, data };
}
export function fail(code, message) {
  return { ok: false, error: { code, message } };
}

// 数値を日本円表記に整形
export function yen(n) {
  if (n == null) return "—";
  return "¥" + Number(n).toLocaleString("ja-JP");
}
