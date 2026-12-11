// p5.js ile WBS akış şeması (soldan sağa ağaç).
import { el } from "./dom.js";

const FONT = "Arial"; // p5 tek bir yazı tipi adı bekler
const TONES = {
  root: { fill: "#1f3a5f", stroke: "#1f3a5f", text: "#ffffff" },
  branch: { fill: "#e8eef5", stroke: "#8ea3c0", text: "#1c2430" },
  leaf: { fill: "#ffffff", stroke: "#8ea3c0", text: "#1c2430" },
  ok: { fill: "#e3f3ea", stroke: "#1e7a46", text: "#1c2430" },
  warn: { fill: "#fff1cc", stroke: "#8a5a00", text: "#1c2430" },
  err: { fill: "#fbe0dd", stroke: "#b3261e", text: "#1c2430" },
};
const W = 210, H = 54, GAP_X = 44, GAP_Y = 10, PAD = 14;

function layout(root) {
  const nodes = [];
  let row = 0;
  let depth = 0;
  const place = (node, level, parent) => {
    const item = { ...node, level, parent, x: PAD + level * (W + GAP_X) };
    depth = Math.max(depth, level);
    nodes.push(item);
    const children = (node.children || []).map((c) => place(c, level + 1, item));
    item.y = children.length ? (children[0].y + children.at(-1).y) / 2 : PAD + row++ * (H + GAP_Y);
    return item;
  };
  place(root, 0, null);
  return { nodes, width: PAD * 2 + (depth + 1) * W + depth * GAP_X, height: PAD * 2 + row * (H + GAP_Y) - GAP_Y };
}

// Metni en fazla iki satıra sığdırır.
function wrap(p, text, width) {
  const lines = [""];
  for (const word of String(text).split(/\s+/)) {
    const candidate = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
    if (p.textWidth(candidate) <= width || !lines.at(-1)) lines[lines.length - 1] = candidate;
    else lines.push(word);
  }
  const clipped = lines.slice(0, 2);
  return clipped.map((line, i) => {
    let s = line;
    const more = i === 1 && lines.length > 2;
    if (!more && p.textWidth(s) <= width) return s;
    while (s && p.textWidth(`${s}…`) > width) s = s.slice(0, -1);
    return `${s}…`;
  });
}

let sketches = [];
function register(host, instance) {
  // Ekrandan kaldırılmış eski çizimleri bellekten at.
  sketches = sketches.filter((s) => {
    if (s.host.isConnected) return true;
    s.instance.remove();
    return false;
  });
  sketches.push({ host, instance });
}

function drawTree(p, nodes, zoom) {
  p.background(255);
  p.scale(zoom);
  p.textFont(FONT);
  p.noFill();
  p.stroke("#9aaac0");
  p.strokeWeight(1.2);
  for (const n of nodes) {
    if (!n.parent) continue;
    const x1 = n.parent.x + W, y1 = n.parent.y + H / 2, x2 = n.x, y2 = n.y + H / 2, mid = x1 + GAP_X / 2;
    p.line(x1, y1, mid, y1);
    p.line(mid, y1, mid, y2);
    p.line(mid, y2, x2, y2);
  }
  for (const n of nodes) {
    const tone = TONES[n.tone] || TONES.leaf;
    p.fill(tone.fill);
    p.stroke(tone.stroke);
    p.rect(n.x, n.y, W, H, 6);
    p.noStroke();
    p.fill(tone.text);
    p.textAlign(p.LEFT, p.TOP);
    p.textSize(12);
    p.textStyle(p.BOLD);
    const lines = wrap(p, n.title, W - 16);
    lines.forEach((line, i) => p.text(line, n.x + 8, n.y + 6 + i * 14));
    if (n.sub) {
      p.textStyle(p.NORMAL);
      p.textSize(10.5);
      p.text(wrap(p, n.sub, W - 16)[0], n.x + 8, n.y + H - 16);
    }
  }
}

/** root: { title, sub, tone, children } */
export function flowchart(container, root, fileName) {
  const { nodes, width, height } = layout(root);
  const host = el("div", { class: "diagram", tabindex: "0" });
  const fit = Math.min(1, 16000 / Math.max(width, height));
  let zoom = fit;
  let instance;

  const resize = () => {
    instance.pixelDensity(width * height * zoom * zoom > 4_000_000 ? 1 : Math.min(2, window.devicePixelRatio));
    instance.resizeCanvas(Math.ceil(width * zoom), Math.ceil(height * zoom));
    instance.redraw();
  };
  const setZoom = (factor) => {
    zoom = Math.min(2 * fit, Math.max(0.3 * fit, zoom * factor));
    resize();
  };

  container.append(
    el("div", { class: "actions" },
      el("button", { type: "button", class: "secondary", onclick: () => setZoom(1.25) }, "Yakınlaştır"),
      el("button", { type: "button", class: "secondary", onclick: () => setZoom(0.8) }, "Uzaklaştır"),
      el("button", { type: "button", class: "secondary", onclick: () => instance.saveCanvas(fileName, "png") }, "PNG indir")),
    host);

  instance = new window.p5((p) => {
    p.setup = () => {
      p.createCanvas(10, 10);
      p.noLoop();
    };
    p.draw = () => drawTree(p, nodes, zoom);
  }, host);
  register(host, instance);
  resize();
}

/** Ağacı ekranda göstermeden PNG'ye çevirir (PDF raporu için): { url, width, height } */
export function treeImage(root) {
  const { nodes, width, height } = layout(root);
  const scale = Math.min(1, 8000 / Math.max(width, height));
  const host = el("div");
  const instance = new window.p5((p) => {
    p.setup = () => {
      p.pixelDensity(width * height * scale * scale > 2_000_000 ? 1 : 2);
      p.createCanvas(Math.ceil(width * scale), Math.ceil(height * scale));
      p.noLoop();
      drawTree(p, nodes, scale);
    };
  }, host);
  const url = host.querySelector("canvas").toDataURL("image/png");
  instance.remove();
  return { url, width, height };
}
