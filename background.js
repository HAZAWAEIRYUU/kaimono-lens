// background.js — Service Worker（MV3, ES module）
// 役割: メッセージ集約 / 価格履歴の記録 / Claude API 呼び出し。
import { MSG, STORE, ok, fail } from "./lib/shared.js";
import { isPro, startBackgroundBilling } from "./lib/pro.js";

const HISTORY_MAX = 180;     // 商品ごとに保持する履歴点数の上限
const FREE_HISTORY_POINTS = 7; // 無料版で表示する直近の価格履歴点数

// ExtensionPay の決済受信を有効化（未接続なら何もしない）
startBackgroundBilling();

// ---- storage ヘルパ（全て async/await） ---------------------------------

async function getHistory(productKey) {
  const key = STORE.HISTORY_PREFIX + productKey;
  const obj = await chrome.storage.local.get(key);
  return obj[key] || [];
}

async function pushHistory(productKey, price) {
  const key = STORE.HISTORY_PREFIX + productKey;
  const hist = await getHistory(productKey);
  const last = hist[hist.length - 1];
  const today = new Date().toISOString().slice(0, 10);
  const lastDay = last ? new Date(last.t).toISOString().slice(0, 10) : null;
  // 同じ日に同じ価格なら記録しない（ノイズ抑制）
  if (last && last.price === price && lastDay === today) return hist;
  hist.push({ t: Date.now(), price });
  while (hist.length > HISTORY_MAX) hist.shift();
  await chrome.storage.local.set({ [key]: hist });
  return hist;
}

async function getAlert(productKey) {
  const key = STORE.ALERT_PREFIX + productKey;
  const obj = await chrome.storage.local.get(key);
  return obj[key] || null;
}

async function setAlert(productKey, target) {
  const key = STORE.ALERT_PREFIX + productKey;
  // notifiedAt をリセットし、新しい目標で改めて通知できるようにする
  await chrome.storage.local.set({ [key]: { target, notifiedAt: null } });
}

async function clearAlert(productKey) {
  await chrome.storage.local.remove(STORE.ALERT_PREFIX + productKey);
}

// タブごとの検出済み商品は session ストレージに保持（SW 再起動に耐える）
async function saveTabProduct(tabId, product) {
  await chrome.storage.session.set({ ["tab:" + tabId]: product });
}
async function getTabProduct(tabId) {
  const obj = await chrome.storage.session.get("tab:" + tabId);
  return obj["tab:" + tabId] || null;
}

// ---- 価格アラート通知 ----------------------------------------------------

async function maybeNotify(product, price) {
  if (!(await isPro())) return; // 価格アラートはPro機能
  const key = STORE.ALERT_PREFIX + product.productKey;
  const alert = await getAlert(product.productKey);
  if (!alert || price == null) return;
  if (price > alert.target) return;
  // 同じ価格では二重通知しない（ページを開くたびの通知連発を防ぐ）
  if (alert.notifiedAt === price) return;

  if (chrome.notifications?.create) {
    chrome.notifications.create("alert:" + product.productKey, {
      type: "basic",
      iconUrl: "icons/icon128.png",
      title: "希望価格になりました",
      message: `${product.title?.slice(0, 60) || "商品"}\n現在 ¥${price.toLocaleString("ja-JP")}（目標 ¥${alert.target.toLocaleString("ja-JP")}）`
    });
  }
  // 通知済み価格を記録
  await chrome.storage.local.set({ [key]: { ...alert, notifiedAt: price } });
}

// ---- メッセージルーター ---------------------------------------------------

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // 非同期応答のため true を返して sendResponse を保持する
  handleMessage(message, sender).then(sendResponse).catch((e) => {
    sendResponse(fail("UNEXPECTED", String(e?.message || e)));
  });
  return true;
});

async function handleMessage(message, sender) {
  const { type, payload } = message || {};
  switch (type) {
    case MSG.PRODUCT_DETECTED: {
      const product = payload;
      console.log("[KaimonoLens] PRODUCT_DETECTED 受信:", product?.title, product?.price);
      const tabId = sender?.tab?.id;
      if (tabId != null) await saveTabProduct(tabId, product);
      let history = [];
      if (product?.price != null && product?.productKey) {
        history = await pushHistory(product.productKey, product.price);
        await maybeNotify(product, product.price);
      }
      return ok({ history });
    }

    case MSG.GET_STATE: {
      const tabId = payload?.tabId;
      const product = tabId != null ? await getTabProduct(tabId) : null;
      if (!product) return ok({ product: null, pro: await isPro() });
      const pro = await isPro();
      const fullHistory = await getHistory(product.productKey);
      // 無料版は直近のみ、Proは全期間
      const history = pro ? fullHistory : fullHistory.slice(-FREE_HISTORY_POINTS);
      const alert = await getAlert(product.productKey);
      return ok({ product, history, historyTotal: fullHistory.length, alert, pro });
    }

    case MSG.SET_ALERT: {
      if (!(await isPro())) {
        return fail("PRO_REQUIRED", "価格アラートはPro機能です。");
      }
      if (!payload?.productKey || payload?.target == null) {
        return fail("BAD_INPUT", "目標価格が不正です。");
      }
      await setAlert(payload.productKey, payload.target);
      return ok({ target: payload.target });
    }

    case MSG.CLEAR_ALERT: {
      if (payload?.productKey) await clearAlert(payload.productKey);
      return ok({});
    }

    default:
      return fail("UNKNOWN_TYPE", `未知のメッセージ種別: ${type}`);
  }
}
