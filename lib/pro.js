// lib/pro.js — Pro（有料）判定とアップグレード導線。
// 決済は ExtensionPay（https://extensionpay.com）を使用。
//
// ExtPay は静的 import で読み込む。MV3 のサービスワーカーは動的 import() を
// サポートしないため、動的 import にすると background 側の Pro 判定が
// 常に失敗する（popup では動くので気づきにくい）。
//
// 開発/テスト時は  chrome.storage.local.set({devPro:true})  で一時的にPro扱いにできる。
import ExtPay from "./ExtPay.esm.js";

const EXT_ID = "kaimono-lens";

let _extpay = null;

function getExtPay() {
  if (_extpay) return _extpay;
  if (EXT_ID === "REPLACE_WITH_EXTENSIONPAY_ID") return null;
  try { _extpay = ExtPay(EXT_ID); } catch (e) { _extpay = null; }
  return _extpay;
}

// 決済が接続済みか（EXT_ID が設定されているか）
export function isBillingConfigured() {
  return EXT_ID !== "REPLACE_WITH_EXTENSIONPAY_ID";
}

// background 起動時に呼ぶ（ExtPay の決済受信を有効化）
export function startBackgroundBilling() {
  const ep = getExtPay();
  try {
    if (ep && ep.startBackground) ep.startBackground();
  } catch (e) { /* noop */ }
}

// 有料ユーザーか判定。テスト用に storage.local.devPro=true で強制Pro。
export async function isPro() {
  try {
    const ov = await chrome.storage.local.get("devPro");
    if (ov.devPro === true) return true;
  } catch (e) { /* noop */ }

  const ep = getExtPay();
  if (!ep) return false;
  try {
    const user = await ep.getUser();
    return !!user.paid;
  } catch (e) {
    return false;
  }
}

// 支払いページを開く。未接続なら理由を返す。
export async function openUpgrade() {
  const ep = getExtPay();
  if (ep && ep.openPaymentPage) {
    try {
      ep.openPaymentPage();
      return { ok: true };
    } catch (e) {
      return { ok: false, reason: "ERROR" };
    }
  }
  return { ok: false, reason: "NOT_CONFIGURED" };
}
