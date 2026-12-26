/*
 * Copyright (c) 2026 Joe Abley
 *
 * Permission to use, copy, modify, and distribute this software for any
 * purpose with or without fee is hereby granted, provided that the above
 * copyright notice and this permission notice appear in all copies.
 *
 * THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
 * WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
 * MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
 * ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
 * WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
 * ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
 * OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
 *
 * Where any part of this software is not protected by copyright, the
 * author claims no rights in it, and anyone may use, copy, modify and
 * distribute it for any purpose without restriction. The disclaimer
 * above applies to it too.
 */

/*
 * The site's one stylesheet, which is in every page. As a file of its own it
 * could come from the old Worker just after a deploy, to go with a page from
 * the new one, and a phone did show that (Joe, 25 December 2026).
 */

export const STYLE = `:root { --ink: #22323f; --dim: #526472; --line: #d9e1e7;
  --navy: #1f4866; --rule: #7c8d9a; --pale: #f1f5f8; --warn: #8a2c14;
  --amber: #fdf5e6;
  color-scheme: light }
* { box-sizing: border-box }
body { margin: 0 auto; max-width: 1168px; padding: 0 24px 48px;
  font: 16px/1.5 system-ui, sans-serif; color: var(--ink); background: #fff }
a { color: var(--navy) }
a:hover { color: #b8381c }
h1, h2, p { margin: 0 }
h2 { font-size: 22px; line-height: 1.3 }
section { margin-top: 48px }
.dim, .sub { color: var(--dim) }
.sub { margin: 4px 0 16px; max-width: 72ch }
.warn { color: var(--warn) }
header { display: flex; flex-wrap: wrap; align-items: flex-end;
  justify-content: space-between; gap: 12px 32px; padding-top: 24px;
  border-bottom: 3px solid #5f7a3d }
.brand { display: flex; align-items: flex-end; gap: 20px; min-width: 0 }
.brand img { display: block; flex: none }
.brand div { padding-bottom: 20px; min-width: 0 }
.front .brand { flex: 1 1 460px }
.front h1 { font-size: 44px; line-height: 1.1; letter-spacing: -0.02em }
.front .brand p { margin-top: 4px; font-size: 18px; color: var(--dim) }
.brand a { font-size: 24px; font-weight: 700; color: var(--ink);
  text-decoration: none }
form { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 8px;
  padding-bottom: 20px }
label { display: flex; flex-direction: column; gap: 4px; font-size: 14px;
  color: var(--dim) }
input, button { font: inherit; height: 44px; border-radius: 6px }
input { width: 180px; padding: 0 12px; font-size: 18px; color: var(--ink);
  border: 1px solid var(--rule); background: #fff }
button { padding: 0 20px; border: 0; font-weight: 600; color: #fff;
  background: var(--navy); cursor: pointer }
.filter { gap: 8px 16px }
.filter [name=name] { width: 140px }
.filter fieldset { display: flex; flex-wrap: wrap; gap: 0 20px; margin: 0;
  padding: 0; border: 0 }
.filter legend { padding: 0; font-size: 14px; color: var(--dim) }
.filter fieldset label { flex-direction: row; align-items: center; gap: 8px;
  min-height: 44px; font-size: 16px; color: var(--ink); cursor: pointer }
.filter [type=checkbox] { width: 20px; height: 20px; margin: 0; padding: 0;
  accent-color: var(--navy) }
.filter > .button { height: 44px; margin: 0; padding: 0 20px; line-height: 44px }
.title { display: flex; flex-wrap: wrap; align-items: baseline;
  justify-content: space-between; gap: 8px 32px; margin-top: 40px }
.title h1 { font-size: clamp(36px, 9vw, 72px); line-height: 1;
  letter-spacing: -0.03em; overflow-wrap: anywhere }
.title h1.small { font-size: clamp(28px, 6vw, 40px); line-height: 1.1;
  letter-spacing: -0.02em }
.title p { font-size: 18px; color: var(--dim); max-width: 60ch }
.pair { display: flex; flex-wrap: wrap; align-items: baseline;
  justify-content: space-between; gap: 4px 24px }
/* Relative, so that words out of sight in it do not widen the page. */
.wide { position: relative; overflow-x: auto }
table { border-collapse: separate; border-spacing: 0; width: 100% }
.grid { table-layout: fixed }
.grid th { font-weight: 400; padding: 0 4px 8px 0; text-align: center;
  vertical-align: bottom; line-height: 1.3 }
.name { width: 37% }
.broad .name { width: 20% }
.grid .corner, .grid tbody th { text-align: left; padding-right: 12px }
.grid .corner { font-size: 14px; color: var(--dim) }
.over { font-size: 14px }
.grid .over { font-weight: 600; color: var(--dim); border-bottom: 1px solid
  var(--line); border-right: 4px solid #fff }
.broad .over, .dots .over th, .grid .warn { white-space: nowrap }
.grid thead .denied, .grid .denied th[colspan], .dots .over .denied { color: #7a4706 }
.broad thead th { font-size: 14px; overflow-wrap: anywhere }
.after { margin: 12px 0 0 }
.amber { display: inline-block; width: 14px; height: 14px; margin-right: 8px;
  border-radius: 3px; vertical-align: -2px; background: #eec27a;
  forced-color-adjust: none }
.grid tbody th { vertical-align: middle; padding-bottom: 4px }
.grid tbody th[colspan] { padding: 20px 0 8px; font-size: 14px;
  font-weight: 600; color: var(--dim) }
.grid tbody:first-of-type th[colspan] { padding-top: 4px }
.grid td { padding: 0 4px 4px 0 }
.grid strong, .no { font-size: 20px; font-variant-numeric: tabular-nums }
.grid a { text-decoration: none; color: inherit }
.grid a:hover { text-decoration: underline }
.alg { display: flex; align-items: center; gap: 12px; min-height: 48px }
.alg strong { min-width: 42px }
.alg span { font-size: 15px; min-width: 0; overflow-wrap: anywhere }
.alg small, .grid thead small { display: block; font-size: 13px;
  color: var(--dim) }
.alg small .warn, .grid thead small .warn { color: var(--warn) }
.broad .alg span { font-size: 14px }
.broad .alg small { font-size: 12px }
.broad thead tr small { font-size: 11px; margin: 0 -4px;
  letter-spacing: -0.02em }
.cell { display: flex; flex-direction: column; align-items: center;
  justify-content: center; min-height: 48px; border-radius: 4px;
  font-size: 18px; font-weight: 600; line-height: 1.25; text-align: center;
  font-variant-numeric: tabular-nums }
.cell small { font-size: 14px; font-weight: 400 }
.none { border: 1px dashed #b4c1cb; font-size: 14px; font-weight: 400;
  color: var(--dim) }
.s1 { background: #e6eef4 } .s2 { background: #c9dbe8 }
.s3 { background: #a3c1d6 } .s4 { background: #7ba5c1 }
.grid a.s5, .grid a.s6 { color: #fff }
.s5 { background: #3f6f92 } .s6 { background: var(--navy) }
.grid a.old { background: #c9dbe8 }
.grid a.denied { color: var(--ink) }
.denied.s1 { background: #fbecd0 } .denied.s2 { background: #f5d9a4 }
.denied.s3, .denied.s6 { background: #eec27a } .denied.s4 { background: #e3a84b }
.denied.s5 { background: #d8942c }
.grid a.denied.old { background: #fbecd0 }
.lines th, .lines td { padding: 10px 12px 10px 0; text-align: left;
  font-weight: 400; vertical-align: top; border-bottom: 1px solid var(--line) }
.lines thead th { padding: 0 12px 8px 0; font-size: 14px; color: var(--dim);
  vertical-align: bottom; border-bottom-color: var(--rule) }
.lines tbody th { font-weight: 600 }
.lines tbody tr:last-child > * { border-bottom: 0 }
.lines .num { text-align: right; font-variant-numeric: tabular-nums }
.dots { table-layout: fixed }
.dots col { width: 27px }
.dots .d { width: 38px }
.dots .d.bare { width: 27px }
.dots .name { width: 112px }
.dots .size { width: 105px }
.dots th, .dots td { padding: 0 2px; height: 44px; text-align: center;
  vertical-align: middle }
.dots thead th { height: auto; padding: 0; font-weight: 600;
  scroll-margin: 160px 24px 0 }
.dots thead .over > * { padding: 0 0 4px 6px; border-bottom: 0; text-align: left }
.dots .over th { background: #fff }
.dots .over .denied { background: var(--amber) }
.dots .over td:first-child { position: sticky; left: 0; z-index: 1;
  background: #fff }
.dots thead a { display: flex; align-items: flex-end; justify-content: center;
  position: relative; min-height: 44px; padding: 0 1px 14px; line-height: 1.2; font-size: 13px; color: inherit;
  text-decoration: none }
.dots thead th:nth-child(1) a { justify-content: flex-start }
.dots thead th:nth-child(2) a { justify-content: flex-end }
.dots thead a:hover { text-decoration: underline }
.dots thead [aria-sort] { color: var(--ink) }
.dots thead [aria-sort] a::after { content: "▾"; position: absolute;
  bottom: -3px; line-height: 1 }
.dots thead [aria-sort="ascending"] a::after { content: "▴" }
.dots .n, .dots th:nth-child(2) { padding-right: 12px; text-align: right;
  font-variant-numeric: tabular-nums }
nav { display: flex; align-items: center; justify-content: center;
  flex-wrap: wrap; gap: 0 8px; margin-top: 8px }
.invite { padding: 24px; border-radius: 6px; background: #eff4e8 }
.invite p { margin-top: 12px; max-width: 72ch }
.said { padding: 24px; border-radius: 6px; background: var(--pale) }
.said h3 { margin: 20px 0 8px; font-size: 16px; line-height: 1.3 }
.said .lab { margin: 10px 0 6px; font-size: 14px; color: var(--dim) }
.said .src { max-width: 72ch; color: var(--dim) }
.chips { display: flex; flex-wrap: wrap; gap: 8px; margin: 0; padding: 0;
  list-style: none }
.chips li { display: flex; align-items: center; gap: 8px; padding: 8px 12px;
  border: 1px solid var(--line); border-radius: 6px; background: #fff;
  font-size: 15px; line-height: 1.2 }
.chips a { color: inherit; text-decoration: none }
.chips a:hover { text-decoration: underline }
.chips u { width: 14px; height: 14px }
.chips .no, .chips .un { background: none; color: var(--dim) }
.chips .no strong { text-decoration: line-through }
.chips .un { border-style: dashed; border-color: var(--rule) }
blockquote { margin: 12px 0 0; padding-left: 16px; max-width: 68ch;
  border-left: 3px solid var(--rule); overflow-wrap: anywhere }
blockquote p + p { margin-top: 4px; color: var(--dim) }
.button { display: inline-block; margin-right: 12px; padding: 10px 20px; border-radius: 6px;
  font-weight: 600; color: #fff; background: var(--navy);
  text-decoration: none }
.button:hover { color: #fff; text-decoration: underline }
nav a, nav span { padding: 10px 8px }
nav span { color: var(--rule) }
nav p { padding: 0 8px; font-variant-numeric: tabular-nums }
.dots tr:not(.over) th:first-child { text-align: left; font-size: 17px;
  overflow-wrap: anywhere; position: sticky; left: 0; z-index: 1;
  background: #fff }
.dots thead th:first-child { font-size: 14px; font-weight: 400 }
.dots .d { background: var(--pale) }
.dots .pq { background: #eff4e8 }
.dots col.denied { background: var(--amber) }
.dots col.d.denied { background: #fbecd0 }
.dots .denied i, .key .denied i { background: #c47a12 }
.dots .denied u, .dots .denied s { border-color: #c47a12 }
.dash, .gap, .dots i, .dots b, .key i, .key b { display: inline-block;
  vertical-align: middle; overflow: hidden; text-indent: 100vw;
  white-space: nowrap; forced-color-adjust: none }
.dots i, .key i { width: 14px; height: 14px; border-radius: 50%;
  background: var(--navy) }
.dash, .dots b, .key b { width: 8px; height: 2px; background: var(--rule) }
.dots u, .dots s, .key u, .key s, .chips u { display: inline-block;
  position: relative; vertical-align: middle; width: 20px; height: 20px;
  border: 2px solid var(--navy); border-radius: 50%; background: #fff;
  overflow: hidden; text-indent: 100vw; white-space: nowrap;
  forced-color-adjust: none }
.dots u i, .key u i, .dots s i, .key s i { position: absolute; inset: 3px;
  width: 10px; height: 10px }
.dots s, .key s { border-color: var(--rule);
  background: linear-gradient(135deg, #fff 45%, var(--rule) 45% 55%, #fff 55%) }
.dots s i, .key s i { inset: 4px; width: 8px; height: 8px }
.gap { width: 100%; height: 14px; border-radius: 3px;
  background: repeating-linear-gradient(135deg, #c9d3da 0 2px,
    transparent 2px 6px) }
.key { display: flex; flex-wrap: wrap; gap: 4px 20px; margin-top: 12px;
  font-size: 14px; color: var(--dim) }
.key span { display: flex; align-items: center; gap: 6px }
.key .gap { width: 28px }
.folds { border-top: 1px solid var(--line) }
details { border-bottom: 1px solid var(--line) }
summary { cursor: pointer; padding: 12px 0; font-weight: 600 }
details > p, .prose p { padding-bottom: 16px; max-width: 68ch;
  color: var(--dim) }
details > h3 { margin: 8px 0 4px; font-size: 16px; line-height: 1.3 }
details > .wide { padding-bottom: 16px }
.prose h2 { margin: 24px 0 4px }
pre { overflow-x: auto; margin: 12px 0; padding: 12px 16px; border-radius: 6px;
  background: var(--pale); font-size: 14px }
.notice { margin-top: 24px; padding: 12px 16px; border-left: 3px solid
  var(--warn); background: var(--pale); max-width: 76ch }
footer { margin-top: 24px; font-size: 14px; color: var(--dim) }
footer p { margin-top: 12px; max-width: 76ch }
.brief { display: none }
@media (max-width: 600px) {
  body { padding: 0 16px 32px }
  .front h1 { font-size: 34px }
  .front .brand p { font-size: 16px }
  /* The words are the taller here, so the gull starts where they do. */
  .front .brand { align-items: flex-start }
  .front .brand img { width: 96px; height: 96px; margin-top: 6px }
  .alg { flex-direction: column; align-items: flex-start;
    justify-content: center; gap: 0 }
  .alg span { font-size: 13px; line-height: 1.2 }
  .brief { display: inline }
  .dots .name { width: 112px }
  .dots col { width: 40px }
  .dots .d { width: 56px }
  .dots .d.bare { width: 40px }
  .broad { min-width: 640px }
  .broad .name { width: 128px }
  .broad tbody th:not([colspan]), .broad .corner { position: sticky; left: 0;
    z-index: 1; background: #fff }
  nav p { order: -1; flex-basis: 100%; text-align: center }
  /* Out of sight, but still read aloud. */
  .full { position: absolute; width: 1px; height: 1px; overflow: hidden;
    clip-path: inset(50%) }
  .alg small, .grid thead small { display: none }
  .grid thead th { font-size: 13px }
  .cell { font-size: 16px }
  .cell small { font-size: 13px }
}
`;

// Its hash, by which the Content-Security-Policy allows it and no other. The
// value is kept and not the promise, which a Worker's other requests may not
// wait for.
let hash = "";
export async function styleHash(): Promise<string> {
	if (hash === "") {
		const digest = await crypto.subtle.digest("SHA-256",
		    new TextEncoder().encode(STYLE));
		hash = `sha256-${btoa(String.fromCharCode(
		    ...new Uint8Array(digest)))}`;
	}
	return hash;
}
