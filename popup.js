// popup.js（ES module）
import { MSG, fail, yen } from "./lib/shared.js";
import { buildSparkline } from "./lib/sparkline.js";
import { openUpgrade } from "./lib/pro.js";

function send(type, payload) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type, payload, requestId: String(Date.now()) }, (res) => {
      if (chrome.runtime.lastError) resolve(fail("NO_RESPONSE", chrome.runtime.lastError.message));
      else resolve(res || fail("EMPTY", "応答がありません。"));
    });
  });
}

const $ = (id) => document.getElementById(id);
const statusEl = $("status");
const productEl = $("product");

let current = null;
let proState = false;

function el(tag, opts = {}) {
  const n = document.createElement(tag);
  if (opts.className) n.className = opts.className;
  if (opts.text != null) n.textContent = opts.text;
  return n;
}

// 他店検索の比較先（新品/中古の2カテゴリ）
function compareGroups(title) {
  const q = encodeURIComponent(title || "");
  return [
    {
      group: "新品・価格比較",
      items: [
        { name: "価格.com", url: `https://kakaku.com/search_results/${q}/` },
        { name: "Amazon", url: `https://www.amazon.co.jp/s?k=${q}` },
        { name: "楽天市場", url: `https://search.rakuten.co.jp/search/mall/${q}/` },
        { name: "Yahoo!ショッピング", url: `https://shopping.yahoo.co.jp/search?p=${q}` },
        { name: "ヨドバシ.com", url: `https://www.yodobashi.com/?word=${q}` },
        { name: "ビックカメラ", url: `https://www.biccamera.com/bc/category/?q=${q}` },
        { name: "au PAY マーケット", url: `https://wowma.jp/itemlist?at=DGROP1&t=&q=${q}` },
        { name: "Google ショッピング", url: `https://www.google.com/search?tbm=shop&q=${q}` }
      ]
    },
    {
      group: "中古・フリマ",
      items: [
        { name: "メルカリ", url: `https://jp.mercari.com/search?keyword=${q}` },
        { name: "ラクマ", url: `https://fril.jp/s?query=${q}` },
        { name: "ヤフオク!", url: `https://auctions.yahoo.co.jp/search/search?p=${q}` },
        { name: "Yahoo!フリマ", url: `https://paypayfleamarket.yahoo.co.jp/search/${q}` }
      ]
    }
  ];
}

function showStatus(text, isError = false) {
  productEl.hidden = true;
  statusEl.hidden = false;
  statusEl.textContent = text;
  statusEl.classList.toggle("error", isError);
}

// アップグレード導線を実行。未接続なら案内を出す。
async function doUpgrade() {
  const res = await openUpgrade();
  if (!res.ok) {
    const bar = $("pro-bar");
    // 既存の注記を消してから追加
    const old = bar.querySelector(".upg-note");
    if (old) old.remove();
    const note = el("p", {
      className: "muted upg-note",
      text: "決済は準備中です。（開発者向け: extensionpay.com で登録 → lib/ExtPay.js 配置 → EXT_ID と manifest を設定）"
    });
    bar.appendChild(note);
  }
}

function renderProBar(pro) {
  const bar = $("pro-bar");
  bar.textContent = "";
  bar.hidden = false;
  if (pro) {
    bar.classList.add("ok");
    bar.appendChild(el("span", { text: "✓ Pro 有効" }));
  } else {
    bar.classList.remove("ok");
    bar.appendChild(el("span", { text: "無料版" }));
    const btn = el("button", { className: "btn primary small", text: "⭐ Proにアップグレード" });
    btn.addEventListener("click", doUpgrade);
    bar.appendChild(btn);
  }
}

