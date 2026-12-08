// 計算結果を SVG で組み立て、resvg で PNG にする
import { createRequire } from 'node:module';
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import type { CalcView, SideView } from './calc.js';
import type { RenderImages } from './sprites.js';

const W = 1000;
const H = 560;

const require = createRequire(import.meta.url);
const fontDir = path.dirname(require.resolve('@expo-google-fonts/noto-sans-jp/package.json'));
const FONT_FILES = [
  path.join(fontDir, '400Regular/NotoSansJP_400Regular.ttf'),
  path.join(fontDir, '700Bold/NotoSansJP_700Bold.ttf'),
  path.join(fontDir, '900Black/NotoSansJP_900Black.ttf'),
];

const TYPE_COLOR: Record<string, string> = {
  ノーマル: '#9fa19f', ほのお: '#e62829', みず: '#2980ef', でんき: '#fac000', くさ: '#3fa129',
  こおり: '#3dcef3', かくとう: '#ff8000', どく: '#9141cb', じめん: '#915121', ひこう: '#81b9ef',
  エスパー: '#ef4179', むし: '#91a119', いわ: '#afa981', ゴースト: '#704170', ドラゴン: '#5060e1',
  あく: '#624d4e', はがね: '#60a1b8', フェアリー: '#ef70ef', ステラ: '#44a0c8',
};
const typeColor = (t: string) => TYPE_COLOR[t] ?? '#666';

function esc(s: string | number) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

/** おおよその表示幅（全角=1em、半角=0.58em） */
function textWidth(s: string, size: number) {
  let w = 0;
  for (const ch of s) w += /[\x00-\x7f｡-ﾟ]/.test(ch) ? 0.58 : 1;
  return w * size;
}
/** 最大幅に収まるようフォントサイズを下げる */
function fit(s: string, size: number, maxW: number, min = 12) {
  let sz = size;
  while (sz > min && textWidth(s, sz) > maxW) sz -= 1;
  return sz;
}

function text(
  x: number,
  y: number,
  s: string,
  o: { size: number; weight?: number; fill?: string; anchor?: 'start' | 'middle' | 'end'; maxW?: number },
) {
  const size = o.maxW ? fit(s, o.size, o.maxW) : o.size;
  return `<text x="${x}" y="${y}" font-family="Noto Sans JP" font-size="${size}" font-weight="${o.weight ?? 400}" fill="${o.fill ?? '#fff'}" text-anchor="${o.anchor ?? 'start'}">${esc(s)}</text>`;
}

function badge(x: number, y: number, label: string, color: string, size = 16, anchor: 'start' | 'end' = 'start') {
  const w = textWidth(label, size) + size * 1.1;
  const h = size * 1.6;
  const bx = anchor === 'end' ? x - w : x;
  return {
    w,
    svg:
      `<rect x="${bx}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${color}"/>` +
      text(bx + w / 2, y + h * 0.7, label, { size, weight: 700, anchor: 'middle' }),
  };
}

const dataUri = (b: Buffer) => `data:image/png;base64,${b.toString('base64')}`;

function side(v: SideView, x: number, align: 'start' | 'end', role: string, maxW: number, itemIcon?: Buffer) {
  const out: string[] = [];
  const dir = align === 'end' ? -1 : 1;
  out.push(text(x, 140, role, { size: 16, fill: '#8a93a6', anchor: align }));
  out.push(text(x, 184, v.name, { size: 38, weight: 900, anchor: align, maxW }));

  // タイプ／テラスタイプのバッジ
  let bx = x;
  const badges = v.types.map((t) => ({ label: t, color: typeColor(t) }));
  if (v.teraType) badges.push({ label: `テラス${v.teraType}`, color: typeColor(v.teraType) });
  const bsize = badges.length >= 3 ? 13 : 15;
  for (const b of align === 'end' ? [...badges].reverse() : badges) {
    const r = badge(bx, 198, b.label, b.color, bsize, align);
    out.push(r.svg);
    bx += dir * (r.w + 6);
  }

  // 持ち物（アイコンつき）
  const itemLabel = v.item ?? '持ち物なし';
  const iconW = itemIcon ? 36 : 0;
  const isz = fit(itemLabel, 18, maxW - iconW);
  const tw = textWidth(itemLabel, isz);
  if (itemIcon) {
    const ix = align === 'end' ? x - tw - 34 : x - 2;
    out.push(`<image href="${dataUri(itemIcon)}" x="${ix}" y="234" width="32" height="32" image-rendering="optimizeSpeed"/>`);
  }
  out.push(
    text(align === 'end' ? x : x + iconW, 257, itemLabel, { size: isz, weight: 700, fill: v.item ? '#e6ebf5' : '#59627a', anchor: align }),
  );

  // 特性・性格 / 努力値など
  out.push(text(x, 284, [v.ability, v.nature].filter(Boolean).join(' / '), { size: 16, fill: '#c9d1e0', anchor: align, maxW }));
  const line3 = [v.evs, ...v.extras, `${v.stat.label}実数値 ${v.stat.value}`].join(' / ');
  out.push(text(x, 308, line3, { size: 15, fill: '#8a93a6', anchor: align, maxW }));
  return out.join('');
}

