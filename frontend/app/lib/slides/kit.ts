/**
 * The look of the slides. `BASE` holds for all of them: the canvas, the letters
 * and colours of rOOm (those of the page around, light or dark), and the
 * settings that move. `.kit` and the classes that go with it (`body`, `panel`,
 * `note`, `ctl`, `pill`, `code`…) are for the pages that bring no style.
 */

const BASE = `
:host{display:block;position:relative;overflow:hidden;contain:strict}
*,*::before,*::after{box-sizing:border-box}
.canvas{position:absolute!important;left:0!important;top:0!important;width:1280px!important;height:720px!important;overflow:hidden!important;transform-origin:0 0!important;contain:strict}
.slide{
  --bg:var(--ds-bg,#fff);--page:var(--ds-bg-page,#f4f5f7);--elev:var(--ds-bg-elevated,#eceef2);--acc:var(--ds-bg-accented,#dcdfe6);
  --text:var(--ds-text,#0d0d0f);--muted:var(--ds-text-muted,#656b78);--dim:var(--ds-text-dimmed,#9399a5);--line:var(--ds-border,#e5e7eb);
  --primary:var(--ds-primary,#155dfc);--primary-ink:var(--ds-primary-ink,#1447e6);--success:var(--ds-success,#059669);--success-ink:var(--ds-success-ink,#047857);
  --warning:var(--ds-warning,#d97706);--warning-ink:var(--ds-warning-ink,#92400e);--error:var(--ds-error,#dc2626);--error-ink:var(--ds-error-ink,#b91c1c);
  --leds:#fde4cf;--sensors:#d7f2e3;--motors:#dcebfb;--displays:#e8eaf0;--robotics:#e6e0fa;--sound:#fef3c7;--lime:#e6f4c4;--teal:#cdf1f0;--pink:#fbe0f1;--rose:#fdd9d9;--ink:#0d0d0f;
  width:1280px;height:720px;margin:0;position:relative;background:var(--bg);color:var(--text);
  font-family:"Plus Jakarta Sans",ui-sans-serif,system-ui,sans-serif;font-size:26px;line-height:1.4;text-align:left;-webkit-font-smoothing:antialiased;
}
img{max-width:100%}
svg text{font-family:"Plus Jakarta Sans",ui-sans-serif,system-ui,sans-serif}
button,input{font:inherit;color:inherit}
button{cursor:pointer;border:0;background:none;padding:0}
:focus-visible{outline:4px solid color-mix(in srgb,var(--primary) 55%,transparent);outline-offset:3px}
[data-step]{transition:opacity .4s,transform .4s}
[data-off]{opacity:0!important;visibility:hidden!important;pointer-events:none!important}
[data-hide]{display:none!important}
input[type=range]{appearance:none;-webkit-appearance:none;width:100%;height:34px;margin:0;background:none;cursor:pointer;display:block;--p:50%;touch-action:none}
input[type=range]::-webkit-slider-runnable-track{height:12px;border-radius:9px;background:linear-gradient(90deg,var(--primary) var(--p),var(--acc) var(--p))}
input[type=range]::-moz-range-track{height:12px;border-radius:9px;background:linear-gradient(90deg,var(--primary) var(--p),var(--acc) var(--p))}
input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:34px;height:34px;margin-top:-11px;border-radius:50%;background:#fff;border:8px solid var(--primary);box-shadow:0 2px 8px rgb(13 13 15/.2)}
input[type=range]::-moz-range-thumb{width:18px;height:18px;border-radius:50%;background:#fff;border:8px solid var(--primary)}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
`;