function renderProduct(product, history, alert, pro, historyTotal) {
  current = product;
  proState = pro;
  statusEl.hidden = true;
  productEl.hidden = false;

  renderProBar(pro);

  $("product-image").src = product.image || "";
  $("product-title").textContent = product.title || "(商品名を取得できませんでした)";
  $("product-price").textContent = product.price != null ? yen(product.price) : "価格不明";

  // 価格推移
  const spark = $("sparkline");
  spark.textContent = "";
  const built = buildSparkline(history);
  if (built) {
    spark.appendChild(built.svg);
    let note = `最安 ${yen(built.min)} / 最高 ${yen(built.max)}（${history.length}回分）`;
    if (!pro && historyTotal > history.length) {
      note += ` — 全${historyTotal}回の推移はProで`;
    }
    $("price-range").textContent = note;
  } else {
    $("price-range").textContent = "記録が2回以上たまると推移を表示します。";
  }

  // 他店リンク
  const linkWrap = $("compare-links");
  linkWrap.textContent = "";
  for (const g of compareGroups(product.title)) {
    linkWrap.appendChild(el("p", { className: "link-group", text: g.group }));
    const grid = el("div", { className: "links-grid" });
    for (const l of g.items) {
      const a = document.createElement("a");
      a.textContent = l.name;
      a.href = l.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      grid.appendChild(a);
    }
    linkWrap.appendChild(grid);
  }

  // 価格アラート（Proゲート）
  if (pro) {
    $("alert-controls").hidden = false;
    $("alert-lock").hidden = true;
    renderAlert(alert);
  } else {
    $("alert-controls").hidden = true;
    $("alert-lock").hidden = false;
  }

  renderAnalysis(product);
}

function renderAnalysis(product) {
  const box = $("analysis");
  box.textContent = "";
  if (product.ratingAvg == null) {
    box.appendChild(el("p", { className: "muted", text: "このページから評価情報を取得できませんでした。" }));
    return;
  }
  const round = Math.round(product.ratingAvg);
  const stars = "★★★★★☆☆☆☆☆".slice(5 - round, 10 - round);
  const line = el("p", { className: "rating-line" });
  line.appendChild(el("span", { className: "stars", text: stars }));
  const suffix = ` ${product.ratingAvg.toFixed(1)}` +
    (product.ratingCount ? ` / ${product.ratingCount.toLocaleString("ja-JP")}件` : "");
  line.appendChild(el("span", { text: suffix }));
  box.appendChild(line);
}

function renderAlert(alert) {
  const state = $("alert-state");
  const clearBtn = $("alert-clear");
  if (alert && alert.target != null) {
    state.textContent = `目標 ${yen(alert.target)} 以下で通知します。`;
    $("alert-input").value = alert.target;
    clearBtn.hidden = false;
  } else {
    state.textContent = "";
    clearBtn.hidden = true;
  }
}

// ---- イベント ----
$("alert-set").addEventListener("click", async () => {
  if (!current) return;
  const target = Number($("alert-input").value);
  if (!Number.isFinite(target) || target <= 0) {
    $("alert-state").textContent = "正しい金額を入力してください。";
    return;
  }
  const res = await send(MSG.SET_ALERT, { productKey: current.productKey, target });
  if (res.ok) {
    renderAlert({ target });
  } else if (res.error?.code === "PRO_REQUIRED") {
    // 念のため（UI上は既にロックされている想定）
    $("alert-controls").hidden = true;
    $("alert-lock").hidden = false;
  } else {
    $("alert-state").textContent = res.error?.message || "設定に失敗しました。";
  }
});

$("alert-clear").addEventListener("click", async () => {
  if (!current) return;
  await send(MSG.CLEAR_ALERT, { productKey: current.productKey });
  $("alert-input").value = "";
  renderAlert(null);
});

$("alert-upgrade").addEventListener("click", doUpgrade);

// ---- 初期化 ----
async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) {
    showStatus("アクティブなタブが見つかりません。");
    return;
  }
  const res = await send(MSG.GET_STATE, { tabId: tab.id });
  if (!res.ok) {
    showStatus(res.error?.message || "状態の取得に失敗しました。", true);
    return;
  }
  if (!res.data.product) {
    renderProBar(!!res.data.pro);
    showStatus("対応ストア（Amazon.co.jp / 楽天 / Yahoo!ショッピング）の商品ページで開いてください。開いた直後は数秒後に再度お試しください。");
    return;
  }
  renderProduct(
    res.data.product,
    res.data.history || [],
    res.data.alert,
    !!res.data.pro,
    res.data.historyTotal || (res.data.history ? res.data.history.length : 0)
  );
}

init();
