"use client";

/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable react/no-danger */

import { useEffect, useRef } from "react";
import type { REntry } from "./rankCardTypes";
import { runExtra, runSpecial } from "./rankCardEffects";
import { getRank } from "@square/shared";
import { OverlayPortal } from "@/components/ui/OverlayPortal";

// ── design data (from the provided rank-up card design) ──────────────────────
const I: Record<string, string> = {
  nobis: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="9"/>',
  node: '<circle cx="12" cy="12" r="2.6"/><circle cx="12" cy="4.6" r="1.8"/><circle cx="5" cy="17.4" r="1.8"/><circle cx="19" cy="17.4" r="1.8"/><path d="M12 6.4v3M6.6 16.2l3.2-2.4M17.4 16.2l-3.2-2.4"/>',
  byte: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M8 9.5l1.5-1V15"/><ellipse cx="15" cy="12" rx="2" ry="3.2"/>',
  pixel: '<rect x="3" y="3" width="7.5" height="7.5" rx="1.2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.2" fill="currentColor" style="fill:var(--accent)"/>',
  pioneer: '<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>',
  sentinel: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
  validator: '<path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.78 4.78 4 4 0 0 1-6.74 0 4 4 0 0 1-4.78-4.78 4 4 0 0 1 0-6.74Z"/><path d="m9 12 2 2 4-4"/>',
  protocol: '<rect width="8" height="8" x="3" y="3" rx="2"/><path d="M7 11v4a2 2 0 0 0 2 2h4"/><rect width="8" height="8" x="13" y="13" rx="2"/>',
  nexus: '<rect x="16" y="16" width="6" height="6" rx="1"/><rect x="2" y="16" width="6" height="6" rx="1"/><rect x="9" y="2" width="6" height="6" rx="1"/><path d="M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3"/><path d="M12 12V8"/>',
  overclock: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
  quantum: '<circle cx="12" cy="12" r="1"/><path d="M20.2 20.2c2.04-2.03.02-7.36-4.5-11.9-4.54-4.52-9.87-6.54-11.9-4.5-2.04 2.03-.02 7.36 4.5 11.9 4.54 4.52 9.87 6.54 11.9 4.5Z"/><path d="M15.7 15.7c4.52-4.54 6.54-9.87 4.5-11.9-2.03-2.04-7.36-.02-11.9 4.5-4.52 4.54-6.54 9.87-4.5 11.9 2.03 2.04 7.36.02 11.9-4.5Z"/>',
  sovereign: '<path d="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z"/><path d="M5 21h14"/>',
  infinity: '<path d="M6 16c5 0 7-8 12-8a4 4 0 0 1 0 8c-5 0-7-8-12-8a4 4 0 1 0 0 8"/>',
};

export const R: REntry[] = [
  { n: "Nobis", c: "#38C0FF", c2: "#BFE9FF", t: 1, ic: "nobis", idea: "Initial node", fx: ["Two soft pulse rings (played twice)", "Five twinkling sparkles", "Badge eases in"] },
  { n: "Node", c: "#FF5C6C", c2: "#FFC2C8", t: 1, ic: "node", idea: "Connected network node", fx: ["Two soft pulse rings", "Five twinkling sparkles", "Badge eases in"] },
  { n: "Byte", c: "#22D3EE", c2: "#B6F3FB", t: 1, ic: "byte", idea: "Binary / digital unit", fx: ["Two soft pulse rings", "Floating 0 and 1 digits instead of stars", "Badge eases in"], tw: "bits" },
  { n: "Pixel", c: "#A78BFA", c2: "#E3D9FF", t: 2, ic: "pixel", idea: "Pixel grid", fx: ["Ring burst", "Square pixel confetti burst (about 40)", "Badge pops with one shine pass"], shape: "sq" },
  { n: "Pioneer", c: "#7BE05A", c2: "#D6F8C9", t: 2, ic: "pioneer", idea: "Compass / exploration", fx: ["Ring burst", "Confetti burst (about 40)", "Badge pops with one shine pass"], shape: "rect" },
  { n: "Sentinel", c: "#2DD4BF", c2: "#C4F6EF", t: 2, ic: "sentinel", idea: "Shield / protection", fx: ["Ring burst", "Triangle shard burst (about 40)", "Badge pops with one shine pass"], shape: "tri" },
  { n: "Validator", c: "#34D399", c2: "#FFC83D", t: 3, ic: "validator", idea: "Verified badge", fx: ["Light sweep across the badge", "Six orbiting hexagon shards", "Golden glints and rising blocks", "Unlocks the golden and orange avatars"], shape: "sq", gold: true },
  { n: "Protocol", c: "#6366F1", c2: "#C7C8FF", t: 3, ic: "protocol", idea: "Connected workflow", fx: ["Light sweep across the badge", "Six orbiting hexagon shards", "Rising blocks"], shape: "sq" },
  { n: "Nexus", c: "#C084FC", c2: "#EBD5FF", t: 3, ic: "nexus", idea: "Interconnected network", fx: ["Light sweep across the badge", "Six orbiting hexagon shards", "Rising blocks"], shape: "sq" },
  { n: "Overclock", c: "#FF8A2B", c2: "#FFE066", t: 4, ic: "overclock", idea: "Energy / lightning", fx: ["Double shockwave rings", "Spark burst (about 90, fast lines)", "Rev gauge to redline, speed lines and engine shake"], shape: "spark" },
  { n: "Quantum", c: "#2E8BFF", c2: "#A9D3FF", t: 4, ic: "quantum", idea: "Atom / quantum symbol", fx: ["Double shockwave rings", "Lightning strikes with thunder flash and card shake", "Particle burst (about 90)", "Idle shimmer and glow on the badge"], shape: "dot", q: true },
  { n: "Sovereign", c: "#7C3AED", c2: "#FFD166", t: 5, ic: "sovereign", idea: "Crown / authority", fx: ["Prismatic light band across the whole card", "Three fireworks in sequence", "Slow orbiting halo", "Idle shimmer and a firework every few seconds"], shape: "star", fw: ["#7C3AED", "#FFD166", "#C4A6FF", "#fff"] },
  { n: "Infinity", c: "#FF6B9D", c2: "#fff", t: 5, ic: "infinity", idea: "Infinity emblem", fx: ["Rotating rainbow outline and icon", "Rainbow shimmer on the name", "Prismatic light band across the whole card", "Three colour-cycling fireworks, slow halo, idle fireworks"], shape: "star", inf: true },
];