const KIT = `
h1,h2,h3,p,ul,ol,figure,pre,blockquote,dl,dd{margin:0}
.kit{width:1280px;height:720px;padding:52px 60px;display:flex;flex-direction:column;gap:30px}
.kit h1{font-size:76px;line-height:1.05;font-weight:800;letter-spacing:-.035em;text-wrap:balance}
.kit h2{font-size:46px;line-height:1.12;font-weight:800;letter-spacing:-.03em;text-wrap:balance}
.kit h3{font-size:31px;line-height:1.2;font-weight:700;letter-spacing:-.015em}
.kit h1+p,.kit h2+p{color:var(--muted);margin-top:-16px;max-width:54ch;text-wrap:pretty}
.kit ul,.kit ol{padding-left:1.1em;display:grid;gap:14px}
.kit li::marker{color:var(--primary);font-weight:700}
.kit table{border-collapse:collapse;width:100%}
.kit th{text-align:left;font-size:22px;color:var(--muted);font-weight:600;padding:10px 16px}
.kit td{padding:16px;border-top:2px solid var(--line);font-variant-numeric:tabular-nums}
.kit code{font-family:ui-monospace,"SF Mono",Menlo,monospace;font-size:.92em}
.kit img{border-radius:28px}
.kit.cover{justify-content:center;gap:34px}
.body{flex:1;min-height:0;display:grid;gap:36px;grid-template-columns:1fr 1fr}
.body.wide{grid-template-columns:1.45fr 1fr}.body.one{grid-template-columns:1fr}.body.three{grid-template-columns:1fr 1fr 1fr}
.col{display:flex;flex-direction:column;justify-content:center;gap:28px;min-width:0;min-height:0}
.panel{border-radius:36px;background:var(--elev);position:relative;overflow:hidden;display:grid;place-items:center;min-height:0;min-width:0}
.panel>svg{width:100%;height:100%;display:block}
.leds,.sensors,.motors,.displays,.robotics,.sound,.lime,.teal,.pink,.rose{color:var(--ink)}
.leds{background:var(--leds)}.sensors{background:var(--sensors)}.motors{background:var(--motors)}.displays{background:var(--displays)}.robotics{background:var(--robotics)}
.sound{background:var(--sound)}.lime{background:var(--lime)}.teal{background:var(--teal)}.pink{background:var(--pink)}.rose{background:var(--rose)}
.big{font-size:68px;font-weight:800;letter-spacing:-.04em;line-height:1;font-variant-numeric:tabular-nums}
.big small{font-size:.5em;font-weight:700;letter-spacing:-.01em}
.muted{color:var(--muted)}
.formula{font-size:84px;font-weight:800;letter-spacing:-.03em;line-height:1;white-space:nowrap}
.note{font-size:25px;padding:18px 24px;border-radius:22px;background:var(--elev)}
.note.ok{background:color-mix(in srgb,var(--success) 13%,transparent);color:var(--success-ink)}
.note.ko{background:color-mix(in srgb,var(--error) 11%,transparent);color:var(--error-ink)}
.note.warn{background:color-mix(in srgb,var(--warning) 16%,transparent);color:var(--warning-ink)}
.ctl{display:block}.ctl>span{display:flex;justify-content:space-between;font-weight:600;margin-bottom:12px}
.ctl output{color:var(--primary-ink);font-weight:800;font-variant-numeric:tabular-nums}
.pills{display:flex;flex-wrap:wrap;gap:12px}
.pill{min-height:56px;padding:0 28px;border-radius:99px;background:var(--elev);font-weight:700;font-size:25px;transition:background .15s}
.pill:hover{background:var(--acc)}.pill[aria-pressed=true]{background:var(--primary);color:#fff}
.code{background:#101828;color:#e5e7eb;border-radius:28px;padding:30px 0;font:25px/1.72 ui-monospace,"SF Mono",Menlo,monospace;white-space:pre;overflow:hidden}
.code div{padding:0 34px;border-left:6px solid transparent}.code .hl{background:rgb(43 127 255/.24);border-color:#2b7fff}
.code i{font-style:normal;color:#8ec5ff}.code em{font-style:normal;color:#ffd230}.code s{text-decoration:none;color:#8b95a7}
.panel svg text{font-weight:700}
`;

export const SLIDE_STYLE = BASE + KIT;
