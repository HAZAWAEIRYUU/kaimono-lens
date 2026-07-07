// content.js — 商品ページで動作する抽出スクリプト（standalone / 非module）
// Amazon.co.jp / 楽天(item) / Yahoo!ショッピング(store) から
// 商品名・価格・総合評価(★)・評価件数 を抽出し、background に送る。
// 取得できない項目は null のまま返す。

(function () {
  "use strict";

  const MSG_PRODUCT_DETECTED = "PRODUCT_DETECTED";

  // 価格文字列 → 数値
  function parsePrice(text) {
    if (!text) return null;
    const digits = String(text).replace(/[^\d]/g, "");
    if (!digits) return null;
    const n = Number(digits);
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  // "5つ星のうち4.3" などから評価値を取り出す。
  // 「5つ星」の先頭の5を誤って拾わないよう、「うち」の後→小数→最後の順で判定。
  function parseStar(text) {
    if (!text) return null;
    const s = String(text);
    let m = s.match(/うち\s*([0-5](?:\.\d+)?)/); // "5つ星のうち4.3"
    if (!m) m = s.match(/([0-5]\.\d+)/);          // 小数を優先（"4.3"）
    if (!m) m = s.match(/\b([0-5])\b/);           // 最後の手段
    return m ? parseFloat(m[1]) : null;
  }

  // "1,234個の評価" などから件数（整数）を取り出す
  function parseCount(text) {
    if (!text) return null;
    const digits = String(text).replace(/[^\d]/g, "");
    return digits ? Number(digits) : null;
  }

  function firstText(selectors) {
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      const t = el && (el.textContent || "").trim();
      if (t) return t;
    }
    return null;
  }

  function firstAttr(selectors, attr) {
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      const v = el && el.getAttribute(attr);
      if (v) return v;
    }
    return null;
  }

  // ---- サイト別抽出 -------------------------------------------------------

  function extractAmazon() {
    const asin =
      firstAttr(["#ASIN", "input#ASIN", "[name='ASIN']"], "value") ||
      firstAttr(["[data-asin]"], "data-asin");
    return {
      site: "amazon",
      title: firstText(["#productTitle", "#title"]),
      price: parsePrice(
        firstText([
          "#corePrice_feature_div .a-offscreen",
          "#corePriceDisplay_desktop_feature_div .a-offscreen",
          ".a-price .a-offscreen",
          "#priceblock_ourprice",
          "#priceblock_dealprice"
        ])
      ),
      image: firstAttr(["#landingImage", "#imgBlkFront", "#main-image"], "src"),
      productKey: asin ? "amazon:" + asin : null,
      ratingAvg: parseStar(
        firstAttr(["#acrPopover"], "title") ||
        firstText(["[data-hook='rating-out-of-text']", "#acrPopover .a-icon-alt"])
      ),
      ratingCount: parseCount(firstText(["#acrCustomerReviewText", "[data-hook='total-review-count']"]))
    };
  }

  function extractRakuten() {
    const title = firstText([".normal_reserve_item_name", "#itemName", "h1", ".item_name"]);
    let price = parsePrice(
      firstText(["#priceCalculationConfig", ".price2", ".price", "[itemprop='price']", "span.important"])
    );
    if (price == null) {
      const cand = Array.from(document.querySelectorAll("span, div, b, strong"))
        .map((el) => (el.textContent || "").trim())
        .find((t) => /[\d,]+\s*円/.test(t) && parsePrice(t));
      price = parsePrice(cand);
    }
    return {
      site: "rakuten",
      title,
      price,
      image: firstAttr(["#imageMain img", ".image_main img", "img[itemprop='image']"], "src"),
      productKey: "rakuten:" + location.pathname.replace(/\/$/, ""),
      ratingAvg: parseStar(firstText([".revEvaluate", "[itemprop='ratingValue']", ".rating"])),
      ratingCount: parseCount(firstText([".revRating .value", "[itemprop='reviewCount']", ".revCount"]))
    };
  }

  function extractYahoo() {
    return {
      site: "yahoo",
      title: firstText(["h1", "[class*='ItemName']", ".elName"]),
      price: parsePrice(
        firstText(["[class*='Price__value']", ".elPriceNumber", "[itemprop='price']", ".elPrice"])
      ),
      image: firstAttr(["[class*='ItemImage'] img", "#itemImage img", "img[itemprop='image']"], "src"),
      productKey: "yahoo:" + location.pathname.replace(/\/$/, ""),
      ratingAvg: parseStar(firstText(["[class*='RatingValue']", "[itemprop='ratingValue']", ".elRatingValue"])),
      ratingCount: parseCount(firstText(["[class*='ReviewCount']", "[itemprop='reviewCount']"]))
    };
  }

  function detectSite() {
    const h = location.hostname;
    if (h.includes("amazon.co.jp")) return extractAmazon;
    if (h.includes("item.rakuten.co.jp")) return extractRakuten;
    if (h.includes("store.shopping.yahoo.co.jp")) return extractYahoo;
    return null;
  }

  // ---- 組み立て・送信 -----------------------------------------------------

  function build() {
    const extractor = detectSite();
    if (!extractor) return null;

    const data = extractor();
    if (!data.title && data.price == null) return null;

    if (!data.productKey) {
      data.productKey = data.site + ":" + location.pathname.replace(/\/$/, "");
    }
    return {
      site: data.site,
      title: data.title,
      price: data.price,
      currency: "JPY",
      image: data.image || null,
      productKey: data.productKey,
      url: location.href,
      ratingAvg: data.ratingAvg != null ? data.ratingAvg : null,
      ratingCount: data.ratingCount != null ? data.ratingCount : null
    };
  }

  function send(product) {
    console.log("[KaimonoLens] 商品検出:", {
      site: product.site,
      title: product.title,
      price: product.price,
      ratingAvg: product.ratingAvg,
      ratingCount: product.ratingCount
    });
    chrome.runtime.sendMessage(
      { type: MSG_PRODUCT_DETECTED, payload: product, requestId: String(Date.now()) },
      () => {
        void chrome.runtime.lastError; // 応答なし時の lastError を無害化
      }
    );
  }

  function run() {
    if (!detectSite()) return;
    const product = build();
    if (!product) {
      console.log("[KaimonoLens] 商品ページと判定できず（title/price 抽出0件）:", location.hostname);
      return;
    }
    send(product);
  }

  if (document.readyState === "complete" || document.readyState === "interactive") {
    setTimeout(run, 800);
  } else {
    window.addEventListener("DOMContentLoaded", () => setTimeout(run, 800));
  }
})();