function svgIcon(k: string, extra = "") {
  return `<svg viewBox="0 0 24 24" ${extra}>${I[k]}</svg>`;
}

function helm(c: string, w = 30, h = 30) {
  return `<svg viewBox="0 0 32 32" width="${w}" height="${h}"><path d="M6 19c0-7 4-12 10-12s10 5 10 12v3H6z" fill="#171d19" stroke="${c}" stroke-width="1.4"/><path d="M9 17.5c2-1.4 4.6-1.9 7-1.9s5 .5 7 1.9v1.6c-2-.8-4.5-1.3-7-1.3s-5 .5-7 1.3z" fill="${c}"/><path d="M9 7 8 3M23 7l1-4" stroke="${c}" stroke-width="1.4" stroke-linecap="round"/></svg>`;
}

export interface RankUpCardProps {
  rankKey: string;
  username: string;
  avatarUrl?: string | null;
  unlockedAvatarIds?: string[];
  nextRankName?: string | null;
  reducedMotion?: boolean;
  onChooseAvatar?: () => void;
  onClose: () => void;
}

// ── CSS (ported from the design) ─────────────────────────────────────────────
const CSS = `
:root{--bg:#0B0D0B;--panel:#101410;--card:#121a16;--chip:#18211c;--border:#222c27;--text:#F5F7F2;--muted:#7f8c85;--blue:#38c0ff;--accent:#38C0FF;--accent2:#BFE9FF}
*{box-sizing:border-box;margin:0;padding:0}
.rank-card-root{font-family:Inter,system-ui,sans-serif;-webkit-font-smoothing:antialiased;color:var(--text)}
.rank-card-root .stage{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:0 18px}
@media (max-width:640px){.rank-card-root .card{max-width:340px;padding:16px 14px 12px}}
.rank-card-root canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:5}
.rank-card-root .card{position:relative;width:100%;max-width:420px;border-radius:20px;padding:20px 18px 16px;background:rgba(16,20,16,.78);-webkit-backdrop-filter:blur(16px) saturate(140%);backdrop-filter:blur(16px) saturate(140%);border:1px solid rgba(255,255,255,.1);box-shadow:0 12px 40px rgba(0,0,0,.35);text-align:center;overflow:hidden;z-index:2}
.rank-card-root .label{font:600 11px Inter;letter-spacing:.16em;color:var(--muted)}
.rank-card-root .badgeWrap{position:relative;width:168px;height:150px;margin:6px auto 0}
.rank-card-root .ring{position:absolute;left:50%;top:50%;width:128px;height:128px;margin:-64px 0 0 -64px;border:2px solid var(--accent);border-radius:50%;opacity:0}
.rank-card-root .badge{position:absolute;left:50%;top:50%;width:150px;height:150px;margin:-75px 0 0 -75px;z-index:2}
.rank-card-root .badge canvas{width:150px;height:150px;display:block}
.rank-card-root .badgeFallback{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;transform:perspective(500px) rotateY(-30deg) rotateX(8deg)}
.rank-card-root .badge svg.hex{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.rank-card-root .badge .icon{position:absolute;inset:0;display:flex;align-items:center;justify-content:center}
.rank-card-root .badge .icon svg{width:46px;height:46px;fill:none;stroke:var(--accent);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.rank-card-root .badge.inf .icon svg{stroke:url(#infg)}
.rank-card-root .shine{position:absolute;inset:0;clip-path:polygon(50% 3.5%,93% 26.8%,93% 73%,50% 96.4%,7% 73%,7% 26.8%);overflow:hidden;pointer-events:none}
.rank-card-root .shine::after{content:"";position:absolute;top:-10%;bottom:-10%;width:45%;left:-60%;background:linear-gradient(105deg,transparent,rgba(255,255,255,.6),transparent);transform:skewX(-12deg)}
.rank-card-root .orbit,.rank-card-root .halo,.rank-card-root .qorb{position:absolute;left:50%;top:50%;width:0;height:0;pointer-events:none}
.rank-card-root .orbit i{position:absolute;left:-7px;top:-7px;width:14px;height:14px;display:block}
.rank-card-root .orbit svg,.rank-card-root .qorb svg,.rank-card-root .halo svg{overflow:visible}
.rank-card-root .tw{position:absolute;pointer-events:none;color:var(--accent2);opacity:0;font:600 13px 'Space Grotesk';line-height:1}
.rank-card-root .tw svg{width:12px;height:12px;fill:currentColor;display:block}
.rank-card-root .rank{font-family:'Kaushan Script',cursive;font-size:42px;line-height:1.1;margin-top:2px;color:var(--accent);font-weight:400;position:relative;width:max-content;margin:2px auto 0;padding:0;transform-style:preserve-3d;transform:perspective(420px) rotateX(10deg) rotateY(-30deg)}
.rank-card-root .rank.inf{background:none;color:var(--accent)}
.rank-card-root .rank span{display:block;padding:0 6px}
.rank-card-root .rank .d{position:absolute;inset:0;color:color-mix(in srgb,var(--accent) var(--m),#000);transform:translate3d(var(--x),var(--x),var(--z))}
.rank-card-root .rank .f{position:relative;color:color-mix(in srgb,var(--accent) 65%,#fff);transform:translateZ(1px)}
.rank-card-root .rank.inf .f{background:linear-gradient(90deg,#ff6b9d,#ffd166,#7bf0a8,#38c0ff,#a78bfa,#ff6b9d);background-size:300% 100%;-webkit-background-clip:text;background-clip:text;color:transparent}
.rank-card-root .badge{transform-style:preserve-3d;transform:perspective(500px) rotateY(-30deg) rotateX(8deg)}
.rank-card-root .badge .slab{position:absolute;inset:0;width:100%;height:100%;transform:translate3d(var(--x),var(--x),var(--z))}
.rank-card-root .badge .slab polygon{fill:color-mix(in srgb,var(--accent) var(--m),#000);stroke:color-mix(in srgb,var(--accent) var(--m),#000);stroke-width:2.5}
.rank-card-root .badge .icon{transform:translateZ(20px);filter:drop-shadow(3px 4px 1px rgba(0,0,0,.7))}
.rank-card-root .badge .hex{position:relative}
.rank-card-root .badge .shine{transform:translateZ(1px)}
.rank-card-root .sub{font-size:14px;color:var(--text);margin-top:4px}
.rank-card-root .sub small{display:block;color:var(--muted);font-size:12.5px;margin-top:2px}
.rank-card-root .who{display:flex;align-items:center;justify-content:center;gap:8px;margin-top:12px}
.rank-card-root .who .av{width:26px;height:26px;border-radius:50%;background:#0e1310;border:1px solid var(--border);display:flex;align-items:center;justify-content:center}
.rank-card-root .who .un{font-family:'Kaushan Script',cursive;color:var(--accent);font-size:17px}
.rank-card-root .unlock{margin-top:14px;padding-top:12px;border-top:1px solid var(--border)}
.rank-card-root .unlock .t{font-size:12px;color:var(--muted);margin-bottom:8px}
.rank-card-root .thumbs{display:flex;justify-content:center;gap:10px}
.rank-card-root .thumbs span{width:44px;height:44px;border-radius:50%;background:#0e1310;border:1px solid var(--border);display:flex;align-items:center;justify-content:center}
.rank-card-root .next{margin-top:14px;text-align:left}
.rank-card-root .next .t{display:flex;justify-content:space-between;font-size:12px;color:var(--muted);margin-bottom:6px}
.rank-card-root .next .t b{font-weight:500;color:var(--text)}
.rank-card-root .bar{height:4px;border-radius:2px;background:var(--border);overflow:hidden}
.rank-card-root .bar i{display:block;height:100%;width:8%;background:var(--accent);border-radius:2px}
.rank-card-root .btns{display:flex;flex-direction:column;gap:8px;margin-top:14px}
.rank-card-root .btns .btn{width:100%;height:44px;padding:0 16px;border-radius:10px;border:0;font:600 14px Inter;cursor:pointer}
.rank-card-root .btns .btn.blue{background:var(--blue);color:#06141c}
.rank-card-root .btns .btn.quiet{background:var(--chip);color:var(--text);border:1px solid var(--border)}
.rank-card-root .sheen{position:absolute;inset:0;pointer-events:none;opacity:0;border-radius:20px}
.rank-card-root .sheen::after{content:"";position:absolute;top:-20%;bottom:-20%;width:50%;left:-70%;transform:skewX(-14deg);background:linear-gradient(90deg,transparent,rgba(255,255,255,.09) 35%,rgba(255,120,170,.16) 44%,rgba(255,210,100,.16) 48%,rgba(120,240,170,.16) 52%,rgba(80,190,255,.16) 56%,rgba(167,139,250,.16) 60%,rgba(255,255,255,.09) 65%,transparent)}
@keyframes cardIn{from{opacity:0;transform:translateY(14px) scale(.97)}to{opacity:1;transform:none}}
@keyframes up{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@keyframes ringOut{0%{opacity:.75;transform:scale(.75)}100%{opacity:0;transform:scale(2.3)}}
@keyframes popS{0%{transform:scale(.7);opacity:0}100%{transform:scale(1);opacity:1}}
@keyframes popM{0%{transform:scale(.45);opacity:0}60%{transform:scale(1.1)}100%{transform:scale(1);opacity:1}}
@keyframes popL{0%{transform:scale(.3) rotate(-10deg);opacity:0}55%{transform:scale(1.16) rotate(3deg)}100%{transform:scale(1) rotate(0);opacity:1}}
@keyframes tw{0%,100%{opacity:0;transform:scale(.4)}50%{opacity:1;transform:scale(1.1)}}
@keyframes shineOnce{0%{left:-60%}100%{left:130%}}
@keyframes shineLoop{0%{left:-60%}38%,100%{left:130%}}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes sheenMove{0%{left:-70%}45%,100%{left:130%}}
@keyframes sheenOnce{0%{left:-70%;opacity:1}100%{left:130%;opacity:1}}
@keyframes grad{to{background-position:300% 0}}
@keyframes idleGlow{0%,100%{filter:drop-shadow(0 0 0 transparent)}50%{filter:drop-shadow(0 0 10px color-mix(in srgb,var(--accent) 60%,transparent))}}
@keyframes pulseHalo{0%,100%{opacity:.35}50%{opacity:.8}}
@keyframes flip3d{0%{opacity:0;transform:perspective(420px) rotateX(-95deg)}100%{opacity:1;transform:perspective(420px) rotateX(10deg) rotateY(-30deg)}}
@keyframes sway3d{0%,100%{transform:perspective(420px) rotateX(10deg) rotateY(-30deg)}50%{transform:perspective(420px) rotateX(10deg) rotateY(30deg)}}
@keyframes spinIn3d{0%{opacity:0;transform:perspective(500px) rotateY(-390deg) scale(.4)}100%{opacity:1;transform:perspective(500px) rotateY(-30deg) rotateX(8deg)}}
@keyframes tilt3d{0%,100%{transform:perspective(500px) rotateY(-30deg) rotateX(8deg)}50%{transform:perspective(500px) rotateY(30deg) rotateX(8deg)}}
@keyframes boom{0%{opacity:1;background:rgba(190,220,255,.45)}20%{opacity:.35;background:transparent}35%{opacity:1;background:rgba(190,220,255,.2)}100%{opacity:0;background:transparent}}
.rank-card-root .stage.play .card{animation:cardIn .34s cubic-bezier(.2,.8,.2,1) both}
.rank-card-root .stage.play .label{animation:up .3s .12s both}
.rank-card-root .stage.play .rank{animation:up .4s .55s both}
.rank-card-root .stage.play .sub{animation:up .3s .7s both}
.rank-card-root .stage.play .who{animation:up .3s .8s both}
.rank-card-root .stage.play .unlock{animation:up .3s .9s both}
.rank-card-root .stage.play .next{animation:up .3s .98s both}
.rank-card-root .stage.play .btns{animation:up .3s 1.05s both}
.rank-card-root .stage.play.t1 .badge{animation:popS .45s .2s both cubic-bezier(.2,.9,.3,1)}
.rank-card-root .stage.play.t2 .badge,.rank-card-root .stage.play.t3 .badge{animation:popM .55s .2s both}
.rank-card-root .stage.play.t4 .badge,.rank-card-root .stage.play.t5 .badge{animation:popL .7s .15s both}
.rank-card-root .stage.play.t1 .r1{animation:ringOut 1.8s ease-out .45s 2}
.rank-card-root .stage.play.t1 .r2{animation:ringOut 1.8s ease-out 1.2s 2}
.rank-card-root .stage.play.t2 .r1{animation:ringOut 1.1s cubic-bezier(.1,.7,.2,1) .4s 1}
.rank-card-root .stage.play.t2 .r2{animation:ringOut 1.1s cubic-bezier(.1,.7,.2,1) .6s 1}
.rank-card-root .stage.play.t3 .r1{animation:ringOut 1.3s ease-out .4s 1}
.rank-card-root .stage.play.t4 .r1,.rank-card-root .stage.play.t5 .r1{animation:ringOut .9s cubic-bezier(.1,.7,.2,1) .35s 1}
.rank-card-root .stage.play.t4 .r2,.rank-card-root .stage.play.t5 .r2{animation:ringOut .9s cubic-bezier(.1,.7,.2,1) .55s 1}
.rank-card-root .stage.play.t5 .r3{animation:ringOut 1.1s cubic-bezier(.1,.7,.2,1) .8s 1}
.rank-card-root .stage.play.t1 .tw{animation:tw 1.6s ease-in-out 3}
.rank-card-root .stage.play.t3 .shine::after{animation:shineOnce 1s ease-out .9s 1 both}
.rank-card-root .stage.play.t4 .shine::after,.rank-card-root .stage.play.t5 .shine::after{animation:shineLoop 3.6s ease-in-out 1s infinite}
.rank-card-root .stage.play.t2 .shine::after{animation:shineOnce .9s ease-out .8s 1 both}
.rank-card-root .stage.play.t3 .orbit{animation:spin 9s linear infinite}
.rank-card-root .stage.play.t5 .halo{animation:spin 18s linear infinite}
.rank-card-root .stage.play.t4 .qorb svg{animation:spin 14s linear infinite;transform-origin:center}
.rank-card-root .stage.play.t5 .sheen{opacity:1;animation:sheenOnce 1.6s ease-in-out .5s 1 both,sheenMove 6.5s linear 2.8s infinite}
.rank-card-root .stage.play.t4 .badge .hex,.rank-card-root .stage.play.t5 .badge .hex{animation:idleGlow 3.4s ease-in-out 1.4s infinite}
.rank-card-root .stage.play.t5 .rank.inf{animation:up .4s .55s both,grad 5s linear 1s infinite}
.rank-card-root .stage.play.t3 .halo,.rank-card-root .stage.play.t1 .halo,.rank-card-root .stage.play.t2 .halo,.rank-card-root .stage.play.t4 .halo{display:none}
.rank-card-root .stage.play .rank,.rank-card-root .stage.play .rank.inf{animation:flip3d .7s .55s both,sway3d 4s ease-in-out 1.25s infinite}
.rank-card-root .stage.play .rank.inf .f{animation:grad 5s linear infinite}
.rank-card-root .stage.play .badge,.rank-card-root .stage.play.t4 .badge,.rank-card-root .stage.play.t5 .badge{animation:spinIn3d 1s .15s cubic-bezier(.2,.8,.3,1) both,tilt3d 4s ease-in-out 1.15s infinite}
.rank-card-root .rm *{animation:none!important}
.rank-card-root .rm .card{animation:cardIn .25s both!important}
.rank-card-root .rm .ring,.rank-card-root .rm .tw,.rank-card-root .rm .orbit,.rank-card-root .rm .halo,.rank-card-root .rm .qorb,.rank-card-root .rm .sheen{display:none!important}
.rank-card-root .rm canvas{display:none}
/* 3D extras */
.rank-card-root .storm{position:absolute;inset:0;pointer-events:none;border-radius:20px;overflow:hidden;z-index:5;animation:boom .6s ease-out both}
.rank-card-root .storm svg{fill:none;stroke-linejoin:round;filter:drop-shadow(0 0 8px #2E8BFF)}
.rank-card-root .speed{position:absolute;left:0;height:2px;opacity:0;pointer-events:none;border-radius:2px;background:linear-gradient(90deg,transparent,#FF8A2B,#FFE066)}
.rank-card-root .speed-x{position:absolute;pointer-events:none}
.rank-card-root .crown{z-index:4;filter:drop-shadow(0 6px 0 #7a4d00) drop-shadow(0 0 14px #ffd24a)}
.rank-card-root .wave{width:120px;height:120px;border-radius:50%;border:3px solid}
.rank-card-root .rays{width:640px;height:640px;opacity:0;background:repeating-conic-gradient(color-mix(in srgb,var(--c) 45%,transparent) 0 8deg,transparent 8deg 24deg);-webkit-mask:radial-gradient(circle,#000 10%,transparent 65%);mask:radial-gradient(circle,#000 10%,transparent 65%)}
.rank-card-root .warp{width:60px;height:2px;margin-top:-1px;transform-origin:0 50%;opacity:0}
.rank-card-root .prism-flash{inset:0;opacity:0;background:radial-gradient(circle at var(--x) var(--y),#fff,#a78bfa66 35%,transparent 70%)}
.rank-card-root .portal{width:640px;height:640px;opacity:0;background:conic-gradient(#ff6b9d,#ffd166,#7bf0a8,#38c0ff,#a78bfa,#ff6b9d);-webkit-mask:repeating-conic-gradient(#000 0 6deg,transparent 6deg 18deg),radial-gradient(circle,#000 8%,transparent 62%);-webkit-mask-composite:source-in;mask:repeating-conic-gradient(#000 0 6deg,transparent 6deg 18deg),radial-gradient(circle,#000 8%,transparent 62%);mask-composite:intersect}
.rank-card-root .loop{filter:drop-shadow(0 0 8px #a78bfa)}
.rank-card-root .edge{border-radius:20px;padding:3px;background:linear-gradient(90deg,#ff6b9d,#ffd166,#7bf0a8,#38c0ff,#a78bfa,#ff6b9d);background-size:300% 100%;animation:grad 3s linear infinite;-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude}
.rank-card-root .scan{left:12%;width:76%;height:3px;opacity:0;background:var(--c);box-shadow:0 0 18px 6px var(--c)}
.rank-card-root .node{width:22px;height:22px;border-radius:6px;background:#0e1b16;border:2px solid var(--c);color:var(--c);font:700 13px/18px sans-serif;text-align:center;box-shadow:0 0 10px var(--c)}
.rank-card-root .stamp{z-index:4;filter:drop-shadow(3px 5px 0 rgba(0,0,0,.6))}
.rank-card-root .code{top:0;color:var(--c);font:12px/15px monospace;opacity:0}
.rank-card-root .net{fill:var(--c);filter:drop-shadow(0 0 5px var(--c))}
.rank-card-root .net .wire{fill:none;stroke:var(--c);stroke-width:1.5;stroke-dasharray:100}
.rank-card-root .net .pkt{fill:#fff}
.rank-card-root .glow{border-radius:50%;background:radial-gradient(circle,var(--c),transparent 65%);mix-blend-mode:screen}
.rank-card-root .orb{border-radius:50%;background:var(--c);box-shadow:0 0 12px 3px var(--c)}
.rank-card-root .link{height:2px;background:var(--c);transform-origin:0 50%;box-shadow:0 0 8px var(--c)}
.rank-card-root .bit{border-radius:5px;border:1.5px solid var(--c);color:var(--c);background:#0d1114;font:700 14px/19px monospace;text-align:center}
.rank-card-root .bit.on{background:var(--c);color:#04181c;box-shadow:0 0 14px var(--c)}
.rank-card-root .px{background:var(--c);box-shadow:2px 2px 0 #4c3a8a}
.rank-card-root .compass{border-radius:50%;border:3px dashed var(--c);color:var(--c);font:700 12px sans-serif}
.rank-card-root .compass b{position:absolute;left:calc(50% - 5px);top:3px}
.rank-card-root .compass b:nth-child(2){left:auto;right:7px;top:calc(50% - 7px)}
.rank-card-root .compass b:nth-child(3){top:auto;bottom:3px}
.rank-card-root .compass b:nth-child(4){left:7px;top:calc(50% - 7px)}
.rank-card-root .compass i{position:absolute;left:calc(50% - 7px);top:-10px;border:7px solid transparent;border-bottom:16px solid #fff;border-top:0}
.rank-card-root .plate{width:10px;height:54px;border-radius:5px;background:var(--c);box-shadow:3px 3px 0 #11655c,0 0 12px var(--c)}
.rank-card-root .dome{border-radius:50%;background:radial-gradient(circle,transparent 50%,color-mix(in srgb,var(--c) 45%,transparent));border:2px solid var(--c)}
.rank-card-root .gyro{border-radius:50%;border:3px solid var(--c);box-shadow:0 0 10px var(--c)}
`;

