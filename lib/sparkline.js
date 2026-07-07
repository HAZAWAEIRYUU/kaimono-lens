// lib/sparkline.js — 依存なしの軽量価格グラフ（SVG要素を生成して返す）。
// XSS対策として innerHTML は使わず、createElementNS でノードを組み立てる。

const NS = "http://www.w3.org/2000/svg";

// history: [{ t, price }] を折れ線SVGに変換。
// 1点以下の場合は null を返す（呼び出し側で「データ不足」を表示）。
export function buildSparkline(history, opts = {}) {
  const width = opts.width || 320;
  const height = opts.height || 64;
  const pad = 6;

  const points = (history || []).filter((p) => typeof p.price === "number");
  if (points.length < 2) return null;

  const prices = points.map((p) => p.price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const span = max - min || 1;

  const stepX = (width - pad * 2) / (points.length - 1);
  const toX = (i) => pad + i * stepX;
  const toY = (price) => pad + (height - pad * 2) * (1 - (price - min) / span);

  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("width", "100%");
  svg.setAttribute("height", String(height));
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "価格推移");

  // 折れ線
  const d = points.map((p, i) => `${i === 0 ? "M" : "L"} ${toX(i).toFixed(1)} ${toY(p.price).toFixed(1)}`).join(" ");
  const path = document.createElementNS(NS, "path");
  path.setAttribute("d", d);
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "2");
  path.setAttribute("stroke-linejoin", "round");
  path.setAttribute("stroke-linecap", "round");
  svg.appendChild(path);

  // 最新点を強調
  const last = points[points.length - 1];
  const dot = document.createElementNS(NS, "circle");
  dot.setAttribute("cx", toX(points.length - 1).toFixed(1));
  dot.setAttribute("cy", toY(last.price).toFixed(1));
  dot.setAttribute("r", "3");
  dot.setAttribute("fill", "currentColor");
  svg.appendChild(dot);

  return { svg, min, max };
}