export function renderSvg(v: CalcView, img: RenderImages = {}): string {
  const pad = 60;
  const s: string[] = [];
  s.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`);
  s.push(`<rect width="${W}" height="${H}" rx="24" fill="#161a22"/>`);

  // 上部：技
  const mc = typeColor(v.move.type);
  const head = `M0,24 A24,24 0 0 1 24,0 H${W - 24} A24,24 0 0 1 ${W},24 V96 H0 Z`;
  s.push(`<path d="${head}" fill="${mc}"/>`);
  s.push(`<path d="${head}" fill="#000" opacity="0.22"/>`);
  s.push(text(pad, 64, v.move.name, { size: 40, weight: 900, maxW: 520 }));
  const moveInfo = [
    v.move.type,
    v.move.category,
    v.move.bp ? `威力${v.move.bp}` : '',
    v.move.hits > 1 ? `${v.move.hits}回攻撃` : '',
    v.move.crit ? '急所' : '',
  ].filter(Boolean);
  let mx = W - pad;
  for (const label of [...moveInfo].reverse()) {
    const r = badge(mx, 34, label, '#00000055', 16, 'end');
    s.push(r.svg);
    mx -= r.w + 8;
  }

  // 中段：攻撃側 → 防御側
  const hasSprites = !!(img.attacker || img.defender);
  const sideW = hasSprites ? 262 : 410;
  s.push(side(v.attacker, pad, 'start', '攻撃側', sideW, img.attackerItem));
  s.push(side(v.defender, W - pad, 'end', '防御側', sideW, img.defenderItem));
  // ポケモンの画像：攻撃側は左右反転して向かい合わせる
  const SP = 150;
  const spY = 108;
  if (img.attacker) {
    s.push(`<g transform="translate(${W / 2 - 20} ${spY}) scale(-1 1)"><image href="${dataUri(img.attacker)}" x="0" y="0" width="${SP}" height="${SP}"/></g>`);
  }
  if (img.defender) {
    s.push(`<image href="${dataUri(img.defender)}" x="${W / 2 + 20}" y="${spY}" width="${SP}" height="${SP}"/>`);
  }
  s.push(text(W / 2, 196, '▶', { size: hasSprites ? 26 : 40, fill: '#59627a', anchor: 'middle' }));

  // 結果
  const pct = `${v.minPct.toFixed(1)}% 〜 ${v.maxPct.toFixed(1)}%`;
  s.push(text(pad, 392, pct, { size: 56, weight: 900 }));
  const hpNote = v.curHP !== v.maxHP ? ` (残り${v.curHP})` : '';
  s.push(text(pad, 422, `${v.min} 〜 ${v.max} / HP ${v.maxHP}${hpNote}`, { size: 18, fill: '#8a93a6' }));

  const koColor = v.ko.chance === 1 && v.ko.n === 1 ? '#e5484d' : v.ko.n === 1 ? '#f76b15' : v.ko.n === 2 ? '#d6a10b' : v.ko.n ? '#3e7bd6' : '#59627a';
  const kb = badge(W - pad, 350, v.ko.text, koColor, 26, 'end');
  s.push(kb.svg);

  // HPバー
  const bx = pad;
  const by = 444;
  const bw = W - pad * 2;
  const bh = 26;
  const scale = (hp: number) => (Math.max(0, Math.min(v.maxHP, hp)) / v.maxHP) * bw;
  const afterMin = v.curHP - v.min;
  const afterMax = v.curHP - v.max;
  const greenColor = afterMin / v.maxHP > 0.5 ? '#30a46c' : afterMin / v.maxHP > 0.2 ? '#e2a336' : '#e5484d';
  s.push(`<clipPath id="bar"><rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="${bh / 2}"/></clipPath>`);
  s.push(`<g clip-path="url(#bar)">`);
  s.push(`<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" fill="#262c38"/>`);
  s.push(`<rect x="${bx}" y="${by}" width="${scale(v.curHP)}" height="${bh}" fill="#5a2a2e"/>`);
  s.push(`<rect x="${bx}" y="${by}" width="${scale(afterMin)}" height="${bh}" fill="${greenColor}" opacity="0.45"/>`);
  s.push(`<rect x="${bx}" y="${by}" width="${scale(afterMax)}" height="${bh}" fill="${greenColor}"/>`);
  s.push(`</g>`);
  s.push(text(bx, by + bh + 26, '残りHP（濃い色=最低保証、薄い色=乱数で残る範囲）', { size: 14, fill: '#59627a' }));

  // 条件と乱数
  s.push(text(W - pad, by + bh + 26, v.conditions.join('・'), { size: 15, fill: '#8a93a6', anchor: 'end' }));
  if (v.rolls.length) {
    s.push(text(pad, H - 22, `乱数: ${v.rolls.join(' ')}`, { size: 13, fill: '#4a5265', maxW: bw }));
  }
  s.push(`</svg>`);
  return s.join('');
}

export function renderPng(v: CalcView, img: RenderImages = {}): Buffer {
  const svg = renderSvg(v, img);
  const r = new Resvg(svg, {
    font: { fontFiles: FONT_FILES, loadSystemFonts: false, defaultFontFamily: 'Noto Sans JP' },
    fitTo: { mode: 'width', value: W },
  });
  return r.render().asPng();
}