export function RankUpCard({
  rankKey,
  username,
  avatarUrl,
  unlockedAvatarIds = [],
  nextRankName,
  reducedMotion,
  onChooseAvatar,
  onClose,
}: RankUpCardProps) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const $ = (id: string) => root!.querySelector("#" + id) as HTMLElement | null;

    const rank = getRank(rankKey);
    const curRef = { v: (rank?.position ?? 1) - 1 };
    const cur = curRef.v;

    const stage = $("stage") as HTMLElement;
    const card = $("card") as HTMLElement;
    const cv = $("cv") as HTMLCanvasElement;
    const ctx = cv.getContext("2d")!;

    const rm = reducedMotion ?? (typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)").matches : false);
    let timers: any[] = [];
    const parts: any[] = [];
    let raf = 0;
    let idle: any = null;
    let badgeCtrl: any = null;
    let pointerMove: any = null;
    let pointerLeave: any = null;
    let mounted = true;


    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    const makeAdd = (c: HTMLElement, r: REntry, withVar = true) =>
      (cls: string, css: string, html = "") => {
        const e = document.createElement("div");
        e.className = "speed-x " + cls;
        e.style.cssText = withVar ? css + ";--c:" + r.c : css;
        e.innerHTML = html;
        c.appendChild(e);
        return e;
      };

    function size() {
      const b = stage.getBoundingClientRect();
      const d = window.devicePixelRatio || 1;
      cv.width = b.width * d;
      cv.height = b.height * d;
      ctx.setTransform(d, 0, 0, d, 0, 0);
    }
    function center() {
      const s = stage.getBoundingClientRect();
      const b = ($("badge") as HTMLElement).getBoundingClientRect();
      return [b.left + b.width / 2 - s.left, b.top + b.height / 2 - s.top, s.width, s.height];
    }

    function add(p: any) { if (parts.length < 150) parts.push(p); }
    function burst(n: number, o: any) {
      const [cx, cy] = center();
      const r = R[cur];
      for (let i = 0; i < n; i++) {
        const a = rnd(0, 6.283);
        const s = rnd(o.s0 || 90, o.s1 || 280);
        const col = o.cols ? o.cols[i % o.cols.length] : (i % 3 ? r.c : (i % 3 === 0 ? r.c2 : "#fff"));
        add({ x: cx, y: cy, vx: Math.cos(a) * s, vy: Math.sin(a) * s - (o.up || 60), g: o.g ?? 380, d: o.d ?? 1.2, rot: rnd(0, 6.28), vr: rnd(-8, 8), life: 0, max: rnd(o.l0 || 1.1, o.l1 || 1.9), sz: rnd(o.z0 || 4, o.z1 || 8), shape: o.shape || "rect", col });
      }
    }
    function rise(dur: number, rate: number) {
      const [cx, cy] = center();
      const r = R[cur];
      const t0 = performance.now();
      const iv = setInterval(() => {
        if (performance.now() - t0 > dur) { clearInterval(iv); return; }
        for (let i = 0; i < Math.ceil(rate / 10); i++) add({ x: rnd(cx - 70, cx + 70), y: cy + rnd(40, 150), vx: rnd(-10, 10), vy: rnd(-110, -60), g: -10, d: 0.2, rot: 0, vr: 0, life: 0, max: rnd(1.4, 2.2), sz: rnd(3, 6), shape: "sq", col: i % 3 ? r.c : r.c2 });
      }, 100);
      timers.push(iv);
    }
    function firework(x: number, y: number, cols: string[], n: number) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283 + rnd(-0.1, 0.1);
        const s = rnd(90, 190);
        add({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, g: 120, d: 1.6, rot: 0, vr: 0, life: 0, max: rnd(1, 1.6), sz: rnd(2, 3.6), shape: "dot", col: R[cur].inf ? `hsl(${Math.round(a * 57 + rnd(0, 40))},95%,65%)` : cols[i % cols.length], trail: true });
      }
    }
    function draw(p: any) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - Math.pow(p.life / p.max, 2));
      ctx.fillStyle = p.col;
      ctx.strokeStyle = p.col;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      const s = p.sz;
      switch (p.shape) {
        case "sq": ctx.fillRect(-s / 2, -s / 2, s, s); break;
        case "rect": ctx.fillRect(-s, -s / 2.4, s * 2, s / 1.2); break;
        case "tri": ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s, s); ctx.lineTo(-s, s); ctx.closePath(); ctx.fill(); break;
        case "spark": ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(-s * 1.6, 0); ctx.lineTo(s * 1.6, 0); ctx.stroke(); break;
        case "star": ctx.beginPath(); for (let i = 0; i < 8; i++) { const rr = i % 2 ? s * 0.4 : s * 1.3; const a = i * Math.PI / 4; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } ctx.closePath(); ctx.fill(); break;
        default: ctx.beginPath(); ctx.arc(0, 0, s / 2, 0, 6.283); ctx.fill();
      }
      ctx.restore();
    }
    let last = 0;
    function loop(t: number) {
      const dt = Math.min(0.05, (t - last) / 1000 || 0);
      last = t;
      const w = stage.clientWidth;
      const h = stage.clientHeight;
      ctx.clearRect(0, 0, w, h);
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.life += dt;
        if (p.life >= p.max || p.y > h + 30 || p.y < -40) { parts.splice(i, 1); continue; }
        p.vx *= 1 - p.d * dt;
        p.vy = p.vy * (1 - p.d * dt * 0.4) + p.g * dt;
        if (p.trail) { ctx.save(); ctx.globalAlpha = 0.25 * (1 - p.life / p.max); ctx.fillStyle = p.col; ctx.beginPath(); ctx.arc(p.x - p.vx * 0.03, p.y - p.vy * 0.03, p.sz / 2, 0, 6.283); ctx.fill(); ctx.restore(); }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        draw(p);
      }
      raf = (parts.length || idle) ? requestAnimationFrame(loop) : 0;
    }
    function kick() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); } }
    function at(ms: number, f: () => void) { timers.push(setTimeout(f, ms)); }
    function fwPos(k: number) {
      const w = stage.clientWidth;
      const h = stage.clientHeight;
      return [[w * 0.22, h * 0.2], [w * 0.8, h * 0.26], [w * 0.5, h * 0.1]][k % 3];
    }
    function zig(x1: number, y1: number, x2: number, y2: number, n: number, j: number) {
      const p: number[][] = [[x1, y1]];
      for (let i = 1; i < n; i++) p.push([x1 + (x2 - x1) * i / n + rnd(-j, j), y1 + (y2 - y1) * i / n + rnd(-6, 6)]);
      p.push([x2, y2]);
      return p;
    }
    function strike() {
      const c = card;
      const W = c.offsetWidth;
      const b = ($("badge") as HTMLElement).getBoundingClientRect();
      const cr = c.getBoundingClientRect();
      const tx = b.left + b.width / 2 - cr.left;
      const ty = b.top - cr.top + 10;
      const path = (p: number[][]) => "M" + p.map((a) => a.join(" ")).join("L");
      let d = "";
      [rnd(0.05, 0.3), rnd(0.7, 0.95)].forEach((k) => {
        const m = zig(W * k, 0, tx + rnd(-30, 30), ty + rnd(0, 50), 9, 16);
        d += path(m);
        const s = m[4];
        d += path(zig(s[0], s[1], s[0] + (k < 0.5 ? -55 : 55), s[1] + rnd(40, 70), 5, 10));
      });
      const el = document.createElement("div");
      el.className = "storm";
      el.innerHTML = `<svg width="100%" height="100%"><path d="${d}" stroke="#2E8BFF" stroke-width="7"/><path d="${d}" stroke="#eaf4ff" stroke-width="2"/></svg>`;
      c.appendChild(el);
      c.animate([0, -7, 6, -4, 3, 0].map((x) => ({ translate: x + "px 0" })), { duration: 380, delay: 80 });
      timers.push(setTimeout(() => el.remove(), 600));
    }
    function run() {
      const r = R[cur];
      if (rm) return;
      const ctx = { root: root!, stage, card, r, cur, timers, parts, rnd, at, makeAdd, burst, rise, firework, strike, kick };
      size();
      kick();
      if (r.t === 2) { at(450, () => { burst(40, { shape: r.shape, s0: 120, s1: 320 }); }); at(520, kick); }
      if (r.t === 3) { at(500, () => { burst(22, { shape: "sq", cols: [r.c2, r.c2, "#fff", r.c], s0: 80, s1: 200, z0: 3, z1: 5 }); kick(); }); at(800, () => { rise(2000, 16); kick(); }); }
      runSpecial(ctx);
      runExtra(ctx);
      // extra creative sparkle burst for all ranks except Infinity
      if (r.n !== "Infinity") {
        at(250, () => { burst(12, { shape: "dot", cols: [r.c2, "#fff", r.c], s0: 50, s1: 130, g: 50, up: 25, l0: 0.7, l1: 1.2, z0: 1.5, z1: 3 }); kick(); });
      }
      // per-rank special/extra effects moved to rankCardEffects.ts
      if (r.t === 4) {
        at(400, () => { burst(90, { shape: r.shape, cols: r.shape === "spark" ? [r.c, r.c2, "#fff"] : [r.c, r.c2, "#fff"], s0: 140, s1: 380, l0: 0.9, l1: 1.6 }); kick(); });
        if (!r.q) idle = setInterval(() => { burst(8, { shape: r.shape === "spark" ? "spark" : "star", s0: 30, s1: 90, g: 20, up: 0, l0: 0.8, l1: 1.3, z0: 2, z1: 4, cols: [r.c2, "#fff"] }); kick(); }, 2400);
      }
      if (r.t === 5) {
        const cols = r.fw || [r.c, r.c2, "#fff"];
        at(400, () => { burst(60, { shape: "star", cols, s0: 100, s1: 300, z0: 2.5, z1: 5 }); kick(); });
        [450, 1050, 1650].forEach((m, k) => at(m, () => { const p = fwPos(k); firework(p[0], p[1], cols, 34); kick(); }));
        idle = setInterval(() => { const p = fwPos(Math.floor(rnd(0, 3))); firework(p[0], p[1], cols, 16); kick(); }, 3000);
      }
    }

    function clearAll() {
      ($("badge") as HTMLElement)?.getAnimations?.().forEach((a: any) => { if (!a.animationName) a.cancel(); });
      root!.querySelectorAll(".storm,.speed,.speed-x").forEach((e) => e.remove());
      timers.forEach((t) => { clearTimeout(t); clearInterval(t); });
      timers = [];
      if (idle) { clearInterval(idle); idle = null; }
      parts.length = 0;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      ctx?.clearRect?.(0, 0, cv.width, cv.height);
    }
    function play() {
      clearAll();
      stage.classList.remove("play");
      void stage.offsetWidth;
      if (rm) stage.classList.add("rm"); else stage.classList.remove("rm");
      stage.classList.add("play");
      const r = R[cur];
      if (badgeCtrl?.available) {
        void badgeCtrl.set({ n: r.n, c: r.c, t: r.t }, r.t, rm);
      }
      run();
    }
    function render() {
      const r = R[cur];
      stage.style.setProperty("--accent", r.c);
      stage.style.setProperty("--accent2", r.c2);
      stage.className = "stage t" + r.t + (rm ? " rm" : "");
      const iconEl = $("icon") as HTMLElement;
      if (iconEl) iconEl.innerHTML = svgIcon(r.ic);
      const hp = $("hexp") as any;
      if (hp) { hp.setAttribute("fill", r.inf ? "rgba(255,255,255,.06)" : `color-mix(in srgb, ${r.c} 14%, #101410)`); hp.setAttribute("stroke", r.inf ? "url(#infg)" : r.c); }
      ($("badge") as HTMLElement)?.classList.toggle("inf", !!r.inf);
      const rn = $("rname") as HTMLElement;
      if (rn) rn.innerHTML = Array.from({ length: 12 }, (_, i) => `<span class="d" aria-hidden="true" style="--x:${(12 - i) * 0.7}px;--z:${-(12 - i) * 1.4}px;--m:${30 + i * 3}%;">${r.n}</span>`).join("") + `<span class="f">${r.n}</span>`;
      const bd = $("badge") as HTMLElement;
      bd?.querySelectorAll(".slab").forEach((e) => e.remove());
      bd?.insertAdjacentHTML("afterbegin", Array.from({ length: 10 }, (_, i) => `<svg class="slab" viewBox="0 0 112 112" style="--x:${(10 - i) * 1.1}px;--z:${-(10 - i) * 1.8}px;--m:${28 + i * 4}%"><polygon points="56,4 104,30 104,82 56,108 8,82 8,30" strokeLinejoin="round"/></svg>`).join(""));
      rn?.classList.toggle("inf", !!r.inf);
      const rsub = $("rsub") as HTMLElement;
      if (rsub) rsub.innerHTML = `You reached level ${cur + 1} of 13` + (cur === 12 ? "<small>The highest rank in Square</small>" : `<small>${r.n} unlocked</small>`);
      const un = root!.querySelector(".who .un") as HTMLElement | null;
      if (un) un.style.color = r.inf ? "#ffd166" : r.c;
      const u = $("unlock") as HTMLElement;
      const showUnlock = r.gold || unlockedAvatarIds.length > 0;
      if (u) u.style.display = showUnlock ? "block" : "none";
      if (showUnlock) {
        const thumbs = $("thumbs") as HTMLElement;
        if (thumbs) {
          if (unlockedAvatarIds.length > 0) thumbs.innerHTML = unlockedAvatarIds.slice(0, 4).map(() => `<span>${helm(r.c, 18, 18)}</span>`).join("");
          else thumbs.innerHTML = ["#FFC83D", "#FF8A2B", "#FFB02E", "#FF9F1C"].map((c) => `<span>${helm(c, 18, 18)}</span>`).join("");
        }
      }
      const nxName = nextRankName !== undefined ? nextRankName : (R[cur + 1]?.n ?? null);
      const nextEl = $("next") as HTMLElement;
      if (nextEl) {
        if (nxName) nextEl.innerHTML = `<div class="t"><span>Next rank</span><b style="font-family:'Kaushan Script';font-weight:400;font-size:15px;color:${R[cur + 1]?.c ?? r.c}">${nxName}</b></div><div class="bar"><i></i></div>`;
        else nextEl.innerHTML = `<div class="t"><span>Progress</span><b>Complete</b></div><div class="bar"><i style="width:100%"></i></div>`;
      }
      const b1 = $("b1") as HTMLButtonElement;
      if (b1) b1.textContent = r.gold ? "Choose avatar" : "Continue";
      const b2 = $("b2") as HTMLElement;
      if (b2) b2.style.display = r.gold ? "block" : "none";
      // twinkles
      const tw = $("tws") as HTMLElement;
      if (tw) {
        tw.innerHTML = "";
        const pos = [[8, 26], [150, 18], [18, 112], [146, 104], [78, 2]];
        if (r.t === 1) pos.forEach((p, i) => {
          const s = document.createElement("span");
          s.className = "tw";
          s.style.left = p[0] + "px";
          s.style.top = p[1] + "px";
          s.style.animationDelay = 0.4 + i * 0.28 + "s";
          s.innerHTML = r.tw === "bits" ? (i % 2 ? "0" : "1") : `<svg viewBox="0 0 24 24"><path d="M12 0c.6 6.5 5.5 11.4 12 12-6.5.6-11.4 5.5-12 12-.6-6.5-5.5-11.4-12-12C6.5 11.4 11.4 6.5 12 0z"/></svg>`;
          tw.appendChild(s);
        });
      }
      // orbit shards
      const o = $("orbit") as HTMLElement;
      if (o) {
        o.innerHTML = "";
        if (r.t === 3) for (let i = 0; i < 6; i++) {
          const a = i * 60;
          const d = document.createElement("i");
          d.style.transform = `rotate(${a}deg) translateY(-74px)`;
          d.innerHTML = `<svg viewBox="0 0 14 14"><polygon points="7,1 12.5,4 12.5,10 7,13 1.5,10 1.5,4" fill="${i % 2 ? r.c2 : r.c}" fill-opacity=".85" stroke="${r.c}" stroke-width="1"/></svg>`;
          o.appendChild(d);
        }
      }
      const q = $("qorb") as HTMLElement;
      if (q) {
        q.innerHTML = "";
        if (r.n === "Overclock") {
          const arc = (a: number, b: number, col: string, w: number) => `<circle r="76" fill="none" stroke="${col}" stroke-width="${w}" pathLength="360" stroke-dasharray="${b - a} ${360 - b + a}" stroke-dashoffset="${-a}" transform="rotate(135)"/>`;
          q.innerHTML = `<svg width="1" height="1" style="overflow:visible">${arc(0, 210, r.c, 5)}${arc(214, 270, "#ff3b30", 8)}${Array.from({ length: 10 }, (_, i) => `<line x1="64" x2="70" stroke="${r.c2}" stroke-width="2" transform="rotate(${135 + i * 30})"/>`).join("")}<g class="needle"><path d="M48 -3L82 0L48 3Z" fill="#fff"/></g></svg>`;
        }
      }
      // halo
      const h = $("halo") as HTMLElement;
      if (h) {
        h.innerHTML = "";
        if (r.t === 5) {
          h.innerHTML = `<svg width="1" height="1" style="overflow:visible"><circle r="76" fill="none" stroke="${r.inf ? "url(#infg)" : r.c2}" stroke-opacity=".55" stroke-width="1.4" stroke-dasharray="3 9"/>${[0, 90, 180, 270].map((a) => `<polygon transform="rotate(${a}) translate(0,-76)" points="0,-4 4,0 0,4 -4,0" fill="${r.inf ? "#fff" : r.c2}"/>`).join("")}</svg>`;
          h.style.display = "block";
        } else {
          h.style.display = "none";
        }
      }
      // spec not needed
      // chips not needed
    }

    // initial username
    const unEl = root!.querySelector(".who .un") as HTMLElement | null;
    if (unEl) unEl.textContent = username.startsWith("#") ? username : `#${username}`;

    // wire buttons
    const b1 = $("b1") as HTMLButtonElement | null;
    const b2 = $("b2") as HTMLButtonElement | null;
    if (b1) b1.onclick = () => {
      const r = R[cur];
      if (r.gold && onChooseAvatar) {
        onChooseAvatar();
        onClose();
      } else {
        onClose();
      }
    };
    if (b2) b2.onclick = () => onClose();

    // reduced motion toggle not needed

    // start
    ($("rmSw") as HTMLElement)?.classList.toggle("on", rm);
    render();
    play();

    // 3D badge (lazy-loaded)
    (async () => {
      if (!mounted) return;
      try {
        const mod = await import("./RankBadge3D");
        const canvas = $("gl") as HTMLCanvasElement | null;
        if (!canvas) return;
        if (!mounted) { /* noop */ }
        badgeCtrl = mod.initBadge(canvas, "/ranks/");
        if (!mounted) { try { badgeCtrl?.dispose?.(); } catch {} badgeCtrl = null; return; }
        const r = R[cur];
        await badgeCtrl.set({ n: r.n, c: r.c, t: r.t }, r.t, rm);
        if (!badgeCtrl.available) {
          const fb = $("badgeFallback") as HTMLElement | null;
          if (fb) fb.style.display = "block";
          canvas.style.display = "none";
        }
        if (!rm && typeof window.matchMedia === "function" && window.matchMedia("(pointer: fine)").matches) {
          const stageEl = stage;
          pointerMove = (e: PointerEvent) => {
            if (!badgeCtrl) return;
            const b = stageEl.getBoundingClientRect();
            badgeCtrl.pointer(((e.clientX - b.left) / b.width - 0.5) * 2, ((e.clientY - b.top) / b.height - 0.5) * 2);
          };
          pointerLeave = () => badgeCtrl?.pointer(0, 0);
          stageEl.addEventListener("pointermove", pointerMove);
          stageEl.addEventListener("pointerleave", pointerLeave);
        }
      } catch {
        const fb = $("badgeFallback") as HTMLElement | null;
        if (fb) fb.style.display = "block";
        const canvas = $("gl") as HTMLElement | null;
        if (canvas) canvas.style.display = "none";
      }
    })();

    // resize
    const onResize = () => { if (!rm) size(); };
    window.addEventListener("resize", onResize);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);

    return () => {
      mounted = false;
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKey);
      if (pointerMove) stage.removeEventListener("pointermove", pointerMove);
      if (pointerLeave) stage.removeEventListener("pointerleave", pointerLeave);
      try { badgeCtrl?.dispose?.(); } catch { /* ignore */ }
      badgeCtrl = null;
      clearAll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rankKey, username, nextRankName, reducedMotion]);

  const rank = getRank(rankKey);

  return (
    <OverlayPortal>
      <div
        ref={rootRef}
        className="rank-card-root fixed inset-0 z-[100]"
        role="dialog"
        aria-modal="true"
        aria-label="Rank up"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <style>{CSS}</style>
        <div className="stage" id="stage">
          <canvas id="cv"></canvas>
          <div className="card" id="card">
            <div className="sheen"></div>
            <div className="badgeWrap">
              <div className="ring r1"></div>
              <div className="ring r2"></div>
              <div className="ring r3"></div>
              <div className="halo" id="halo"></div>
              <div className="orbit" id="orbit"></div>
              <div className="qorb" id="qorb"></div>
              <div className="badge" id="badge">
                <canvas id="gl" width="150" height="150"></canvas>
                <img id="badgeFallback" className="badgeFallback" src={`/ranks/${rankKey.toLowerCase()}.webp`} alt="" style={{ display: "none" }} />
                <div className="shine"></div>
              </div>
              <div id="tws"></div>
            </div>
            <div className="rank" id="rname">Validator</div>
            <div className="sub" id="rsub"></div>
            <div className="who">
              <span className="av" id="av">
                {avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={avatarUrl} alt="" style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover" }} />
                ) : (
                  <span dangerouslySetInnerHTML={{ __html: helm(rank?.color ?? "#38C0FF", 18, 18) }} />
                )}
              </span>
              <span className="un">{username.startsWith("#") ? username : `#${username}`}</span>
            </div>
            <div className="unlock" id="unlock" style={{ display: "none" }}>
              <div className="t">New avatars unlocked</div>
              <div className="thumbs" id="thumbs"></div>
            </div>
            <div className="next" id="next"></div>
            <div className="btns">
              <button type="button" className="btn blue" id="b1">Continue</button>
              <button type="button" className="btn quiet" id="b2" style={{ display: "none" }}>Continue</button>
            </div>
          </div>
        </div>
      </div>
    </OverlayPortal>
  );
}

export function tierForRank(rankKey: string): number {
  const rank = getRank(rankKey);
  const TIER_BY_POSITION: Record<number, number> = {};
  for (let p = 1; p <= 13; p++) {
    if (p <= 4) TIER_BY_POSITION[p] = 1;
    else if (p <= 6) TIER_BY_POSITION[p] = 2;
    else if (p <= 9) TIER_BY_POSITION[p] = 3;
    else if (p <= 12) TIER_BY_POSITION[p] = 4;
    else TIER_BY_POSITION[p] = 5;
  }
  return TIER_BY_POSITION[rank?.position ?? 1] ?? 1;
}
