// lib/pro.js — Pro（有料）判定とアップグレード導線。
// 決済は ExtensionPay（https://extensionpay.com）を使用。
//
// ExtPay ライブラリ（lib/ExtPay.js / lib/ExtPay.esm.js）と manifest 設定は配置済み。
// 【残りの作業（あなた）】
//   extensionpay.com で拡張を登録（商品名・月額を設定）→ 発行された「拡張ID(スラッグ)」を
//   下の EXT_ID に設定するだけ。これで「Proにアップグレード」から決済ページが開くようになる。
//
// EXT_ID 未設定のあいだは拡張は無料機能で動作し、Pro機能はロック表示になる。
// 開発/テスト時は  chrome.storage.local.set({devPro:true})  で一時的にPro扱いにできる。

const EXT_ID = "kaimono-lens";

let _extpay = null;
let _tried = false;

async function getExtPay() {
  if (_tried) return _extpay;
  _tried = true;
  if (EXT_ID === "REPLACE_WITH_EXTENSIONPAY_ID") return null;
  try {
    const mod = await import(chrome.runtime.getURL("lib/ExtPay.esm.js"));
    const ExtPay = mod.default || mod.ExtPay || (typeof self !== "undefined" && self.ExtPay);
    _extpay = ExtPay ? ExtPay(EXT_ID) : null;
  } catch (e) {
    _extpay = null; // ExtPay.js 未配置など
  }
  return _extpay;
}

// 決済が接続済みか（EXT_ID が設定されているか）
export function isBillingConfigured() {
  return EXT_ID !== "REPLACE_WITH_EXTENSIONPAY_ID";
}

// background 起動時に呼ぶ（ExtPay の決済受信を有効化）
export async function startBackgroundBilling() {
  const ep = await getExtPay();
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

  const ep = await getExtPay();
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
  const ep = await getExtPay();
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
