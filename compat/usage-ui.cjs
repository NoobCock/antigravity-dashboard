// Shared local usage views. Values and model labels are inserted as text.
module.exports = function createUsageDashboard({root,language,setMarkup,hostLabel='Antigravity',guideDismissed=false,onDismissGuide,onLanguage,onRefresh,onPricing=null,onRecalibrate=null}) {
  const dialog=document.createElement('dialog');dialog.id='usage-dashboard';
  dialog.style.cssText='width:min(1040px,calc(100vw - 40px));max-width:none;height:min(820px,calc(100dvh - 64px));max-height:none;box-sizing:border-box;overflow:hidden;visibility:visible;pointer-events:auto;padding:0;border:1px solid var(--pulse-border);border-radius:18px;background:var(--pulse-background);color:var(--pulse-foreground);box-shadow:0 18px 48px var(--pulse-shadow)';
  const shell=document.createElement('div'),view=shell.attachShadow({mode:'open'});shell.style.cssText='height:100%;overflow:hidden;';dialog.append(shell);
  const scrim=document.createElement('div');scrim.className='usage-scrim';scrim.hidden=true;
  scrim.style.cssText='position:fixed;inset:0;margin:0;padding:0;border:0;width:100vw;height:100dvh;max-width:none;max-height:none;visibility:visible;background:rgba(0,0,0,0);backdrop-filter:blur(0px);-webkit-backdrop-filter:blur(0px);pointer-events:none;z-index:2147483645';
  const closeGhost=document.createElement('div');closeGhost.className='usage-close-ghost';closeGhost.hidden=true;closeGhost.inert=true;closeGhost.setAttribute('aria-hidden','true');
  closeGhost.style.cssText='position:fixed;inset:auto;margin:0;padding:0;border:1px solid var(--pulse-border);border-radius:18px;visibility:visible;background:var(--pulse-background);color:var(--pulse-foreground);box-shadow:0 18px 48px var(--pulse-shadow);overflow:hidden;pointer-events:none;z-index:2147483646';
  const ghostView=closeGhost.attachShadow({mode:'open'}),ghostStyle=document.createElement('style');ghostView.append(ghostStyle);
  const hasPopover=typeof HTMLElement!=='undefined'&&typeof HTMLElement.prototype.showPopover==='function';
  if(hasPopover){scrim.setAttribute('popover','manual');closeGhost.setAttribute('popover','manual');}
  root.append(scrim,dialog,closeGhost);
  const backdrop=document.createElement('style');backdrop.textContent=`#usage-dashboard::backdrop{background:${hasPopover?'transparent':'#0005'};backdrop-filter:${hasPopover?'none':'blur(12px)'};-webkit-backdrop-filter:${hasPopover?'none':'blur(12px)'}}.usage-scrim[hidden],.usage-close-ghost[hidden]{display:none!important}.usage-scrim::backdrop,.usage-close-ghost::backdrop{background:transparent;pointer-events:none}`;root.append(backdrop);
  const css=document.createElement('style');css.textContent=`
    :host{display:block;color:var(--pulse-foreground);font:13px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI','Microsoft YaHei',sans-serif;font-variant-numeric:tabular-nums}
    *{box-sizing:border-box}button,select{font:inherit;color:inherit}button{cursor:pointer}button,select{border:1px solid var(--pulse-border);background:transparent;border-radius:7px}button{transition:background-color 150ms ease,border-color 150ms ease,color 150ms ease}button:focus-visible,select:focus-visible{outline:2px solid var(--pulse-accent);outline-offset:3px}button[disabled]{opacity:.35;cursor:default}
    .page{padding:28px 32px 24px;max-height:90dvh;overflow-x:hidden;overflow-y:auto;background:var(--pulse-background)}.top{display:flex;justify-content:space-between;gap:20px;align-items:flex-start}.eyebrow{font-size:10px;color:var(--pulse-muted);letter-spacing:1.7px;margin-bottom:7px}h1{font-size:24px;letter-spacing:-.7px;line-height:1.2;margin:0;font-weight:600}.sub{display:none}.actions{display:flex;gap:8px;align-items:center}.actions button{position:relative;isolation:isolate;display:grid;place-items:center;flex:0 0 32px;width:32px;height:32px;padding:0;line-height:1;border-radius:8px;color:var(--pulse-muted)}.actions button::before{content:'';position:absolute;inset:0;border-radius:inherit;background:var(--pulse-hover);opacity:0;transform:scale(.86);transition:transform 200ms cubic-bezier(.22,1,.36,1),opacity 140ms ease;z-index:-1}.actions button:hover{color:var(--pulse-foreground)}.actions button:hover::before{opacity:1;transform:scale(1)}.actions button:active::before{transform:scale(.9);transition-duration:75ms}.actions svg{display:block;width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round;transition:transform 200ms cubic-bezier(.22,1,.36,1)}.actions button:not(:disabled):not([aria-busy=true]):hover svg{transform:scale(1.08)}.actions button:not(:disabled):not([aria-busy=true]):active svg{transform:scale(.9);transition-duration:75ms}.actions button:disabled svg,.actions button[aria-busy=true] svg{transition:none;transform:none}.locale-label{display:block;min-width:16px;height:16px;line-height:16px;text-align:center;font-size:11px}
    .tabs{position:relative;display:flex;gap:22px;border-bottom:1px solid var(--pulse-separator);margin:20px 0 22px}.tabs button{border:0;border-radius:0;background:transparent;color:var(--pulse-muted);padding:0 2px 11px;position:relative;font-weight:500}.tabs button:hover{color:var(--pulse-foreground)}.tabs button[aria-selected=true]{color:var(--pulse-foreground)}.tabs-ink{position:absolute;left:0;bottom:-1px;height:2px;width:0;background:var(--pulse-accent);border-radius:1px;pointer-events:none;opacity:0}.tabs-ink.ready{opacity:1}.tabs-ink.moving{transition:transform 240ms cubic-bezier(.22,1,.36,1),width 240ms cubic-bezier(.22,1,.36,1)}
    .totals{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));border:1px solid var(--pulse-border);border-radius:12px;padding:16px 0;margin-bottom:28px}.metric{padding:0 16px;min-width:0}.metric+.metric{border-left:1px solid var(--pulse-separator)}.metric label{display:block;color:var(--pulse-muted);font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.value{font-size:24px;letter-spacing:-.8px;margin:5px 0 0;font-weight:550;white-space:nowrap}.metric-sub{display:flex;align-items:center;font-size:11px;color:var(--pulse-muted);margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums}.metric-cost{color:var(--pulse-foreground);opacity:.82}.unit{font-size:11px;color:var(--pulse-muted);margin-left:4px;font-weight:400;letter-spacing:0}
    section[hidden]{display:none}.section-head{display:flex;align-items:center;justify-content:space-between;gap:15px;margin:0 0 18px}h2{font-size:14px;font-weight:600;letter-spacing:-.2px;margin:0}.muted{font-size:11px;color:var(--pulse-muted)}.seg{display:flex;padding:3px;background:var(--pulse-hover);border-radius:8px;gap:2px}.seg button{position:relative;isolation:isolate;border:0;padding:4px 12px;border-radius:5px;font-size:11px;color:var(--pulse-muted);background:transparent}.seg button::before{content:'';position:absolute;inset:0;border-radius:inherit;background:var(--pulse-control);opacity:0;transform:scale(.88);transition:transform 190ms cubic-bezier(.22,1,.36,1),opacity 140ms ease;z-index:-1;pointer-events:none}.seg button:hover{color:var(--pulse-foreground)}.seg button:hover::before{opacity:.55;transform:scale(1)}.seg button[aria-pressed=true]{color:var(--pulse-foreground)}.seg button[aria-pressed=true]::before{opacity:1;transform:scale(1);box-shadow:0 1px 3px #0001}.seg button:active::before{transform:scale(.93);transition-duration:75ms}select{padding:4px 8px;font-size:11px;background:var(--pulse-background)}
    .heat-wrap{position:relative;overflow-x:auto;overflow-y:hidden;padding:5px 8px 8px}.calendar{position:relative;min-width:680px}.months{display:grid;margin-left:31px;font-size:10px;color:var(--pulse-muted);margin-bottom:7px}.heat-row{display:flex;gap:9px}.weekdays{display:grid;grid-template-rows:repeat(7,1fr);width:22px;flex:none;font-size:9px;color:var(--pulse-muted)}.heat{display:grid;grid-auto-flow:column;grid-template-rows:repeat(7,1fr);gap:3px;width:100%}.heat button{--cell-op:1;border:0;border-radius:3px;padding:0;min-width:0;aspect-ratio:1;background:var(--pulse-hover);outline-offset:1px}.heat button[data-level="1"],.swatch[data-level="1"]{background:color-mix(in srgb,var(--pulse-accent) 22%,var(--pulse-hover))}.heat button[data-level="2"],.swatch[data-level="2"]{background:color-mix(in srgb,var(--pulse-accent) 45%,var(--pulse-hover))}.heat button[data-level="3"],.swatch[data-level="3"]{background:color-mix(in srgb,var(--pulse-accent) 68%,var(--pulse-hover))}.heat button[data-level="4"],.swatch[data-level="4"]{background:var(--pulse-accent)}.heat button.future{opacity:.25;--cell-op:.25;cursor:default}.heat.week{grid-template-columns:repeat(26,minmax(0,1fr))!important;grid-template-rows:repeat(2,1fr);grid-auto-flow:row}.week button{max-height:28px;aspect-ratio:1}.heat-footer{display:flex;justify-content:space-between;align-items:center;gap:16px;margin:10px 0 27px;font-size:10px;color:var(--pulse-muted)}.scale{display:flex;align-items:center;gap:4px}.swatch{width:11px;height:11px;border-radius:3px;background:var(--pulse-hover)}.selected{padding:16px 18px;border:1px solid var(--pulse-border);border-radius:10px;display:flex;justify-content:space-between;gap:16px;align-items:center}.selected button{border:0;color:var(--pulse-accent);font-size:12px;padding:5px}.selected .title{font-weight:500;margin-bottom:3px}.selected strong{font-weight:550}
    .chart-controls{display:flex;gap:10px;align-items:center}.range{display:flex;align-items:center;gap:10px}.range button{height:26px;width:26px;border:0}.range strong{font-size:12px;font-weight:500;min-width:106px;text-align:center}.legend{display:flex;flex-wrap:wrap;gap:7px;margin:0 0 18px}.legend button{display:flex;align-items:center;gap:7px;padding:5px 9px;border-radius:6px;font-size:11px;border-color:transparent;background:var(--pulse-hover)}.legend button[aria-pressed=false]{opacity:.35}.dot{width:8px;height:8px;border-radius:2px;display:inline-block;flex:none;background:var(--model-color)}
    .chart-wrap{overflow-x:auto;overflow-y:hidden;border-bottom:1px solid var(--pulse-separator);padding-bottom:17px;margin-bottom:18px}.chart{height:246px;display:flex;gap:10px;min-width:650px}.axis{width:42px;flex:none;position:relative;font-size:9px;color:var(--pulse-muted)}.axis span{position:absolute;right:0;transform:translateY(50%)}.plot{position:relative;flex:1;display:flex;align-items:stretch;gap:6px;padding:0 1px}.grid-line{position:absolute;left:0;right:0;border-top:1px solid var(--pulse-separator);pointer-events:none}.bar-column{position:relative;flex:1;min-width:0;display:flex;align-items:flex-end;border:0;border-radius:4px;background:transparent;padding:0;margin-bottom:19px}.bar-column:hover{background:var(--pulse-hover)}.stack{display:flex;flex-direction:column-reverse;width:100%;gap:1px;pointer-events:none;border-radius:3px 3px 0 0;overflow:hidden}.bar-segment{width:100%;background:var(--model-color);min-height:1px}.x-label{position:absolute;top:calc(100% + 5px);left:50%;transform:translateX(-50%);font-size:9px;color:var(--pulse-muted);white-space:nowrap}.empty-bar{height:2px;width:100%;background:var(--pulse-track);border-radius:2px}.chart-empty{position:absolute;left:0;right:0;top:40%;text-align:center;color:var(--pulse-muted);font-size:12px;pointer-events:none}.table-wrap{overflow:auto}.table{width:100%;border-collapse:collapse;text-align:right;font-size:11px;white-space:nowrap}.table th{font-weight:400;color:var(--pulse-muted);padding:8px 12px;border-bottom:1px solid var(--pulse-separator)}.table td{padding:12px;border-bottom:1px solid var(--pulse-separator)}.table th:first-child,.table td:first-child{text-align:left;padding-left:0}.table td:first-child span{margin-right:7px}.table tr:last-child td{border-bottom:0}.footer{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-top:20px;font-size:10px;color:var(--pulse-muted)}.alert{color:var(--pulse-warning);margin-top:12px;font-size:11px}.tip{position:fixed;z-index:20;max-width:280px;padding:12px 14px;border:1px solid var(--pulse-border);border-radius:9px;background:var(--pulse-menu);box-shadow:0 8px 30px var(--pulse-shadow);color:var(--pulse-foreground);font-size:11px;pointer-events:none}.tip[hidden]{display:none}.tip .tip-title{font-size:10px;color:var(--pulse-muted);margin-bottom:5px}.tip strong{font-size:16px;font-weight:550}.tip-model{display:flex;align-items:center;justify-content:space-between;gap:24px;margin-top:5px}.tip-model .dot{margin-right:6px}
    @media(max-width:780px){.metric{padding:0 12px}.value{font-size:21px}}@media(max-width:650px){.page{padding:20px 18px}.totals{grid-template-columns:repeat(2,minmax(0,1fr));gap:15px 0}.metric{padding:0 16px}.metric:nth-child(odd){border-left:0}.value{font-size:23px}.section-head{align-items:flex-start;flex-wrap:wrap}.chart-controls{width:100%;justify-content:space-between}.footer{align-items:flex-start;flex-direction:column;gap:5px}.selected{align-items:flex-start}.chart{gap:8px}}@media(prefers-reduced-motion:reduce){button{transition:none}button:active{transform:none}}
  `;view.append(css);
  css.textContent+=' .months span{white-space:nowrap}.chart-wrap{padding-top:9px}';
  css.textContent+=`
    :host{height:100%}.page{height:100%;max-height:none;display:flex;flex-direction:column;scrollbar-gutter:stable}.page>*{flex:none}.footer{margin-top:auto;padding-top:20px}
    .year-picker{position:relative;flex:none}.year-trigger{display:flex;align-items:center;justify-content:space-between;gap:14px;min-width:76px;height:30px;padding:0 10px;background:var(--pulse-control);color:var(--pulse-foreground);font-size:11px;border-radius:8px}.year-trigger:hover,.year-trigger[aria-expanded=true]{background:var(--pulse-hover)}.year-chevron{width:12px;height:12px;fill:none;stroke:var(--pulse-muted);stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round;transition:transform 160ms cubic-bezier(.23,1,.32,1)}.year-trigger[aria-expanded=true] .year-chevron{transform:rotate(180deg)}
    .year-menu{position:fixed;inset:auto;margin:0;padding:5px;width:112px;max-height:232px;overflow-y:auto;border:1px solid var(--pulse-border);border-radius:10px;background:var(--pulse-menu);color:var(--pulse-foreground);box-shadow:0 8px 26px var(--pulse-shadow);transform-origin:top right;opacity:1;transform:scale(1);transition:opacity 140ms ease,transform 160ms cubic-bezier(.23,1,.32,1)}.year-menu::backdrop{background:transparent;pointer-events:none}.year-option{width:100%;border:0;border-radius:6px;padding:7px 9px;display:flex;align-items:center;justify-content:space-between;gap:18px;font-size:12px;text-align:left;background:transparent;color:var(--pulse-foreground);font-variant-numeric:tabular-nums}.year-option:hover,.year-option:focus-visible{background:var(--pulse-hover)}.year-option[aria-selected=true]{background:color-mix(in srgb,var(--pulse-accent) 12%,var(--pulse-menu))}.year-check{color:var(--pulse-accent);width:12px;height:12px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;opacity:0}.year-option[aria-selected=true] .year-check{opacity:1}
    @starting-style{.year-menu:popover-open{opacity:0;transform:scale(.97)}}@media(prefers-reduced-motion:reduce){.year-menu,.year-chevron{transition:none}}
  `;
  css.textContent+=`
    .bar-column:hover{background:transparent}.bar-column:active{transform:none}.stack{width:var(--bar-width,62%);max-width:var(--bar-max-width,30px);margin-inline:auto;gap:0;border-radius:var(--bar-radius,4px) var(--bar-radius,4px) 0 0;overflow:hidden}.bar-segment{display:block;flex:none;min-height:0;border-radius:0;pointer-events:auto;background:var(--model-color);transition:opacity 140ms ease}.plot[data-highlight] .bar-segment:not([data-highlight=true]){opacity:.24}.empty-bar{height:1px;opacity:.35}.grid-line{border-top-style:solid;opacity:.45}.grid-line:first-child{opacity:.85}.legend{gap:4px 18px;margin-bottom:22px}.legend button{background:transparent;padding:3px 0;border:0;border-radius:3px;color:var(--pulse-muted);gap:7px}.legend button:hover,.legend button[aria-pressed=true]{color:var(--pulse-foreground)}.legend button[aria-pressed=false]{opacity:.4;text-decoration:line-through}.legend .dot{width:7px;height:7px;border-radius:50%}.chart{gap:16px;min-width:var(--chart-min-width,650px)}.plot{gap:var(--plot-gap,5px)}.axis,.x-label{font-size:10px}.chart-summary{font-size:11px;color:var(--pulse-muted);margin-top:5px}.chart-summary strong{color:var(--pulse-foreground);font-weight:500}.chart-wrap{padding-top:6px}.table .dot{border-radius:50%}
    .tip-model{padding:3px 0}.tip-model.dimmed{opacity:.5}.tip-model.active{font-weight:600}.tip-cost{font-size:10px;color:var(--pulse-foreground);opacity:.78;margin-left:7px}.model-share{font-size:10px;color:var(--pulse-muted);margin-left:7px}.usage-waiting{display:grid;place-items:center;min-height:260px;color:var(--pulse-muted);font-size:12px}.usage-waiting[hidden]{display:none}
    .merge-toggle{height:28px;padding:0 10px;border:1px solid var(--pulse-border);border-radius:7px;background:transparent;color:var(--pulse-muted);font-size:11px;white-space:nowrap}.merge-toggle:hover{background:var(--pulse-hover);color:var(--pulse-foreground)}.merge-toggle[aria-pressed=true]{background:var(--pulse-hover);color:var(--pulse-foreground);border-color:color-mix(in srgb,var(--pulse-accent) 45%,var(--pulse-border))}.merge-toggle[hidden]{display:none}.variant-tag{display:inline-block;margin-left:6px;padding:1px 5px;border-radius:4px;font-size:9px;background:var(--pulse-hover);color:var(--pulse-muted);vertical-align:middle}
    .model-parent{cursor:pointer}.model-parent:hover td{background:var(--pulse-hover)}.fold-caret{display:inline-block;width:12px;margin-right:4px;color:var(--pulse-muted);font-size:9px;text-align:center;transition:transform 220ms cubic-bezier(.32,.72,0,1),color 160ms ease}.model-parent[data-expanded=true] .fold-caret{transform:rotate(90deg);color:var(--pulse-foreground)}.fold-spacer{display:inline-block;width:12px;margin-right:4px}
    .model-tier-row td{background:color-mix(in srgb,var(--pulse-hover) 42%,transparent);color:var(--pulse-muted);font-size:10.5px;padding-top:0;padding-bottom:0;border-bottom:0;box-shadow:inset 0 -1px 0 var(--pulse-separator)}.model-tier-row:last-child td{box-shadow:none}.model-tier-row td:first-child{padding-left:26px}.tier-pill{display:inline-block;padding:1px 6px;border-radius:4px;font-size:10px;background:var(--pulse-hover);color:var(--pulse-foreground)}
    .fold-cell{overflow:hidden;will-change:height,opacity}.fold-content{padding:8px 0;will-change:transform}
    .custom-bar{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin:0 0 16px;padding:10px 12px;border:1px solid var(--pulse-border);border-radius:10px;background:var(--pulse-control)}.custom-bar[hidden]{display:none}
    .custom-dates{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.custom-date{height:28px;padding:0 8px;border:1px solid var(--pulse-border);border-radius:6px;background:var(--pulse-background);color:var(--pulse-foreground);color-scheme:var(--pulse-scheme);font:inherit;font-size:11px}.custom-date:focus-visible{outline:2px solid var(--pulse-accent);outline-offset:2px}.date-sep{color:var(--pulse-muted);font-size:11px}
    .custom-presets{display:flex;align-items:center;gap:4px;flex-wrap:wrap}.custom-presets button{border:1px solid transparent;padding:4px 9px;border-radius:6px;font-size:11px;color:var(--pulse-muted);background:transparent}.custom-presets button:hover{color:var(--pulse-foreground);background:var(--pulse-hover)}.custom-presets button[aria-pressed=true]{background:var(--pulse-hover);color:var(--pulse-foreground);border-color:var(--pulse-border)}
    .table tfoot td{border-top:1px solid var(--pulse-border);border-bottom:0;font-weight:600;color:var(--pulse-foreground);padding-top:11px}
    .est-windows{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin-bottom:18px}.est-card{padding:16px 18px;border:1px solid var(--pulse-border);border-radius:12px;background:var(--pulse-control);display:flex;flex-direction:column;gap:10px}
    .est-card-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}.est-card-title{font-size:13px;font-weight:600}.est-card-meta{display:flex;align-items:center;gap:6px}.est-badge{position:relative;overflow:hidden;font-size:10px;padding:2px 8px;border-radius:99px;background:var(--pulse-hover);color:var(--pulse-muted);white-space:nowrap;transition:color 180ms ease,background-color 180ms ease}.est-badge.high{color:var(--pulse-success)}.est-badge.low{color:var(--pulse-warning)}
    .est-primary{position:relative;display:flex;align-items:baseline;flex-wrap:wrap;min-height:29px;font-size:25px;font-weight:600;letter-spacing:-.7px;line-height:29px;font-variant-numeric:tabular-nums}.est-primary .unit{display:inline-flex;align-items:baseline;font-size:11px;line-height:16px;font-weight:400;color:var(--pulse-muted);margin-left:5px;letter-spacing:0}.est-sub{position:relative;font-size:11px;color:var(--pulse-muted);line-height:16px;min-height:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;align-items:center}
    .meta-row{display:inline-flex;align-items:center;flex-wrap:wrap;gap:4px 0}.meta-item{position:relative;display:inline-flex;align-items:center;min-width:0}.meta-item+.meta-item{margin-left:8px;padding-left:8px;border-left:1px solid var(--pulse-separator)}.row-sep{display:inline-block;width:1px;height:9px;background:var(--pulse-separator);margin:0 7px;vertical-align:middle}.mix-chip{display:inline-block;padding:1px 6px;border-radius:99px;background:var(--pulse-hover);font-size:10px;color:var(--pulse-muted);white-space:nowrap}
    .est-rows{display:flex;flex-direction:column;gap:0;padding-top:10px;border-top:1px solid var(--pulse-separator);font-size:11px;line-height:16px}.est-rows>.est-row+.est-row,.est-rows>.est-opt-wrap+.est-row{margin-top:6px}.est-row{display:flex;justify-content:space-between;align-items:baseline;gap:12px;min-height:16px}.est-row>.est-row-k{position:relative;color:var(--pulse-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.est-row>.est-row-v{position:relative;display:inline-flex;align-items:baseline;justify-content:flex-end;text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap;flex:none}.est-row-reset>.est-row-k{color:var(--pulse-label);font-weight:500}.est-row-reset>.est-row-v{color:var(--pulse-foreground);font-weight:600}.est-row-muted>.est-row-v{color:var(--pulse-muted);font-weight:400}
    .est-opt-wrap{overflow:hidden;will-change:height,opacity}.est-opt-wrap[hidden]{display:none}.est-opt-wrap>.est-row{padding-top:6px}
    .est-odo-line{display:inline-flex;align-items:center;height:var(--odo-h,16px);line-height:var(--odo-h,16px);vertical-align:bottom;font-variant-numeric:tabular-nums}
    .est-odo-txt{display:inline-block;height:var(--odo-h,16px);line-height:var(--odo-h,16px);white-space:pre}
    .est-odo-num{position:relative;display:inline-flex;align-items:center;justify-content:flex-end;height:var(--odo-h,16px);line-height:var(--odo-h,16px);overflow:hidden;will-change:width}
    .est-odo-live{display:inline-block;height:var(--odo-h,16px);line-height:var(--odo-h,16px);white-space:pre;will-change:transform,opacity,filter}
    .est-odo-ghost{position:absolute;right:0;top:0;height:var(--odo-h,16px);line-height:var(--odo-h,16px);white-space:pre;pointer-events:none;font-style:normal;will-change:transform,opacity,filter}
    .est-odo-ghost::before{content:attr(data-ghost)}
    .est-odo-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
    .est-slide-live{display:inline-flex;align-items:baseline;min-width:0;will-change:transform,opacity}
    .est-slide-ghost{position:absolute;left:0;top:0;right:0;pointer-events:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-style:normal;will-change:transform,opacity}
    .est-slide-ghost.align-right{left:auto;right:0;text-align:right}
    .est-slide-ghost::before{content:attr(data-ghost)}
    .est-model-row td{transition:background-color 160ms ease}
    .est-sim{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;padding:11px 14px;margin-bottom:16px;border:1px solid var(--pulse-border);border-radius:10px;background:var(--pulse-background);user-select:none;-webkit-user-select:none}.est-sim-controls{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.est-slider-wrap{display:flex;align-items:center;gap:8px;font-size:11px;flex:none;user-select:none;-webkit-user-select:none}.est-slider{width:118px;margin:0;accent-color:var(--pulse-accent);cursor:pointer;touch-action:none}#est-cache-value{display:inline-block;min-width:34px;text-align:right;font-variant-numeric:tabular-nums}.page.dragging-slider{user-select:none;-webkit-user-select:none}
    .est-basis{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;min-height:46px;padding:8px 14px;margin-bottom:14px;border:1px solid var(--pulse-border);border-radius:10px;background:var(--pulse-background);user-select:none;-webkit-user-select:none}.est-basis-group{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}.est-model-select{height:28px;min-width:158px;max-width:230px;padding:0 8px;border:1px solid var(--pulse-border);border-radius:7px;background:var(--pulse-control);color:var(--pulse-foreground);color-scheme:var(--pulse-scheme);font-size:11px}.est-model-select[hidden]{display:none}.est-mix-hint{display:inline-flex;align-items:center;gap:5px;flex-wrap:wrap;max-width:280px}.est-mix-hint[hidden]{display:none}
    .est-recal-btn{height:28px;padding:0 10px;border:1px solid var(--pulse-border);border-radius:7px;background:var(--pulse-control);color:var(--pulse-foreground);font-size:11px;white-space:nowrap}.est-recal-btn:hover:not([disabled]){background:var(--pulse-hover)}.est-recal-btn[aria-expanded=true]{border-color:var(--pulse-accent);color:var(--pulse-accent)}.est-recal-btn[hidden]{display:none}
    .est-recal-confirm{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin:0 0 14px;padding:11px 14px;border:1px solid var(--pulse-accent);border-radius:10px;background:var(--pulse-control);font-size:11.5px;line-height:1.5}.est-recal-confirm[hidden]{display:none}.est-recal-copy{flex:1 1 280px;min-width:0;color:var(--pulse-foreground)}.est-recal-actions{display:flex;align-items:center;gap:8px;flex:none}.est-recal-actions button{height:28px;padding:0 12px;border-radius:7px;font-size:11px;background:var(--pulse-background)}.est-recal-actions button:hover:not([disabled]){background:var(--pulse-hover)}.est-recal-actions button.primary{background:var(--pulse-accent);border-color:var(--pulse-accent);color:#fff}.est-recal-actions button.primary:hover:not([disabled]){filter:brightness(1.06)}
    .est-pricing-bar{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin:0 0 12px;font-size:11px;color:var(--pulse-muted)}.est-pricing-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.est-pricing-actions button{padding:4px 10px;border:1px solid var(--pulse-border);border-radius:7px;background:var(--pulse-control);color:var(--pulse-foreground);font-size:11px}.est-pricing-actions button:hover:not([disabled]){background:var(--pulse-hover)}.est-pricing-msg{font-size:11px}.est-pricing-msg.err{color:var(--pulse-warning)}
    .est-price-editor{margin:0 0 14px;padding:12px 14px;border:1px solid var(--pulse-accent);border-radius:10px;background:var(--pulse-control);display:grid;gap:10px}.est-price-editor[hidden]{display:none}.est-editor-head{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:12px;font-weight:600}.est-editor-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.est-editor-field{display:grid;gap:4px;font-size:10px;color:var(--pulse-muted)}.est-editor-field input{height:28px;padding:0 8px;border:1px solid var(--pulse-border);border-radius:6px;background:var(--pulse-background);color:var(--pulse-foreground);font:inherit;font-size:11px;font-variant-numeric:tabular-nums}.est-editor-field input:focus-visible{outline:2px solid var(--pulse-accent);outline-offset:2px}.est-editor-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px}.est-editor-actions button{padding:5px 12px;border-radius:7px;font-size:11px;background:var(--pulse-background)}.est-editor-actions button.primary{background:var(--pulse-accent);border-color:var(--pulse-accent);color:#fff}
    .est-price-cell{display:inline-flex;align-items:center;justify-content:flex-end;gap:6px}.est-src-tag{display:inline-block;padding:1px 5px;border-radius:4px;font-size:9px;background:var(--pulse-hover);color:var(--pulse-muted)}.est-src-tag.live{color:var(--pulse-success)}.est-src-tag.custom{color:var(--pulse-warning)}.est-edit-btn{border:1px solid var(--pulse-border);border-radius:5px;padding:1px 6px;font-size:10px;color:var(--pulse-muted);background:transparent}.est-edit-btn:hover{background:var(--pulse-hover);color:var(--pulse-foreground)}
    .est-model-row{cursor:pointer}.est-model-row:hover td{background:var(--pulse-hover)}.est-model-row[data-selected=true] td{background:color-mix(in srgb,var(--pulse-accent) 10%,transparent)}
    .est-active-tag{display:inline-block;margin-left:6px;padding:1px 6px;border-radius:99px;font-size:9px;font-weight:500;background:color-mix(in srgb,var(--pulse-accent) 18%,transparent);color:var(--pulse-accent);vertical-align:middle}
    .est-note{display:none}.est-empty{padding:34px 20px;text-align:center;border:1px dashed var(--pulse-border);border-radius:12px;color:var(--pulse-muted);font-size:12px}.est-empty[hidden]{display:none}
    @keyframes usage-bar-reveal{0%{transform:scaleY(1);opacity:1}85%{opacity:1}100%{transform:scaleY(0);opacity:0}}
    @keyframes usage-cell-in{0%{transform:scale(.54);opacity:0}100%{transform:scale(1);opacity:var(--cell-op,1)}}
    @keyframes usage-fade-in{0%{opacity:0}100%{opacity:1}}
    @keyframes usage-proj-bar{0%{clip-path:inset(0 100% 0 0 round 99px)}100%{clip-path:inset(0 0% 0 0 round 99px)}}
    .stack{position:relative}
    .plot.is-animating .stack::after{content:'';position:absolute;inset:0;background:var(--pulse-background);transform-origin:top center;pointer-events:none;animation:usage-bar-reveal 320ms cubic-bezier(.22,1,.36,1) var(--d,0ms) both}
    .plot.is-animating .x-label,.axis.is-animating span,.months.is-animating span,.weekdays.is-animating span{animation:usage-fade-in 220ms ease var(--d,0ms) both}
    .heat.is-animating button{will-change:transform,opacity;animation:usage-cell-in 320ms cubic-bezier(.22,1,.36,1) var(--d,0ms) both}
    .plot.is-morphing .bar-column{opacity:0}
    .heat.is-morphing button{opacity:0}
    .chart-motion-stage,.proj-motion-stage{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:4}
    .heat-motion-stage{position:absolute;top:0;left:0;right:0;overflow-x:hidden;overflow-y:visible;pointer-events:none;z-index:4}
    .heat-ripple-stage{position:absolute;inset:-5px -8px -8px -8px;overflow:hidden;pointer-events:none;z-index:5}
    .chart-motion-stage .motion-stack{position:absolute;display:flex;flex-direction:column-reverse;gap:0;overflow:hidden;will-change:transform,opacity}
    .chart-motion-stage .motion-label{position:absolute;font-size:10px;color:var(--pulse-muted);white-space:nowrap;transform-origin:center top;will-change:transform,opacity}
    .heat-motion-stage .motion-tile{position:absolute;border-radius:3px;will-change:transform,opacity}
    .heat button{position:relative;z-index:0;box-shadow:inset 0 0 0 0px transparent,0 0 0px transparent;transition:transform 380ms cubic-bezier(.22,1,.36,1) 50ms,filter 520ms ease-out 70ms,box-shadow 520ms ease-out 70ms}
    .heat button:not(:disabled):hover{transform:scale(1.22);filter:brightness(1.28);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--pulse-accent) 60%,transparent),0 0 9px color-mix(in srgb,var(--pulse-accent) 36%,transparent);z-index:3;transition:transform 90ms cubic-bezier(.22,1,.36,1),filter 90ms ease-out,box-shadow 90ms ease-out}
    .heat.week button:not(:disabled):hover{transform:scale(1.13)}
    .heat button[data-selected="true"]{box-shadow:0 0 0 1.5px var(--pulse-background),0 0 0 3px var(--pulse-accent);z-index:2}
    .heat button[data-selected="true"]:hover{box-shadow:0 0 0 1.5px var(--pulse-background),0 0 0 3px var(--pulse-accent),0 0 10px color-mix(in srgb,var(--pulse-accent) 42%,transparent);z-index:3}
    .heat-ripple-ring{position:absolute;border-radius:50%;pointer-events:none;z-index:5;border:1.5px solid color-mix(in srgb,var(--pulse-accent) 75%,transparent);background:radial-gradient(circle,color-mix(in srgb,var(--pulse-accent) 22%,transparent) 0%,transparent 70%);will-change:transform,opacity}
    .tip{max-width:min(340px,calc(100vw - 32px));overflow:hidden;will-change:transform,opacity,width,height}.tip-inner{width:max-content;max-width:min(310px,calc(100vw - 62px));will-change:opacity}.tip-model>span:last-child{white-space:nowrap;flex:none}
    .selected{flex-direction:column;align-items:stretch;gap:0}.selected-head{display:flex;justify-content:space-between;gap:16px;align-items:center}
    .selected-projects-wrap{overflow:hidden}.selected-projects-wrap[hidden]{display:none}
    .selected-projects{border-top:1px solid var(--pulse-separator);margin-top:13px;padding:11px 0 4px;display:flex;flex-direction:column;gap:4px}
    .sel-proj-head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:5px;font-size:10.5px;color:var(--pulse-muted)}
    .sel-proj-row{display:grid;grid-template-columns:minmax(120px,1.35fr) minmax(80px,1fr) auto;align-items:center;gap:12px;padding:5px 6px;margin:0 -6px;border-radius:6px;font-size:11.5px;transition:background-color 140ms ease}.sel-proj-row:hover{background:var(--pulse-hover)}
    .sel-proj-label{display:flex;align-items:center;gap:7px;min-width:0}.sel-proj-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}.sel-proj-name.unassigned{color:var(--pulse-muted);font-weight:400}
    .sel-proj-bar-hit{display:flex;align-items:center;padding:7px 0;margin:-7px 0;cursor:default}.sel-proj-bar-track{height:6px;width:100%;border-radius:99px;background:var(--pulse-track);overflow:hidden;transition:transform 150ms cubic-bezier(.22,1,.36,1),filter 150ms ease}.sel-proj-bar-hit:hover .sel-proj-bar-track{transform:scaleY(1.33);filter:brightness(1.12)}.sel-proj-bar-fill{display:flex;align-items:stretch;height:100%;min-width:3px;border-radius:99px;overflow:hidden;transform-origin:left center}
    .proj-seg{display:block;height:100%;min-width:2px;flex:0 1 auto;background:var(--model-color,var(--pulse-accent));transition:opacity 140ms ease}.sel-proj-bar-fill[data-highlight] .proj-seg:not([data-highlight="true"]),.proj-bar-fill[data-highlight] .proj-seg:not([data-highlight="true"]){opacity:.28}
    .proj-icon{display:inline-flex;align-items:center;justify-content:center;width:13px;height:13px;flex:none;color:var(--pulse-muted);opacity:.82}.proj-icon.unassigned{opacity:.58}.proj-icon svg{width:13px;height:13px;fill:none;stroke:currentColor;stroke-width:1.45;stroke-linecap:round;stroke-linejoin:round;display:block}
    .sel-proj-stats{display:flex;align-items:baseline;justify-content:flex-end;gap:10px;white-space:nowrap;font-variant-numeric:tabular-nums;font-size:11px}.sel-proj-share{color:var(--pulse-muted);min-width:38px;text-align:right}.sel-proj-tok{font-weight:550;color:var(--pulse-foreground);min-width:46px;text-align:right}.sel-proj-req{color:var(--pulse-muted);font-size:10.5px;min-width:40px;text-align:right}.sel-proj-cost{color:var(--pulse-muted);font-size:10.5px;min-width:52px;text-align:right}
    #heat-sub{min-height:16.5px;line-height:16.5px}
    #proj-table-wrap{position:relative}
    .proj-motion-stage .motion-proj-row{position:absolute;left:0;right:0;pointer-events:none;background:var(--pulse-background);will-change:transform,opacity}
    .proj-name-wrap{display:flex;flex-direction:column;gap:5px;min-width:170px;max-width:300px}.proj-name-line{display:flex;align-items:center;gap:6px;min-width:0}.proj-table td:first-child .proj-name-line span,.proj-table td:first-child .proj-model-name span{margin-right:0}.proj-table td:first-child .variant-tag{margin-left:2px}.proj-name-text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}.proj-name-text.unassigned{color:var(--pulse-muted);font-weight:400}.proj-bar-hit{display:flex;align-items:center;padding:5px 0;margin:-5px 0 -5px 18px;max-width:210px;width:100%}.proj-table[data-expandable=false] .proj-bar-hit{margin-left:0}.proj-bar-track{height:5px;width:100%;border-radius:99px;background:var(--pulse-track);overflow:hidden;transition:transform 150ms cubic-bezier(.22,1,.36,1),filter 150ms ease}.proj-bar-hit:hover .proj-bar-track{transform:scaleY(1.35);filter:brightness(1.12)}.proj-bar-fill{display:flex;align-items:stretch;height:100%;min-width:3px;border-radius:99px;overflow:hidden;transform-origin:left center}.proj-table.is-animating .proj-bar-fill{animation:usage-proj-bar 300ms cubic-bezier(.22,1,.36,1) var(--d,0ms) both}.proj-table.is-animating tr{animation:usage-fade-in 220ms ease var(--d,0ms) both}.proj-model-row td{background:color-mix(in srgb,var(--pulse-hover) 42%,transparent);color:var(--pulse-muted);font-size:10.5px;padding-top:0;padding-bottom:0;border-bottom:0;box-shadow:inset 0 -1px 0 var(--pulse-separator)}.proj-model-row:last-child td{box-shadow:none}.proj-model-row td:first-child{padding-left:28px}.proj-model-name{display:inline-flex;align-items:center;gap:7px}
    @media(max-width:650px){.est-windows{grid-template-columns:1fr}.est-editor-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.proj-name-wrap{min-width:130px;max-width:200px}.selected-head{align-items:flex-start}.sel-proj-row{grid-template-columns:minmax(90px,1fr) minmax(56px,.7fr) auto;gap:8px}.sel-proj-req{display:none}}
    @media(prefers-reduced-motion:reduce){.tabs-ink.moving,.heat button,.sel-proj-bar-track,.proj-bar-track,.fold-caret{transition:none}.heat button:not(:disabled):hover,.sel-proj-bar-hit:hover .sel-proj-bar-track,.proj-bar-hit:hover .proj-bar-track{transform:none}.plot.is-animating .stack::after{display:none;animation:none}.plot.is-animating .x-label,.axis.is-animating span,.months.is-animating span,.weekdays.is-animating span,.heat.is-animating button,.proj-table.is-animating .proj-bar-fill,.proj-table.is-animating tr{animation:none}}
  `;
  const page=document.createElement('div');page.className='page';
  const smearSvg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  smearSvg.setAttribute('width','0');smearSvg.setAttribute('height','0');smearSvg.setAttribute('aria-hidden','true');
  smearSvg.style.cssText='position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
  setMarkup(smearSvg,'<defs><filter id="est-smear-soft" x="-15%" y="-35%" width="130%" height="170%"><feGaussianBlur in="SourceGraphic" stdDeviation="0 0.85"/></filter></defs>');
  view.append(smearSvg);
  setMarkup(page,`<header class="top"><div><div class="eyebrow">ANTIGRAVITY DASHBOARD</div><h1 id="title"></h1><div class="sub" hidden><span id="subtitle"></span></div></div><div class="actions"><button id="locale" type="button" aria-label="Language"><span id="locale-label" class="locale-label">中</span></button><button id="refresh" type="button" aria-label="Refresh"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13 7a5 5 0 1 0-1.3 4.4M13 3v4H9"/></svg></button><button id="close" type="button" aria-label="Close"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8"/></svg></button></div></header><nav class="tabs" role="tablist"><button id="overview-tab" role="tab" aria-controls="overview"></button><button id="details-tab" role="tab" aria-controls="details"></button><button id="projects-tab" role="tab" aria-controls="projects"></button><button id="estimate-tab" role="tab" aria-controls="estimate"></button><i class="tabs-ink" id="tabs-ink" aria-hidden="true"></i></nav><div class="totals" id="totals"></div><section id="usage-waiting" class="usage-waiting" role="status" hidden></section><section id="overview" role="tabpanel"><div class="section-head"><div><h2 id="activity-title"></h2><div class="muted" id="heat-sub"></div></div><div class="chart-controls"><div class="seg" id="heat-controls"><button data-heat="day"></button><button data-heat="week"></button></div><div class="year-picker"><button id="year" type="button" class="year-trigger" aria-label="Year" aria-haspopup="listbox" aria-controls="year-menu" aria-expanded="false"><span id="year-label"></span><svg class="year-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg></button><div id="year-menu" class="year-menu" role="listbox" aria-label="Year" popover="manual"></div></div></div></div><div class="heat-wrap" id="heat-wrap"><div class="calendar"><div class="months" id="months"></div><div class="heat-row"><div class="weekdays" id="weekdays"></div><div class="heat" id="heat"></div></div></div></div><div class="heat-footer"><span id="heat-summary"></span><div class="scale"><span id="less"></span><i class="swatch"></i><i class="swatch" data-level="1"></i><i class="swatch" data-level="2"></i><i class="swatch" data-level="3"></i><i class="swatch" data-level="4"></i><span id="more"></span></div></div><div class="selected" id="selection-card"><div class="selected-head"><div><div class="title" id="selection-title"></div><span class="muted" id="selection-value"></span></div><button id="selection-details"></button></div><div class="selected-projects-wrap" id="selection-projects-wrap" hidden><div class="selected-projects" id="selection-projects"></div></div></div></section><section id="details" role="tabpanel" hidden><div class="section-head"><h2 id="detail-title"></h2><div class="chart-controls"><div class="range"><button id="previous" aria-label="Previous">‹</button><strong id="range-label"></strong><button id="next" aria-label="Next">›</button></div><div class="seg" id="period-controls"><button data-period="day"></button><button data-period="week"></button><button data-period="month"></button><button data-period="custom"></button></div></div></div><div class="custom-bar" id="custom-bar" hidden><div class="custom-dates" id="custom-dates"></div><div class="custom-presets" id="custom-presets"><button type="button" data-preset="7"></button><button type="button" data-preset="14"></button><button type="button" data-preset="30"></button><button type="button" data-preset="90"></button><button type="button" data-preset="all"></button></div></div><div class="legend" id="legend"></div><div class="chart-wrap"><div class="chart"><div class="axis" id="axis"></div><div class="plot" id="plot"></div></div></div><div class="table-wrap" id="details-table-wrap"><table class="table" id="details-table"><thead><tr id="table-head"></tr></thead><tbody id="table-body"></tbody></table></div></section><section id="projects" role="tabpanel" hidden><div class="section-head"><div><h2 id="proj-title"></h2><div class="muted" id="proj-sub"></div></div><div class="seg" id="proj-period-controls"><button type="button" data-proj-period="today"></button><button type="button" data-proj-period="week"></button><button type="button" data-proj-period="month"></button><button type="button" data-proj-period="all"></button></div></div><div class="est-empty" id="proj-empty" hidden></div><div class="table-wrap" id="proj-table-wrap"><table class="table proj-table" id="proj-table"><thead><tr id="proj-table-head"></tr></thead><tbody id="proj-table-body"></tbody><tfoot id="proj-table-foot"></tfoot></table></div></section><section id="estimate" role="tabpanel" hidden><div class="section-head"><div><h2 id="est-title"></h2><div class="muted" id="est-sub"></div></div><div class="seg" id="est-groups"></div></div><div class="est-empty" id="est-empty" hidden></div><div id="est-content"><div class="est-basis" id="est-basis"><div class="est-basis-group"><span class="muted" id="est-basis-label"></span><div class="est-basis-group" id="est-basis-controls"></div></div><div class="est-basis-group"><span class="muted" id="est-cal-label"></span><div class="est-basis-group" id="est-cal-controls"></div></div></div><div class="est-windows" id="est-windows"></div><div class="est-sim" id="est-sim"><span class="muted" id="est-sim-label"></span><div class="est-sim-controls" id="est-sim-controls"></div></div><div class="est-pricing-bar" id="est-pricing-bar"><span id="est-pricing-status"></span><div class="est-pricing-actions" id="est-pricing-actions"></div></div><div class="est-price-editor" id="est-price-editor" hidden></div><div class="table-wrap"><table class="table"><thead><tr id="est-table-head"></tr></thead><tbody id="est-table-body"></tbody></table></div><p class="est-note" id="est-note"></p></div></section><div class="alert" id="alert" hidden></div><footer class="footer"><span id="coverage"></span><span id="timezone"></span></footer><div class="tip" id="tip" role="status" hidden><div class="tip-inner" id="tip-inner"></div></div>`);view.append(page);
  const intro=document.createElement('section');intro.id='usage-intro';intro.className='usage-intro';intro.hidden=true;intro.setAttribute('aria-labelledby','usage-intro-title');
  setMarkup(intro,'<div class="intro-heading"><span class="intro-mark" aria-hidden="true"><svg viewBox="0 0 16 16"><ellipse cx="8" cy="4" rx="5" ry="2"/><path d="M3 4v8c0 2 10 2 10 0V4M3 8c0 2 10 2 10 0"/></svg></span><h2 id="usage-intro-title"></h2></div><div class="intro-copy"><p id="usage-intro-history"></p><p id="usage-intro-scope"></p><p id="usage-intro-storage"></p></div><div class="intro-bottom"><span id="usage-intro-error" role="status"></span><button id="usage-intro-done" type="button"></button></div>');
  page.querySelector('.top').after(intro);
  css.textContent+=`
    .usage-intro{margin:18px 0 0;padding:17px 20px 14px;border:1px solid var(--pulse-border);border-radius:12px;background:var(--pulse-control)}.usage-intro[hidden]{display:none}
    .intro-heading{display:flex;align-items:center;gap:9px;margin-bottom:9px}.intro-heading h2{font-size:13px;font-weight:550;margin:0}.intro-mark{display:flex;color:var(--pulse-accent)}.intro-mark svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.2;stroke-linecap:round;stroke-linejoin:round}
    .intro-copy{display:grid;gap:5px;color:var(--pulse-muted);font-size:11px;line-height:1.65}.intro-copy p{margin:0}.intro-bottom{display:flex;justify-content:flex-end;align-items:center;gap:14px;margin-top:11px}.intro-bottom span{margin-right:auto;color:var(--pulse-warning);font-size:11px}
    #usage-intro-done{position:relative;isolation:isolate;padding:6px 13px;min-height:30px;border:1px solid var(--pulse-border);border-radius:7px;background:transparent;color:var(--pulse-foreground);font:inherit;font-size:11px;cursor:pointer}#usage-intro-done::before{content:'';position:absolute;inset:0;border-radius:inherit;background:var(--pulse-hover);transition:transform 190ms cubic-bezier(.22,1,.36,1),background-color 140ms ease;z-index:-1;pointer-events:none}#usage-intro-done:hover::before{background:var(--pulse-selected);transform:scale(1.03)}#usage-intro-done:active::before{transform:scale(.94);transition-duration:75ms}#usage-intro-done:disabled{opacity:.55;cursor:wait}
    @media(max-width:520px){.usage-intro{padding:14px}.intro-bottom{align-items:flex-start}.intro-bottom span{line-height:1.5}}
  `;
  const $=id=>view.getElementById(id),text=(id,value)=>{if($(id).textContent!==value)$(id).textContent=value;};
  let value=null,tab='overview',heatMode='day',period='day',projPeriod='all',year=null,anchor=null,selected=null,disabledModels=new Set(),expandedModels=new Set(),expandedProjects=new Set(),lastKey='',busy=false,opener=null;
  let customFrom=null,customTo=null,estGroupId=null,estBasis='mix',estCalMode='window',estSelectedModel=null,simMode='actual',simCachePct=90,estDragging=false,pendingDeferredRender=false;
  let estEditingModel=null,estPricingBusy=false,estPricingMsg='',estPricingErr=false;
  let estRecalConfirmOpen=false,estRecalBusy=false;
  let disposed=false,refreshMotion=null,refreshDelay=null,finishRefresh=null,accountKey=null,tipTarget=null,tipModel=null;
  let openDialogAnim=null,openPageAnim=null,scrimAnim=null,closeGhostAnim=null,closeGhostFadeAnim=null;
  let tabAnim=null,rangeLabelAnim=null,customBarState=null,selProjWrapState=null,heatAnimTimer=null,chartAnimTimer=null,projAnimTimer=null;
  let tipAnim=null,tipInnerAnim=null,tipHideTimer=null,tipClosing=false;
  let chartMorphState=null,heatMorphState=null,projMorphState=null,lastChartMeta=null,lastHeatMeta=null;
  const heatRippleAnims=new Set(),heatRippleRings=new Set(),heatCellAnims=new WeakMap();
  const SPAN_MORPH_MS=460,SPAN_EASE='cubic-bezier(0.32, 0.72, 0, 1)';
  const reducedMotion=typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion: reduce)'):{matches:false};
  const MOTION_EASE='cubic-bezier(0.22, 1, 0.36, 1)';
  const MORPH_MS=290,SCRIM_BG='rgba(0, 0, 0, 0.28)',SCRIM_BLUR='blur(12px)';
  function zeroShadow(s){
    if(!s||s==='none')return 'none';
    return s.replace(/rgba?\(([^)]+)\)/g,(_,inner)=>{
      const p=inner.split(/[\s,/]+/).filter(Boolean);
      return p.length>=3?`rgba(${p[0]}, ${p[1]}, ${p[2]}, 0)`:'rgba(0, 0, 0, 0)';
    });
  }
  function buildMorphFrames(fromRect,toRect,{fromRadius=6,toRadius=18,restShadow='none',direction='open'}={}){
    if(!fromRect||!toRect||fromRect.width<6||fromRect.height<6||toRect.width<40||toRect.height<40)return null;
    const steps=16;
    const sx0=Math.max(0.03,fromRect.width/toRect.width);
    const sy0=Math.max(0.025,fromRect.height/toRect.height);
    const dx0=fromRect.left-toRect.left;
    const dy0=fromRect.top-toRect.top;
    const clearSh=zeroShadow(restShadow);
    const shellFrames=[],pageFrames=[];
    for(let i=0;i<=steps;i++){
      const t=i/steps;
      const p=direction==='open'?t:1-t;
      const cx=sx0+(1-sx0)*p;
      const cy=sy0+(1-sy0)*p;
      const tx=dx0*(1-p);
      const ty=dy0*(1-p);
      const rad=fromRadius+(toRadius-fromRadius)*p;
      const shellOp=direction==='open'?Math.min(1,0.25+p*0.95):(p<0.24?p/0.24:1);
      const sf={
        offset:t,
        transformOrigin:'0 0',
        transform:`translate3d(${tx.toFixed(2)}px,${ty.toFixed(2)}px,0) scale(${cx.toFixed(5)},${cy.toFixed(5)})`,
        borderRadius:`${(rad/cx).toFixed(2)}px / ${(rad/cy).toFixed(2)}px`,
        opacity:Number(shellOp.toFixed(4)),
      };
      if(i===0)sf.boxShadow=direction==='open'?clearSh:restShadow;
      else if(i===steps)sf.boxShadow=direction==='open'?restShadow:clearSh;
      shellFrames.push(sf);
      const u=Math.min(1,Math.max(cx,cy));
      const pageOp=Math.max(0,Math.min(1,(p-0.1)/0.75));
      pageFrames.push({
        offset:t,
        transformOrigin:'0 0',
        transform:`scale(${(u/cx).toFixed(5)},${(u/cy).toFixed(5)})`,
        opacity:Number(pageOp.toFixed(4)),
      });
    }
    return {shellFrames,pageFrames};
  }
  function stopModalAnimations(){
    openDialogAnim?.cancel();openDialogAnim=null;
    openPageAnim?.cancel();openPageAnim=null;
    scrimAnim?.cancel();scrimAnim=null;
    closeGhostAnim?.cancel();closeGhostAnim=null;
    closeGhostFadeAnim?.cancel();closeGhostFadeAnim=null;
    if(closeGhost.isConnected){
      if(hasPopover&&closeGhost.matches(':popover-open'))closeGhost.hidePopover();
      closeGhost.hidden=true;
    }
    for(const prev of [...ghostView.children])if(prev!==ghostStyle)prev.remove();
  }
  const zh=()=>language.language==='zh-CN',w=(cn,en)=>zh()?cn:en;
  const fmtUsd=n=>typeof n!=='number'||!Number.isFinite(n)?'—':n===0?'$0':n>=1000?'$'+Math.round(n).toLocaleString('en-US'):n>=100?'$'+n.toFixed(1):n>=1?'$'+n.toFixed(2):'$'+n.toFixed(3);
  const fmtCost=n=>typeof n==='number'&&Number.isFinite(n)?(n===0?'$0':'~'+fmtUsd(n)):null;
  const fmtStamp=iso=>{const ms=Date.parse(iso);return Number.isFinite(ms)?language.resetDate(ms):'—';};
  const groupShortName=g=>/gemini/i.test(g?.id||g?.name||'')?'Gemini':/3p|claude|gpt/i.test(g?.id||g?.name||'')?'Claude / GPT':g?.name||'Quota';
  const DATE_RE=/^\d{4}-\d{2}-\d{2}$/;
  const customFromInput=document.createElement('input');customFromInput.type='date';customFromInput.id='custom-from';customFromInput.className='custom-date';
  const customToInput=document.createElement('input');customToInput.type='date';customToInput.id='custom-to';customToInput.className='custom-date';
  const customSpanEl=document.createElement('span');customSpanEl.id='custom-span';customSpanEl.className='muted';
  const dateSepEl=document.createElement('span');dateSepEl.className='date-sep';dateSepEl.textContent='–';
  $('custom-dates').append(customFromInput,dateSepEl,customToInput,customSpanEl);
  const tableFoot=document.createElement('tfoot');tableFoot.id='table-foot';$('details-table').append(tableFoot);
  const expandAllBtn=document.createElement('button');expandAllBtn.type='button';expandAllBtn.id='toggle-expand-all';expandAllBtn.className='merge-toggle';expandAllBtn.hidden=true;
  let lastExpandableModels=[];
  const lastExpandableModelMeta=new Map();
  function syncExpandAllBtn(){
    const allExpanded=lastExpandableModels.length>0&&lastExpandableModels.every(m=>expandedModels.has(m));
    expandAllBtn.hidden=!lastExpandableModels.length;
    expandAllBtn.setAttribute('aria-pressed',String(allExpanded));
    expandAllBtn.textContent=allExpanded?w('折叠强度','Collapse tiers'):w('展开强度','Expand tiers');
  }
  expandAllBtn.addEventListener('click',()=>{
    const allOpen=lastExpandableModels.length>0&&lastExpandableModels.every(m=>expandedModels.has(m));
    const nextOpen=!allOpen;
    if(nextOpen)for(const m of lastExpandableModels)expandedModels.add(m);
    else expandedModels.clear();
    syncExpandAllBtn();
    const tbody=$('table-body');
    if(!tbody)return;
    for(const tr of tbody.querySelectorAll('tr.model-parent[data-model]')){
      const m=tr.dataset.model;
      const meta=m?lastExpandableModelMeta.get(m):null;
      if(!meta)continue;
      if((tr.dataset.expanded==='true')!==nextOpen){
        setTableFoldGroup(tbody,tr,m,nextOpen,()=>buildModelTierRows(m,meta.tiers,meta.parentCostUsd,meta.hasRangeCost),{animate:true});
      }
    }
  });
  $('period-controls').after(expandAllBtn);
  const estBasisSeg=document.createElement('div');estBasisSeg.className='seg';
  const estBasisButtons=['mix','single'].map(id=>{
    const b=document.createElement('button');b.type='button';b.dataset.estBasis=id;
    b.addEventListener('click',()=>{
      if(estBasis===id)return;
      const dir=id==='single'?1:-1;
      estBasis=id;
      renderEstimate({switchAnim:true,dir,source:'basis'});
    });
    estBasisSeg.append(b);return {id,button:b};
  });
  const estModelSelect=document.createElement('select');estModelSelect.id='est-model-select';estModelSelect.className='est-model-select';estModelSelect.hidden=true;
  estModelSelect.addEventListener('change',()=>{
    const next=estModelSelect.value;
    if(estBasis==='single'&&estSelectedModel===next)return;
    const opts=[...estModelSelect.options].map(o=>o.value);
    const prevIdx=opts.indexOf(estSelectedModel),nextIdx=opts.indexOf(next);
    const dir=prevIdx>=0&&nextIdx>=0&&nextIdx<prevIdx?-1:1;
    estSelectedModel=next;estBasis='single';
    renderEstimate({switchAnim:true,dir,source:'model'});
  });
  const estMixHint=document.createElement('span');estMixHint.id='est-mix-hint';estMixHint.className='est-mix-hint';
  $('est-basis-controls').append(estBasisSeg,estModelSelect,estMixHint);
  const estCalSeg=document.createElement('div');estCalSeg.className='seg';
  const estCalButtons=['window','delta'].map(id=>{
    const b=document.createElement('button');b.type='button';b.dataset.estCal=id;
    b.addEventListener('click',()=>{
      if(estCalMode===id)return;
      const dir=id==='delta'?1:-1;
      estCalMode=id;
      renderEstimate({switchAnim:true,dir,source:'mode'});
    });
    estCalSeg.append(b);return {id,button:b};
  });
  const estRecalBtn=document.createElement('button');estRecalBtn.type='button';estRecalBtn.id='est-recalibrate-btn';estRecalBtn.className='est-recal-btn';estRecalBtn.hidden=!onRecalibrate;
  const estRecalConfirmBox=document.createElement('div');estRecalConfirmBox.id='est-recal-confirm';estRecalConfirmBox.className='est-recal-confirm';estRecalConfirmBox.hidden=true;
  const estRecalCopy=document.createElement('span');estRecalCopy.id='est-recal-copy';estRecalCopy.className='est-recal-copy';
  const estRecalActions=document.createElement('div');estRecalActions.className='est-recal-actions';
  const estRecalCancelBtn=document.createElement('button');estRecalCancelBtn.type='button';estRecalCancelBtn.id='est-recal-cancel';
  const estRecalConfirmBtn=document.createElement('button');estRecalConfirmBtn.type='button';estRecalConfirmBtn.id='est-recal-confirm-btn';estRecalConfirmBtn.className='primary';
  estRecalActions.append(estRecalCancelBtn,estRecalConfirmBtn);
  estRecalConfirmBox.append(estRecalCopy,estRecalActions);
  $('est-cal-controls').append(estCalSeg,estRecalBtn);
  $('est-basis').after(estRecalConfirmBox);
  function closeRecalConfirm(){
    if(!estRecalConfirmOpen&&estRecalConfirmBox.hidden)return;
    estRecalConfirmOpen=false;estRecalConfirmBox.hidden=true;
    estRecalBtn.setAttribute('aria-expanded','false');
  }
  estRecalBtn.addEventListener('click',()=>{
    if(!onRecalibrate||estRecalBusy)return;
    estRecalConfirmOpen=!estRecalConfirmOpen;
    estRecalConfirmBox.hidden=!estRecalConfirmOpen;
    estRecalBtn.setAttribute('aria-expanded',String(estRecalConfirmOpen));
    if(estRecalConfirmOpen)renderEstimate();
  });
  estRecalCancelBtn.addEventListener('click',()=>{
    if(estRecalBusy)return;
    closeRecalConfirm();
  });
  estRecalConfirmBtn.addEventListener('click',async()=>{
    if(!onRecalibrate||estRecalBusy||disposed)return;
    estRecalBusy=true;estPricingErr=false;estPricingMsg='';renderEstimate();
    try{
      const res=await onRecalibrate();
      if(res&&res.ok===false)throw new Error(res.error||'Recalibration failed');
      closeRecalConfirm();
      estPricingMsg=w('已按当前余额重设校准起点','Baseline reset to current balance');
      if(onRefresh)await onRefresh();
    }catch(e){
      estPricingErr=true;
      estPricingMsg=e?.message||w('重新校准失败，请重试','Recalibration failed; please retry');
    }finally{
      estRecalBusy=false;if(!disposed)renderEstimate();
    }
  });
  // Permanent live-pricing & custom-override editor controls (Trusted Types safe)
  const estFetchPricingBtn=document.createElement('button');estFetchPricingBtn.type='button';estFetchPricingBtn.id='est-fetch-pricing';
  const estResetAllBtn=document.createElement('button');estResetAllBtn.type='button';estResetAllBtn.id='est-reset-all-pricing';estResetAllBtn.hidden=true;
  $('est-pricing-actions').append(estFetchPricingBtn,estResetAllBtn);
  const editorTitle=document.createElement('span');editorTitle.id='est-editor-title';
  const editorDefaultHint=document.createElement('span');editorDefaultHint.className='muted';editorDefaultHint.id='est-editor-default';
  const editorHead=document.createElement('div');editorHead.className='est-editor-head';editorHead.append(editorTitle,editorDefaultHint);
  const editorGrid=document.createElement('div');editorGrid.className='est-editor-grid';
  const makePriceField=key=>{
    const wrap=document.createElement('label');wrap.className='est-editor-field';
    const lbl=document.createElement('span');const inp=document.createElement('input');
    inp.type='number';inp.min='0';inp.max='10000';inp.step='any';inp.id='est-price-'+key;
    wrap.append(lbl,inp);editorGrid.append(wrap);return {wrap,lbl,inp};
  };
  const editorFields={input:makePriceField('input'),cacheRead:makePriceField('cacheRead'),output:makePriceField('output'),cacheWrite:makePriceField('cacheWrite')};
  const editorActions=document.createElement('div');editorActions.className='est-editor-actions';
  const editorStatus=document.createElement('span');editorStatus.className='est-pricing-msg';editorStatus.style.marginRight='auto';
  const editorResetBtn=document.createElement('button');editorResetBtn.type='button';editorResetBtn.id='est-editor-reset';
  const editorCancelBtn=document.createElement('button');editorCancelBtn.type='button';editorCancelBtn.id='est-editor-cancel';
  const editorSaveBtn=document.createElement('button');editorSaveBtn.type='button';editorSaveBtn.id='est-editor-save';editorSaveBtn.className='primary';
  editorActions.append(editorStatus,editorResetBtn,editorCancelBtn,editorSaveBtn);
  $('est-price-editor').append(editorHead,editorGrid,editorActions);
  function openPriceEditor(modelEntry){
    if(!onPricing||!modelEntry)return;
    estEditingModel=modelEntry.model;
    editorFields.input.inp.value=String(modelEntry.pricing.input);
    editorFields.cacheRead.inp.value=String(modelEntry.pricing.cacheRead);
    editorFields.output.inp.value=String(modelEntry.pricing.output);
    editorFields.cacheWrite.inp.value=String(modelEntry.pricing.cacheWrite||0);
    editorStatus.textContent='';editorStatus.className='est-pricing-msg';
    syncPriceEditor(modelEntry);
    $('est-price-editor').hidden=false;
    editorFields.input.inp.focus({preventScroll:true});
  }
  function closePriceEditor(){estEditingModel=null;$('est-price-editor').hidden=true;editorStatus.textContent='';}
  function syncPriceEditor(modelEntry){
    if(!estEditingModel)return;
    editorTitle.textContent=`${estEditingModel} ($/1M)`;
    const def=modelEntry?.pricing?.defaultPricing;
    editorDefaultHint.textContent=def?w(`默认 $${def.input} / $${def.cacheRead} / $${def.output}`,`Default $${def.input} / $${def.cacheRead} / $${def.output}`):'';
    editorFields.input.lbl.textContent=w('输入','Input');
    editorFields.cacheRead.lbl.textContent=w('缓存读','Cache read');
    editorFields.output.lbl.textContent=w('输出','Output');
    editorFields.cacheWrite.lbl.textContent=w('缓存写','Cache write');
    editorResetBtn.textContent=w('恢复默认','Reset');editorResetBtn.hidden=!modelEntry?.pricing?.hasOverride;
    editorCancelBtn.textContent=w('取消','Cancel');editorSaveBtn.textContent=estPricingBusy?w('保存中…','Saving…'):w('保存','Save');
    editorSaveBtn.disabled=estPricingBusy;editorResetBtn.disabled=estPricingBusy;
  }
  async function runPricingAction(payload,{closeEditor=false,successMsg=''}={}){
    if(!onPricing||estPricingBusy||disposed)return;
    estPricingBusy=true;estPricingErr=false;estPricingMsg='';renderEstimate();
    try{
      const res=await onPricing(payload);
      if(res&&res.ok===false)throw new Error(res.error||'Pricing update failed');
      if(closeEditor)closePriceEditor();
      if(successMsg)estPricingMsg=successMsg;
      if(onRefresh)await onRefresh();
    }catch(e){
      estPricingErr=true;
      const msg=e?.message||w('操作失败，请重试','Update failed; please retry');
      if(estEditingModel){editorStatus.textContent=msg;editorStatus.className='est-pricing-msg err';}
      else estPricingMsg=msg;
    }finally{
      estPricingBusy=false;if(!disposed)renderEstimate();
    }
  }
  estFetchPricingBtn.addEventListener('click',()=>void runPricingAction({action:'refresh-live'}));
  estResetAllBtn.addEventListener('click',()=>void runPricingAction({action:'reset-all'},{closeEditor:true}));
  editorCancelBtn.addEventListener('click',closePriceEditor);
  editorResetBtn.addEventListener('click',()=>{if(estEditingModel)void runPricingAction({action:'clear-override',model:estEditingModel},{closeEditor:true});});
  editorSaveBtn.addEventListener('click',()=>{
    if(!estEditingModel)return;
    const input=Number(editorFields.input.inp.value),cacheRead=Number(editorFields.cacheRead.inp.value),output=Number(editorFields.output.inp.value),cacheWrite=Number(editorFields.cacheWrite.inp.value||0);
    if(![input,cacheRead,output,cacheWrite].every(n=>Number.isFinite(n)&&n>=0&&n<=10000)){
      editorStatus.textContent=w('请输入 0–10000 之间的有效数字','Enter valid numbers between 0 and 10000');editorStatus.className='est-pricing-msg err';return;
    }
    void runPricingAction({action:'set-override',model:estEditingModel,input,cacheRead,cacheWrite,output},{closeEditor:true});
  });
  const estPresetSeg=document.createElement('div');estPresetSeg.className='seg';
  const estPresetButtons=[
    {id:'actual'},{id:'group'},{id:'p90',pct:90},{id:'p50',pct:50},{id:'p0',pct:0},
  ].map(item=>{
    const b=document.createElement('button');b.type='button';b.dataset.simPreset=item.id;
    b.addEventListener('click',()=>{if(item.pct!==undefined){simMode='custom';simCachePct=item.pct;}else{simMode=item.id;}renderEstimate();});
    estPresetSeg.append(b);return {...item,button:b};
  });
  const estSliderWrap=document.createElement('div');estSliderWrap.className='est-slider-wrap';
  const estSlider=document.createElement('input');estSlider.type='range';estSlider.id='est-cache-slider';estSlider.className='est-slider';estSlider.min='0';estSlider.max='98';estSlider.step='1';estSlider.value=String(simCachePct);
  const estSliderValue=document.createElement('strong');estSliderValue.id='est-cache-value';estSliderValue.textContent=simCachePct+'%';
  estSliderWrap.append(estSlider,estSliderValue);
  $('est-sim-controls').append(estPresetSeg,estSliderWrap);
  let guideSaving=false,guideError=false,guideSignature=null;
  const replayGuide=window.__agPulseUsageGuidePreview===true;
  function renderGuide(){
    const signature=language.language+'|'+themeSignature();
    if(replayGuide&&signature!==guideSignature){guideDismissed=false;guideError=false;}
    guideSignature=signature;intro.hidden=guideDismissed;
    text('usage-intro-title',w('先了解你的用量统计','About your token usage'));
    text('usage-intro-history',w('自动汇总当前账号可读取的本地历史对话，再持续记录新请求；已删除或缺失的历史可能无法补齐。','Available local conversations for this account are imported automatically, then new requests are recorded. Deleted or missing history may leave gaps.'));
    text('usage-intro-scope',w('统计仅代表本机已记录的 Token 用量，不是账户账单；天、周、月均按 UTC+8 划分。','Totals cover usage recorded on this device, not account billing. Days, weeks and months use UTC+8.'));
    text('usage-intro-storage',w('只在本地保存时间、模型和用量，不保存对话正文。删除对话不会扣除已记录的用量。','Only times, models and usage counters are saved locally, never conversation text. Deleting a chat does not subtract usage already recorded.'));
    text('usage-intro-done',guideSaving?w('保存中…','Saving…'):w('知道了','Got it'));
    text('usage-intro-error',guideError?w('未能保存，请再试一次。','Could not save. Please try again.'):'' );
    $('usage-intro-done').disabled=guideSaving;$('usage-intro-done').setAttribute('aria-busy',String(guideSaving));
  }
  function dismissGuide(){
    if(disposed)return;const focused=view.activeElement===$('usage-intro-done');guideDismissed=true;renderGuide();
    if(focused&&dialog.open)$('overview-tab').focus({preventScroll:true});
  }
  $('usage-intro-done').addEventListener('click',async()=>{
    if(guideSaving||disposed)return;guideSaving=true;guideError=false;renderGuide();
    try{await onDismissGuide();dismissGuide();}catch{if(!disposed)guideError=true;}
    finally{guideSaving=false;if(!disposed)renderGuide();}
  });
  let nfLang='',nfInst=null;
  const full=n=>{const v=Number(n||0);if(!v)return '0';const l=zh()?'zh-CN':'en-US';if(l!==nfLang){nfLang=l;nfInst=new Intl.NumberFormat(l);}return nfInst.format(v);};
  const compact=n=>{n=Number(n||0);const limits=[[1e9,'B'],[1e6,'M'],[1e3,'K']];for(const [base,suffix]of limits)if(n>=base)return (n/base).toFixed(1).replace(/\.0$/,'')+suffix;return full(n);};
  const add=(date,days)=>{const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);};
  const week=date=>{const d=new Date(date+'T00:00:00Z');return add(date,-((d.getUTCDay()+6)%7));};
  const month=(date,shift)=>{const d=new Date(date.slice(0,7)+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+shift);return d.toISOString().slice(0,10);};
  const modelName=model=>model.replace(/-n$/,'').replace(/^gemini-/i,'Gemini ').replace(/^claude-/i,'Claude ').replace(/^gpt-/i,'GPT ').replace(/-/g,' ');
  const fallbackCanonical=raw=>{
    let s=String(raw||'').trim();
    const orch=/^orchestrator\s*\(\s*(neon|carbon|argon|hydrogen|helium)\s*\)$/i.exec(s);
    if(orch)return 'Gemini '+orch[1][0].toUpperCase()+orch[1].slice(1).toLowerCase();
    s=s.replace(/\s*\((?:low|medium|high|xhigh|max|min|minimal|thinking|orchestrator|control|trial|tiered|preview|default|fast)\)\s*$/ig,'').trim();
    s=s.replace(/(?:[\s_-]+(?:n|control|trial|tiered|preview|latest|default|low|medium|high|xhigh|thinking))+$/ig,'').trim()||s;
    return modelName(s).replace(/^Gemini\s+4\s+(Neon|Carbon|Argon|Hydrogen|Helium)\b/i,(_,e)=>'Gemini '+e[0].toUpperCase()+e.slice(1).toLowerCase());
  };
  const fallbackTier=raw=>{
    const s=String(raw||'').trim();
    if(/\borchestrator\b/i.test(s))return 'orchestrator';
    if(/\(\s*max\s*\)|(?:^|[\s_-])max(?=$|[\s_-])/i.test(s))return 'max';
    if(/\(\s*(?:xhigh|extra[\s_-]*high)\s*\)|(?:^|[\s_-])(?:xhigh|extra[\s_-]*high)(?=$|[\s_-])/i.test(s))return 'xhigh';
    if(/\(\s*high\s*\)|(?:^|[\s_-])high(?=$|[\s_-])/i.test(s))return 'high';
    if(/\(\s*medium\s*\)|(?:^|[\s_-])medium(?=$|[\s_-])/i.test(s))return 'medium';
    if(/\(\s*low\s*\)|(?:^|[\s_-])low(?=$|[\s_-])/i.test(s))return 'low';
    if(/\(\s*(?:min|minimal|none)\s*\)|(?:^|[\s_-])(?:min|minimal)(?=$|[\s_-])/i.test(s))return 'minimal';
    if(/\(\s*thinking\s*\)|(?:^|[\s_-])thinking(?=$|[\s_-])/i.test(s))return 'thinking';
    return 'default';
  };
  const TIER_ORDER=['max','xhigh','high','medium','low','minimal','thinking','orchestrator','default'];
  const tierLabel=tier=>({
    max:'Max',xhigh:'XHigh',high:'High',medium:'Medium',low:'Low',minimal:'Minimal',
    thinking:w('思考','Thinking'),orchestrator:'Orchestrator',default:w('默认','Default'),
  })[tier]||tier;
  const canonicalName=raw=>value?.modelAliases?.[raw]||fallbackCanonical(raw);
  const effortTier=raw=>value?.modelTiers?.[raw]||fallbackTier(raw);
  const activeModels=()=>[...new Set((value?.models||[]).map(canonicalName))].sort();
  const themeHostEl=()=>root.host||document.documentElement;
  const themeSignature=()=>{const h=themeHostEl(),s=getComputedStyle(h||dialog);return [s.getPropertyValue('--pulse-accent'),s.getPropertyValue('--pulse-background'),h?.dataset?.pulseTheme].join('|');};
  let paletteKey='',modelColors=new Map();
  const colorCanvas=document.createElement('canvas');colorCanvas.width=colorCanvas.height=1;
  const colorContext=colorCanvas.getContext('2d',{willReadFrequently:true});
  const rgb=css=>{colorContext.clearRect(0,0,1,1);colorContext.fillStyle='#000';colorContext.fillStyle=css;colorContext.fillRect(0,0,1,1);return [...colorContext.getImageData(0,0,1,1).data].slice(0,3);};
  const luminance=a=>a.reduce((sum,v,i)=>{v/=255;return sum+(v<=.04045?v/12.92:((v+.055)/1.055)**2.4)*[.2126,.7152,.0722][i];},0);
  const contrast=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
  const hsl=a=>{const [r,g,b]=a.map(v=>v/255),hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo,l=(hi+lo)/2;return [d?((hi===r?(g-b)/d+(g<b?6:0):hi===g?(b-r)/d+2:(r-g)/d+4)*60):0,d?d/(1-Math.abs(2*l-1)):0,l];};
  const fromHsl=(h,s,l)=>{const a=s*Math.min(l,1-l),f=n=>{const k=(n+h/30)%12;return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1))));};return [f(0),f(8),f(4)];};
  function syncPalette(){
    const estModels=(value?.quotaEstimate?.groups||[]).flatMap(g=>(g.models||[]).map(m=>m.model));
    const models=[...new Set([...activeModels(),...estModels])].sort(),key=themeSignature()+'|'+models.join('|');if(key===paletteKey)return;paletteKey=key;modelColors.clear();
    const style=getComputedStyle(themeHostEl()||dialog),base=rgb(style.getPropertyValue('--pulse-accent').trim()||'#85a8ff'),background=rgb(style.getPropertyValue('--pulse-background').trim()||'#1c1d1f'),[h,s]=hsl(base);
    // An analogous scale stays harmonious as the host accent changes. Tonal
    // variation distinguishes adjacent series without provider brand colors.
    const dark=luminance(background)<.35,offsets=[0,-18,18,-36,36,-9,9,-27,27],tones=dark?[.64,.52,.73,.59,.68]:[.43,.33,.51,.38,.47];
    const end=contrast([255,255,255],background)>contrast([0,0,0],background)?1:0;
    models.forEach((model,i)=>{const hue=(h+offsets[i%offsets.length]+360)%360,saturation=s<.08?.07:Math.max(.28,Math.min(.55,s*.72));let lightness=tones[i%tones.length],c=fromHsl(hue,saturation,lightness);
      // Chart marks (including small legend dots) need contrast on the actual
      // custom background, rather than relying solely on dark/light labels.
      for(let step=0;contrast(c,background)<3&&step<100;step++){lightness+=end? .005:-.005;lightness=Math.max(0,Math.min(1,lightness));c=fromHsl(hue,saturation,lightness);}
      modelColors.set(model,'rgb('+c.join(' ')+')');
    });
  }
  const color=model=>modelColors.get(model)||'var(--pulse-accent)';
  let dayIndexSource=null,dayIndexMap=new Map(),dayTotalMap=new Map();
  function getDayIndex(){
    if(dayIndexSource!==value){
      dayIndexSource=value;
      dayIndexMap=new Map();
      dayTotalMap=new Map();
      for(const day of value?.days||[]){
        dayIndexMap.set(day.date,day);
        let sum=0;
        for(const r of Object.values(day.models||{}))sum+=r.total||0;
        dayTotalMap.set(day.date,sum);
      }
    }
    return dayIndexMap;
  }
  function rangeTotalFast(from,to){
    getDayIndex();
    if(from===to)return dayTotalMap.get(from)||0;
    const span=Math.round((Date.parse(to+'T00:00:00Z')-Date.parse(from+'T00:00:00Z'))/86400000);
    let sum=0;
    for(let d=0;d<=span;d++)sum+=dayTotalMap.get(add(from,d))||0;
    return sum;
  }
  const totals=(from,to,filter=false)=>{
    const models={};let hasCost=typeof value?.totalCostUsd==='number';
    const numKeys=['total','requests','uncached','cacheRead','cacheWrite','output','costUsd'];
    const accumDay=day=>{
      for(const [rawModel,r]of Object.entries(day.models)){
        const model=canonicalName(rawModel);
        if(filter&&disabledModels.has(model))continue;
        if(typeof r.costUsd==='number')hasCost=true;
        const entry=models[model]||(models[model]={total:0,requests:0,uncached:0,cacheRead:0,cacheWrite:0,output:0,costUsd:0,tiers:new Map()});
        for(const key of numKeys)entry[key]+=r[key]||0;
        const tier=effortTier(rawModel);
        const tEntry=entry.tiers.get(tier)||{tier,total:0,requests:0,uncached:0,cacheRead:0,cacheWrite:0,output:0,costUsd:0,rawNames:new Set()};
        for(const key of numKeys)tEntry[key]+=r[key]||0;
        tEntry.rawNames.add(rawModel);
        entry.tiers.set(tier,tEntry);
      }
    };
    if(from===to){
      const day=getDayIndex().get(from);
      if(day)accumDay(day);
    }else{
      const span=Math.round((Date.parse(to+'T00:00:00Z')-Date.parse(from+'T00:00:00Z'))/86400000);
      if(span>=0&&span<=14){
        const idx=getDayIndex();
        for(let d=0;d<=span;d++){const day=idx.get(add(from,d));if(day)accumDay(day);}
      }else{
        for(const day of value?.days||[])if(day.date>=from&&day.date<=to)accumDay(day);
      }
    }
    const vals=Object.values(models);
    return {from,to,models,total:vals.reduce((n,r)=>n+r.total,0),requests:vals.reduce((n,r)=>n+r.requests,0),costUsd:hasCost?vals.reduce((n,r)=>n+(r.costUsd||0),0):null};
  };
  const node=(tag,className,content)=>{const n=document.createElement(tag);if(className)n.className=className;if(content!==undefined)n.textContent=content;return n;};
  const setMeta=(el,parts)=>{el.replaceChildren(...parts.filter(Boolean).map(p=>node('span','meta-item',p)));el.classList.add('meta-row');};
  const makePair=(a,b)=>{const span=node('span','');span.append(document.createTextNode(a),node('i','row-sep'),document.createTextNode(b));return span;};
  function clearTipHide(){if(tipHideTimer!==null){clearTimeout(tipHideTimer);tipHideTimer=null;}}
  function stopTipAnims(){
    const a=tipAnim;tipAnim=null;
    const b=tipInnerAnim;tipInnerAnim=null;
    tipClosing=false;
    if(a)a.cancel();
    if(b)b.cancel();
    const tip=$('tip');
    if(tip){for(const leftover of tip.getAnimations())leftover.cancel();}
    const inner=$('tip-inner');
    if(inner){for(const leftover of inner.getAnimations())leftover.cancel();}
  }
  function hideTooltip(immediate=false){
    clearTipHide();
    tipTarget=null;tipModel=null;
    highlightModel(null);
    const tip=$('tip');
    if(!tip||tip.hidden){stopTipAnims();return;}
    if(immediate||reducedMotion.matches||!tip.animate){
      stopTipAnims();
      tip.hidden=true;
      return;
    }
    if(tipClosing)return;
    const liveRect=tip.getBoundingClientRect();
    const liveOp=Number(getComputedStyle(tip).opacity)||1;
    const baseLeft=parseFloat(tip.style.left)||liveRect.left;
    const baseTop=parseFloat(tip.style.top)||liveRect.top;
    const dx=liveRect.left-baseLeft,dy=liveRect.top-baseTop;
    stopTipAnims();
    tipClosing=true;
    const anim=tip.animate([
      {width:`${liveRect.width.toFixed(2)}px`,height:`${liveRect.height.toFixed(2)}px`,opacity:liveOp,transform:`translate3d(${dx.toFixed(2)}px,${dy.toFixed(2)}px,0) scale(1)`},
      {width:`${liveRect.width.toFixed(2)}px`,height:`${liveRect.height.toFixed(2)}px`,opacity:0,transform:`translate3d(${dx.toFixed(2)}px,${(dy+5).toFixed(2)}px,0) scale(0.95)`},
    ],{duration:130,easing:'ease-out'});
    tipAnim=anim;
    anim.onfinish=()=>{
      if(tipAnim!==anim)return;
      tipAnim=null;tipClosing=false;tip.hidden=true;
    };
    anim.oncancel=()=>{if(tipAnim===anim){tipAnim=null;tipClosing=false;}};
  }
  function scheduleHideTooltip(){
    clearTipHide();
    tipHideTimer=setTimeout(()=>{tipHideTimer=null;hideTooltip(false);},55);
  }
  function tooltip(bucket,target,activeModel=null){
    clearTipHide();
    const tip=$('tip'),inner=$('tip-inner')||tip;
    if(!tip.hidden&&!tipClosing&&tipTarget===target&&tipModel===activeModel)return;
    const wasVisible=!tip.hidden;
    const prevTarget=tipTarget;
    const prevRect=wasVisible?tip.getBoundingClientRect():null;
    const prevOp=wasVisible?Number(getComputedStyle(tip).opacity):0;
    const wasClosing=tipClosing;
    tipTarget=target;tipModel=activeModel;
    highlightModel(activeModel);
    const subLine=node('div','muted');
    const reqText=w(`${bucket.requests} 次请求`,`${bucket.requests} requests`);
    const costText=fmtCost(bucket.costUsd);
    const subParts=[reqText,costText,bucket.subExtra].filter(Boolean);
    for(const [i,part]of subParts.entries()){
      if(i)subLine.append(node('i','row-sep'));
      subLine.append(document.createTextNode(part));
    }
    const titleText=bucket.title||(bucket.from===bucket.to?bucket.from:bucket.from+' – '+bucket.to);
    inner.replaceChildren(node('div','tip-title',titleText),node('strong','',full(bucket.total)+' Token'),subLine);
    for(const [model,r]of Object.entries(bucket.models).sort((a,b)=>b[1].total-a[1].total)){
      const row=node('div','tip-model'+(activeModel?(activeModel===model?' active':' dimmed'):'')),label=node('span',''),dot=node('i','dot'),amount=node('span','',compact(r.total));
      dot.style.setProperty('--model-color',color(model));
      label.append(dot,document.createTextNode(model));
      if(bucket.costUsd!==null)amount.append(node('span','tip-cost',fmtCost(r.costUsd)));
      amount.append(node('span','model-share',bucket.total?(r.total/bucket.total*100).toFixed(1)+'%':'0%'));
      row.append(label,amount);inner.append(row);
    }
    stopTipAnims();
    tip.hidden=false;
    const rect=target.getBoundingClientRect(),bounds=dialog.getBoundingClientRect(),r=tip.getBoundingClientRect();
    const nextW=r.width,nextH=r.height;
    const nextLeft=Math.min(bounds.right-nextW-12,Math.max(bounds.left+12,rect.left+rect.width/2-nextW/2));
    const preferTop=rect.top-nextH-10;
    const nextTop=preferTop>=bounds.top+12?preferTop:Math.min(bounds.bottom-nextH-12,rect.bottom+10);
    tip.style.left=nextLeft+'px';
    tip.style.top=nextTop+'px';
    if(!reducedMotion.matches&&tip.animate){
      if(!wasVisible){
        const anim=tip.animate([
          {opacity:0,transform:'translate3d(0,7px,0) scale(0.94)'},
          {opacity:1,transform:'translate3d(0,0,0) scale(1)'},
        ],{duration:185,easing:MOTION_EASE});
        tipAnim=anim;
        anim.onfinish=()=>{if(tipAnim===anim)tipAnim=null;};
        anim.oncancel=()=>{if(tipAnim===anim)tipAnim=null;};
      }else if(prevRect){
        const dx=prevRect.left-nextLeft,dy=prevRect.top-nextTop;
        const sizeChanged=Math.abs(prevRect.width-nextW)>0.5||Math.abs(prevRect.height-nextH)>0.5;
        const posChanged=Math.abs(dx)>0.5||Math.abs(dy)>0.5;
        if(posChanged||sizeChanged||wasClosing||prevOp<0.99){
          const startScale=wasClosing?0.96+0.04*prevOp:1;
          const anim=tip.animate([
            {
              width:`${prevRect.width.toFixed(2)}px`,
              height:`${prevRect.height.toFixed(2)}px`,
              opacity:Math.max(0.25,prevOp),
              transform:`translate3d(${dx.toFixed(2)}px,${dy.toFixed(2)}px,0) scale(${startScale.toFixed(3)})`,
            },
            {
              width:`${nextW.toFixed(2)}px`,
              height:`${nextH.toFixed(2)}px`,
              opacity:1,
              transform:'translate3d(0,0,0) scale(1)',
            },
          ],{duration:sizeChanged?220:175,easing:SPAN_EASE});
          tipAnim=anim;
          anim.onfinish=()=>{if(tipAnim===anim)tipAnim=null;};
          anim.oncancel=()=>{if(tipAnim===anim)tipAnim=null;};
          if(inner!==tip&&prevTarget!==target&&inner.animate){
            const iAnim=inner.animate([{opacity:0.42},{opacity:1}],{duration:160,easing:'ease-out'});
            tipInnerAnim=iAnim;
            iAnim.onfinish=()=>{if(tipInnerAnim===iAnim)tipInnerAnim=null;};
            iAnim.oncancel=()=>{if(tipInnerAnim===iAnim)tipInnerAnim=null;};
          }
        }
      }
    }
  }
  function stopHeatRipples(){
    for(const a of heatRippleAnims)a.cancel();
    heatRippleAnims.clear();
    for(const r of heatRippleRings)r.remove();
    heatRippleRings.clear();
  }
  function trackHeatRipple(anim,btn=null){
    heatRippleAnims.add(anim);
    let set=null;
    if(btn){
      set=heatCellAnims.get(btn);
      if(!set){set=new Set();heatCellAnims.set(btn,set);}
      while(set.size>=4){
        const oldest=set.values().next().value;
        set.delete(oldest);
        heatRippleAnims.delete(oldest);
        oldest.cancel();
      }
      set.add(anim);
    }
    const done=()=>{
      heatRippleAnims.delete(anim);
      if(set){
        set.delete(anim);
        if(!set.size&&heatCellAnims.get(btn)===set)heatCellAnims.delete(btn);
      }
    };
    anim.onfinish=done;anim.oncancel=done;
  }
  function triggerHeatClickRipple(originBtn){
    const heatEl=$('heat'),cal=$('heat-wrap')?.querySelector('.calendar');
    if(!heatEl||!originBtn||reducedMotion.matches||heatMorphState||!originBtn.animate)return;
    const c0=Number(originBtn.dataset.col),r0=Number(originBtn.dataset.row);
    if(!Number.isFinite(c0)||!Number.isFinite(r0))return;
    if(cal){
      while(heatRippleRings.size>=10){
        const oldRing=heatRippleRings.values().next().value;
        heatRippleRings.delete(oldRing);
        oldRing.remove();
      }
      let stage=cal.querySelector('.heat-ripple-stage');
      if(!stage){stage=node('div','heat-ripple-stage');stage.setAttribute('aria-hidden','true');cal.append(stage);}
      const stageRect=stage.getBoundingClientRect(),br=originBtn.getBoundingClientRect();
      const size=Math.max(16,Math.round(Math.max(br.width,br.height)*1.35));
      const ring=node('span','heat-ripple-ring');ring.setAttribute('aria-hidden','true');
      ring.style.width=`${size}px`;ring.style.height=`${size}px`;
      ring.style.left=`${(br.left-stageRect.left+br.width/2-size/2).toFixed(1)}px`;
      ring.style.top=`${(br.top-stageRect.top+br.height/2-size/2).toFixed(1)}px`;
      stage.append(ring);
      heatRippleRings.add(ring);
      const ringAnim=ring.animate([
        {transform:'scale(0.55)',opacity:0.85},
        {offset:0.45,opacity:0.42},
        {transform:'scale(4.6)',opacity:0},
      ],{duration:500,easing:'cubic-bezier(0.16, 1, 0.3, 1)',fill:'forwards'});
      const removeRing=()=>{heatRippleRings.delete(ring);heatRippleAnims.delete(ringAnim);ring.remove();};
      heatRippleAnims.add(ringAnim);
      ringAnim.onfinish=removeRing;ringAnim.oncancel=removeRing;
    }
    const maxDist=heatMode==='day'?16:10,decay=heatMode==='day'?6.5:4.2;
    const playCell=(btn,frames,opts)=>{
      let anim;
      try{anim=btn.animate(frames,{...opts,composite:'add'});}
      catch{anim=btn.animate(frames,opts);}
      trackHeatRipple(anim,btn);
    };
    for(const btn of heatEl.children){
      const c=Number(btn.dataset.col),r=Number(btn.dataset.row);
      if(Math.abs(c-c0)>maxDist||Math.abs(r-r0)>maxDist)continue;
      const d=Math.hypot(c-c0,r-r0);
      if(d>maxDist)continue;
      const activeCount=heatCellAnims.get(btn)?.size||0;
      const damp=1/(1+activeCount*0.45);
      if(d===0){
        const p1=1+0.30*damp,b1=1+0.32*damp,p2=1-0.05*damp,b2=1+0.06*damp;
        playCell(btn,[
          {transform:'scale(1)',filter:'brightness(1)'},
          {offset:0.32,transform:`scale(${p1.toFixed(3)})`,filter:`brightness(${b1.toFixed(3)})`},
          {offset:0.68,transform:`scale(${p2.toFixed(3)})`,filter:`brightness(${b2.toFixed(3)})`},
          {transform:'scale(1)',filter:'brightness(1)'},
        ],{duration:340,easing:MOTION_EASE});
        continue;
      }
      const amp=Math.exp(-d/decay)*damp;
      const sc=1+(heatMode==='day'?0.24:0.13)*amp;
      const br=1+0.28*amp;
      playCell(btn,[
        {transform:'scale(1)',filter:'brightness(1)'},
        {offset:0.35,transform:`scale(${sc.toFixed(3)})`,filter:`brightness(${br.toFixed(3)})`},
        {transform:'scale(1)',filter:'brightness(1)'},
      ],{duration:340+Math.round(d*8),delay:Math.round(d*(heatMode==='day'?20:28)),easing:MOTION_EASE});
    }
  }
  const bindBucket=(button,bucket,{isHeat=false,resolve=null}={})=>{
    let resolved=resolve?null:bucket;
    const get=()=>resolved||(resolved=resolve());
    button.setAttribute('aria-label',(bucket.from===bucket.to?bucket.from:bucket.from+' – '+bucket.to)+': '+full(bucket.total)+' Token');
    button.addEventListener('pointerenter',()=>tooltip(get(),button));
    button.addEventListener('pointerleave',scheduleHideTooltip);
    button.addEventListener('focus',()=>tooltip(get(),button));
    button.addEventListener('blur',()=>hideTooltip(false));
    if(!isHeat)button.addEventListener('pointermove',event=>{const model=event.target.closest?.('.bar-segment')?.dataset.model||null;tooltip(get(),button,model);});
    button.addEventListener('click',()=>{
      const b=get();
      const prevKey=selected?`${selected.from}|${selected.to}`:null;
      const nextKey=`${b.from}|${b.to}`;
      selected=b;anchor=b.from;
      if(isHeat)triggerHeatClickRipple(button);
      showSelection({animate:isHeat,changed:prevKey!==nextKey});
    });
  };
  const SVG_NS='http://www.w3.org/2000/svg';
  function makeProjectIcon(unassigned=false){
    const span=node('span','proj-icon'+(unassigned?' unassigned':''));
    span.setAttribute('aria-hidden','true');
    const svg=document.createElementNS(SVG_NS,'svg');
    svg.setAttribute('viewBox','0 0 16 16');
    if(unassigned){
      const c=document.createElementNS(SVG_NS,'circle');
      c.setAttribute('cx','8');c.setAttribute('cy','8');c.setAttribute('r','4.8');c.setAttribute('stroke-dasharray','2.2 2.2');
      svg.append(c);
    }else{
      const p=document.createElementNS(SVG_NS,'path');
      p.setAttribute('d','M2 4.5A1.5 1.5 0 0 1 3.5 3h2.9l1.3 1.5h4.8A1.5 1.5 0 0 1 14 6v5.5A1.5 1.5 0 0 1 12.5 13h-9A1.5 1.5 0 0 1 2 11.5z');
      svg.append(p);
    }
    span.append(svg);
    return span;
  }
  function highlightProjBar(fillEl,model){
    if(!fillEl)return;
    if(model)fillEl.dataset.highlight=model;else delete fillEl.dataset.highlight;
    for(const seg of fillEl.querySelectorAll('.proj-seg')){
      if(model&&seg.dataset.model===model)seg.dataset.highlight='true';else delete seg.dataset.highlight;
    }
  }
  function populateModelSegments(fillEl,modelsObj,total){
    const entries=Object.entries(modelsObj||{}).filter(([,r])=>r&&r.total>0).sort((a,b)=>b[1].total-a[1].total);
    const sum=entries.reduce((s,[,r])=>s+r.total,0)||total||0;
    if(!entries.length||sum<=0){
      fillEl.style.background='var(--pulse-accent)';
      return;
    }
    fillEl.style.background='transparent';
    for(const [j,[model,r]]of entries.entries()){
      const seg=node('i','proj-seg');
      seg.dataset.model=model;
      seg.style.setProperty('--model-color',color(model));
      seg.style.width=`${(r.total/sum*100).toFixed(3)}%`;
      if(j)seg.style.boxShadow='inset 1px 0 0 color-mix(in srgb,var(--pulse-background) 65%,transparent)';
      fillEl.append(seg);
    }
  }
  function bindProjBarTooltip(barHit,fillEl,tipBucket){
    const resolveModel=event=>event?.target?.closest?.('.proj-seg')?.dataset.model||null;
    barHit.addEventListener('pointerenter',event=>{const m=resolveModel(event);highlightProjBar(fillEl,m);tooltip(tipBucket,barHit,m);});
    barHit.addEventListener('pointermove',event=>{const m=resolveModel(event);highlightProjBar(fillEl,m);tooltip(tipBucket,barHit,m);});
    barHit.addEventListener('pointerleave',()=>{highlightProjBar(fillEl,null);scheduleHideTooltip();});
  }
  function aggregateProjectsForDates(from,to){
    const metaByKey=new Map((value?.projects||[]).map(p=>[p.key,p]));
    const hasCost=typeof value?.totalCostUsd==='number';
    const agg=new Map();
    for(const day of value?.days||[]){
      if(day.date<from||day.date>to||!day.projects)continue;
      for(const [pKey,dp]of Object.entries(day.projects)){
        if(!(dp.total>0))continue;
        let entry=agg.get(pKey);
        if(!entry){
          const m=metaByKey.get(pKey);
          entry={key:pKey,name:m?.unassigned?null:(m?.displayName||m?.name||null),unassigned:Boolean(m?.unassigned||pKey==='__unassigned__'),
            requests:0,total:0,uncached:0,cacheRead:0,cacheWrite:0,output:0,costUsd:hasCost?0:null,models:{}};
          agg.set(pKey,entry);
        }
        entry.requests+=dp.requests||0;entry.total+=dp.total||0;
        entry.uncached+=dp.uncached||0;entry.cacheRead+=dp.cacheRead||0;entry.cacheWrite+=dp.cacheWrite||0;entry.output+=dp.output||0;
        if(hasCost)entry.costUsd+=(dp.costUsd||0);
        for(const [rawModel,mb]of Object.entries(dp.models||{})){
          if(!(mb.total>0))continue;
          const cm=canonicalName(rawModel);
          const target=entry.models[cm]||(entry.models[cm]={total:0,requests:0,costUsd:0});
          target.total+=mb.total||0;target.requests+=mb.requests||0;target.costUsd+=mb.costUsd||0;
        }
      }
    }
    return [...agg.values()].filter(p=>p.total>0).sort((a,b)=>b.total-a.total||b.requests-a.requests||(a.name||'').localeCompare(b.name||''));
  }
  function syncSelectedHeatCell(bucket){
    const heatEl=$('heat');
    if(!heatEl||!bucket)return;
    for(const btn of heatEl.children){
      if(btn.dataset.from===bucket.from&&btn.dataset.to===bucket.to)btn.dataset.selected='true';
      else delete btn.dataset.selected;
    }
  }
  function stopSelectionWrapAnim(finalHidden=null){
    const s=selProjWrapState;
    selProjWrapState=null;
    if(s)s.anim.cancel();
    const wrap=$('selection-projects-wrap'),list=$('selection-projects');
    if(wrap&&finalHidden!==null){
      wrap.hidden=finalHidden;
      if(finalHidden&&list)list.replaceChildren();
    }
  }
  function syncSelectionProjectsHeight(hasProjects,animate,{prevHeight=0,prevOp=1,wasHidden=true}={}){
    const wrap=$('selection-projects-wrap'),content=$('selection-projects');
    if(!wrap||!content)return;
    if(reducedMotion.matches||!wrap.animate){stopSelectionWrapAnim(!hasProjects);return;}
    if(!animate){
      if(selProjWrapState&&selProjWrapState.open===hasProjects){
        if(!hasProjects)return;
        const natH=measureContainerNaturalHeight(wrap,content);
        if(Math.abs(selProjWrapState.targetHeight-natH)<=1.5)return;
      }else if(!selProjWrapState){
        wrap.hidden=!hasProjects;
        return;
      }
    }
    if(!hasProjects&&(wasHidden||(selProjWrapState&&!selProjWrapState.open)))return;
    const liveH=wasHidden?0:prevHeight;
    const liveOp=wasHidden?0:prevOp;
    if(hasProjects&&!wasHidden&&selProjWrapState&&selProjWrapState.open){
      const natH=measureContainerNaturalHeight(wrap,content);
      if(Math.abs(selProjWrapState.targetHeight-natH)<=1.5)return;
    }
    stopSelectionWrapAnim(false);
    const natH=hasProjects?measureContainerNaturalHeight(wrap,content):0;
    if(!hasProjects&&liveH<=1){wrap.hidden=true;content.replaceChildren();return;}
    if(hasProjects&&!wasHidden&&Math.abs(natH-liveH)<=1.5&&liveOp>=0.98)return;
    const anim=wrap.animate([
      {height:`${liveH.toFixed(2)}px`,opacity:liveOp,overflow:'hidden'},
      {height:`${natH.toFixed(2)}px`,opacity:hasProjects?1:0,overflow:'hidden'},
    ],{duration:hasProjects?320:240,easing:SPAN_EASE});
    const state={anim,open:hasProjects,targetHeight:natH};
    selProjWrapState=state;
    anim.onfinish=()=>{
      if(selProjWrapState!==state)return;
      selProjWrapState=null;
      if(!hasProjects){wrap.hidden=true;content.replaceChildren();}
    };
    anim.oncancel=()=>{if(selProjWrapState===state)selProjWrapState=null;};
  }
  function showSelection({animate=false,changed=false}={}){
    if(!value)return;
    const bucket=selected?totals(selected.from,selected.to):totals(value.today,value.today);
    syncSelectedHeatCell(bucket);
    text('selection-title',bucket.from===bucket.to?bucket.from:bucket.from+' – '+bucket.to);
    const sel=$('selection-value'),base=w(`${full(bucket.total)} Token（${bucket.requests} 次请求）`,`${full(bucket.total)} Token (${bucket.requests} requests)`),costText=fmtCost(bucket.costUsd);
    if(costText)sel.replaceChildren(document.createTextNode(base),node('i','row-sep'),node('span','metric-cost',costText));
    else sel.textContent=base;
    const wrapEl=$('selection-projects-wrap'),listEl=$('selection-projects');
    if(!wrapEl||!listEl)return;
    // Capture live wrap height & opacity BEFORE replacing DOM children so transitions start from the previous height.
    const wasHidden=wrapEl.hidden;
    const prevHeight=wasHidden?0:wrapEl.getBoundingClientRect().height;
    const prevOp=wasHidden?0:(Number(getComputedStyle(wrapEl).opacity)||1);
    const projItems=aggregateProjectsForDates(bucket.from,bucket.to);
    const hasProjects=projItems.length>0;
    if(hasProjects){
      const totalTok=projItems.reduce((s,p)=>s+p.total,0);
      const maxTok=Math.max(1,projItems[0]?.total||1);
      const isSingleDay=bucket.from===bucket.to;
      const head=node('div','sel-proj-head');
      head.append(
        node('span','',isSingleDay?w('当日项目占用','Projects on this day'):w('该周项目占用','Projects in this week')),
        node('span','',w(`${projItems.length} 个项目`,`${projItems.length} project${projItems.length===1?'':'s'}`)),
      );
      const rows=[head];
      const shouldRowAnim=animate&&changed&&!reducedMotion.matches;
      for(const [idx,p]of projItems.entries()){
        const row=node('div','sel-proj-row');
        row.dataset.project=p.key;
        const label=node('div','sel-proj-label');
        const displayLabel=p.unassigned?w('未关联项目','No project'):(p.name||p.key);
        const nameSpan=node('span','sel-proj-name'+(p.unassigned?' unassigned':''),displayLabel);
        nameSpan.title=displayLabel;
        label.append(makeProjectIcon(p.unassigned),nameSpan);
        const barHit=node('div','sel-proj-bar-hit');
        const track=node('div','sel-proj-bar-track');
        const fill=node('div','sel-proj-bar-fill');
        fill.style.width=`${Math.max(2,Math.min(100,(p.total/maxTok)*100)).toFixed(1)}%`;
        populateModelSegments(fill,p.models,p.total);
        track.append(fill);
        barHit.append(track);
        const sharePct=totalTok>0?`${(p.total/totalTok*100).toFixed(1)}%`:'0.0%';
        const dateLabel=isSingleDay?bucket.from:`${bucket.from} – ${bucket.to}`;
        const projTipBucket={
          title:`${displayLabel} · ${dateLabel}`,
          from:bucket.from,to:bucket.to,
          total:p.total,requests:p.requests,costUsd:p.costUsd,
          subExtra:isSingleDay?w(`占当日 ${sharePct}`,`${sharePct} of day`):w(`占该周 ${sharePct}`,`${sharePct} of week`),
          models:p.models,
        };
        bindProjBarTooltip(barHit,fill,projTipBucket);
        const stats=node('div','sel-proj-stats');
        stats.append(node('span','sel-proj-share',sharePct));
        const tokSpan=node('span','sel-proj-tok',compact(p.total));
        tokSpan.title=`${full(p.total)} Token`;
        stats.append(tokSpan);
        if(p.requests>0)stats.append(node('span','sel-proj-req',w(`${full(p.requests)} 次`,`${full(p.requests)} req`)));
        const pCost=fmtCost(p.costUsd);
        if(pCost)stats.append(node('span','sel-proj-cost',pCost));
        row.append(label,barHit,stats);
        rows.push(row);
        if(shouldRowAnim&&row.animate){
          const delay=Math.min(140,idx*24);
          row.animate([
            {opacity:0,transform:'translate3d(0,4px,0)'},
            {opacity:1,transform:'translate3d(0,0,0)'},
          ],{duration:240,delay,easing:MOTION_EASE,fill:'backwards'});
          fill.animate([
            {transform:'scaleX(0.06)'},
            {transform:'scaleX(1)'},
          ],{duration:300,delay,easing:SPAN_EASE,fill:'backwards'});
        }
      }
      listEl.replaceChildren(...rows);
    }else if(!animate||reducedMotion.matches){
      listEl.replaceChildren();
    }
    syncSelectionProjectsHeight(hasProjects,animate,{prevHeight,prevOp,wasHidden});
  }
  function syncTabInk(animate=false){
    const ink=$('tabs-ink'),btn=$(tab+'-tab');
    if(!ink||!btn)return;
    const left=btn.offsetLeft,width=btn.offsetWidth;
    if(width<=0)return;
    const shouldMove=animate&&!reducedMotion.matches&&ink.classList.contains('ready');
    ink.classList.toggle('moving',shouldMove);
    ink.style.transform=`translate3d(${left}px,0,0)`;
    ink.style.width=`${width}px`;
    if(!ink.classList.contains('ready'))ink.classList.add('ready');
  }
  const parseDayMs=iso=>Date.parse(iso+'T00:00:00Z');
  const heightAnims=new Map();
  function stopHeightAnim(el){
    const s=heightAnims.get(el);
    if(!s)return;
    heightAnims.delete(el);
    s.anim.cancel();
  }
  function measureContainerNaturalHeight(el,contentEl){
    if(!el||!contentEl)return 0;
    const cs=getComputedStyle(el),ccs=getComputedStyle(contentEl);
    const padY=(parseFloat(cs.paddingTop)||0)+(parseFloat(cs.paddingBottom)||0);
    const borderY=(parseFloat(cs.borderTopWidth)||0)+(parseFloat(cs.borderBottomWidth)||0);
    const marginY=(parseFloat(ccs.marginTop)||0)+(parseFloat(ccs.marginBottom)||0);
    const scrollbarH=Math.max(0,el.offsetHeight-el.clientHeight-borderY);
    return contentEl.getBoundingClientRect().height+marginY+padY+borderY+scrollbarH;
  }
  function syncContainerHeight(el,contentEl,fromHeight,{animate=true,duration=SPAN_MORPH_MS,clampVisible=false}={}){
    if(!el||!contentEl||el.hidden)return;
    const prev=heightAnims.get(el);
    if(reducedMotion.matches||!el.animate){stopHeightAnim(el);return;}
    const naturalH=measureContainerNaturalHeight(el,contentEl);
    // Keep an active height transition running uninterrupted when its target height still matches
    // the updated content (e.g. rapid clicks on Year/Preset or background polls mid-transition).
    if(prev&&Math.abs(prev.targetHeight-naturalH)<=1.5)return;
    if(!animate&&!prev)return;
    const liveH=prev?el.getBoundingClientRect().height:(typeof fromHeight==='number'&&fromHeight>0?fromHeight:0);
    if(liveH<=0||Math.abs(naturalH-liveH)<=1.5){stopHeightAnim(el);return;}
    let startH=liveH,endH=naturalH;
    if(clampVisible&&page?.isConnected){
      const pageRect=page.getBoundingClientRect(),elRect=el.getBoundingClientRect();
      const visBottom=Math.max(240,pageRect.bottom-elRect.top+160);
      if(startH>visBottom+120&&endH<startH)startH=Math.max(endH,visBottom);
      else if(endH>visBottom+120&&startH<endH)endH=Math.max(startH,visBottom);
      if(Math.abs(endH-startH)<=1.5){stopHeightAnim(el);return;}
    }
    stopHeightAnim(el);
    const anim=el.animate([
      {height:`${startH.toFixed(2)}px`,overflowY:'hidden'},
      {height:`${endH.toFixed(2)}px`,overflowY:'hidden'},
    ],{duration,easing:SPAN_EASE});
    const state={anim,targetHeight:naturalH};
    heightAnims.set(el,state);
    const clear=()=>{if(heightAnims.get(el)===state)heightAnims.delete(el);};
    anim.onfinish=clear;
    anim.oncancel=clear;
  }
  function stopCustomBarAnim(finalHidden=null){
    const s=customBarState;
    customBarState=null;
    if(s)s.anim.cancel();
    const cb=$('custom-bar');
    if(cb&&finalHidden!==null)cb.hidden=finalHidden;
  }
  function syncCustomBar(open,animate){
    const cb=$('custom-bar');
    if(!cb)return;
    if(reducedMotion.matches||!cb.animate){stopCustomBarAnim(!open);return;}
    if(!animate){
      if(customBarState&&customBarState.targetOpen===open)return;
      stopCustomBarAnim(!open);
      return;
    }
    // Already open/opening or closed/closing toward the exact same target: never cancel or restart.
    if(open&&!cb.hidden&&(!customBarState||customBarState.targetOpen))return;
    if(!open&&(cb.hidden||(customBarState&&!customBarState.targetOpen)))return;
    const wasHidden=cb.hidden;
    const liveCS=wasHidden?null:getComputedStyle(cb);
    const liveH=wasHidden?0:cb.getBoundingClientRect().height;
    const fromFrame=wasHidden
      ? {height:'0px',paddingTop:'0px',paddingBottom:'0px',marginBottom:'0px',borderTopWidth:'0px',borderBottomWidth:'0px',opacity:0,overflow:'hidden',pointerEvents:'none'}
      : {height:`${liveH.toFixed(2)}px`,paddingTop:liveCS.paddingTop,paddingBottom:liveCS.paddingBottom,marginBottom:liveCS.marginBottom,borderTopWidth:liveCS.borderTopWidth,borderBottomWidth:liveCS.borderBottomWidth,opacity:Number(liveCS.opacity),overflow:'hidden',pointerEvents:open?'auto':'none'};
    stopCustomBarAnim(false);
    const natCS=getComputedStyle(cb);
    const natH=cb.getBoundingClientRect().height;
    const toFrame=open
      ? {height:`${natH.toFixed(2)}px`,paddingTop:natCS.paddingTop,paddingBottom:natCS.paddingBottom,marginBottom:natCS.marginBottom,borderTopWidth:natCS.borderTopWidth,borderBottomWidth:natCS.borderBottomWidth,opacity:1,overflow:'hidden',pointerEvents:'auto'}
      : {height:'0px',paddingTop:'0px',paddingBottom:'0px',marginBottom:'0px',borderTopWidth:'0px',borderBottomWidth:'0px',opacity:0,overflow:'hidden',pointerEvents:'none'};
    const frames=open?[fromFrame,toFrame]:[fromFrame,{offset:0.65,borderTopWidth:'0px',borderBottomWidth:'0px'},toFrame];
    const distFrac=natH>1?Math.min(1,Math.abs((open?natH:0)-liveH)/natH):1;
    const dur=Math.max(170,Math.round(300*Math.sqrt(Math.max(0.15,distFrac))));
    const anim=cb.animate(frames,{duration:dur,easing:SPAN_EASE});
    const state={anim,targetOpen:open};
    customBarState=state;
    anim.onfinish=()=>{
      if(customBarState!==state)return;
      customBarState=null;
      if(!open)cb.hidden=true;
    };
    anim.oncancel=()=>{if(customBarState===state)customBarState=null;};
  }
  const foldGroups=new Map();
  function stopFoldGroupsFor(tbody){
    if(!tbody)return;
    const prefix=`${tbody.id}:`;
    for(const [k,state]of [...foldGroups.entries()]){
      if(!k.startsWith(prefix))continue;
      foldGroups.delete(k);
      for(const a of state.anims)a.cancel();
      if(!state.open)for(const r of state.rows)r.remove();
    }
  }
  function stopAllFoldGroups(){
    for(const [k,state]of [...foldGroups.entries()]){
      foldGroups.delete(k);
      for(const a of state.anims)a.cancel();
      if(!state.open)for(const r of state.rows)r.remove();
    }
  }
  function makeFoldCell(content,title=''){
    const td=node('td','');
    if(title)td.title=title;
    const cell=node('div','fold-cell');
    const inner=node('div','fold-content');
    if(Array.isArray(content)){
      for(const item of content)inner.append(typeof item==='string'?document.createTextNode(item):item);
    }else if(typeof content==='string'){
      inner.textContent=content;
    }else if(content){
      inner.append(content);
    }
    cell.append(inner);
    td.append(cell);
    return td;
  }
  function buildModelTierRows(model,tiers,parentCostUsd,hasRangeCost){
    const out=[];
    for(const t of tiers){
      const trow=node('tr','model-tier-row');
      trow.dataset.parentModel=model;trow.dataset.tier=t.tier;trow.dataset.foldOwner=model;
      const pill=node('span','tier-pill',tierLabel(t.tier));
      const tLabel=makeFoldCell(pill,t.rawNames.size>1?[...t.rawNames].join('\n'):'');
      const costTip=parentCostUsd>0&&typeof t.costUsd==='number'?`${fmtCost(t.costUsd)} (${(t.costUsd/parentCostUsd*100).toFixed(1)}%)`:'';
      const tCost=makeFoldCell(hasRangeCost?fmtCost(t.costUsd):'—',costTip);
      trow.append(tLabel,makeFoldCell(full(t.total)),tCost,...[t.uncached,t.cacheRead,t.cacheWrite,t.output].map(n=>makeFoldCell(full(n))));
      out.push(trow);
    }
    return out;
  }
  function setTableFoldGroup(tbody,parentTr,groupId,open,buildRows,{animate=true}={}){
    if(!tbody||!parentTr)return;
    if(tbody.id==='proj-table-body')stopProjMorph();
    const wrapEl=tbody.closest('.table-wrap');
    if(wrapEl)stopHeightAnim(wrapEl);
    const key=`${tbody.id}:${groupId}`;
    parentTr.dataset.expanded=String(open);
    parentTr.setAttribute('aria-expanded',String(open));
    const prev=foldGroups.get(key);
    let rows=prev?.rows?.filter(r=>r.isConnected)||[];
    if(!rows.length){
      for(let sib=parentTr.nextElementSibling;sib&&sib.dataset.foldOwner===groupId;sib=sib.nextElementSibling){
        rows.push(sib);
      }
    }
    if(reducedMotion.matches||!animate||!parentTr.animate){
      if(prev){foldGroups.delete(key);for(const a of prev.anims)a.cancel();}
      if(open){
        if(!rows.length){
          rows=buildRows();
          for(const r of rows)r.dataset.foldOwner=groupId;
          parentTr.after(...rows);
        }
      }else{
        for(const r of rows)r.remove();
      }
      return;
    }
    const newlyCreated=open&&!rows.length;
    if(newlyCreated){
      rows=buildRows();
      for(const r of rows)r.dataset.foldOwner=groupId;
      parentTr.after(...rows);
    }
    if(!rows.length)return;
    const snapshots=rows.map(r=>{
      const cells=[...r.querySelectorAll(':scope > td > .fold-cell')];
      const contents=[...r.querySelectorAll(':scope > td > .fold-cell > .fold-content')];
      const natH=Math.max(1,...contents.map(c=>c.getBoundingClientRect().height));
      const firstCell=cells[0],firstContent=contents[0];
      let liveH=0,liveOp=0,liveY=-6;
      if(!newlyCreated&&firstCell){
        liveH=firstCell.getBoundingClientRect().height;
        liveOp=Number(getComputedStyle(firstCell).opacity);
        if(firstContent){
          const trStr=getComputedStyle(firstContent).transform;
          if(trStr&&trStr!=='none'){
            const m=new DOMMatrixReadOnly(trStr);
            if(Number.isFinite(m.m42))liveY=m.m42;
          }else{
            liveY=0;
          }
        }
      }
      return {row:r,cells,contents,natH,liveH,liveOp,liveY};
    });
    if(prev){
      foldGroups.delete(key);
      for(const a of prev.anims)a.cancel();
    }
    if(!open&&snapshots.every(s=>s.liveH<=0.5)){
      for(const r of rows)r.remove();
      return;
    }
    const anims=[];
    let maxEnd=0,lastAnim=null;
    const track=(a,endMs)=>{anims.push(a);if(endMs>=maxEnd){maxEnd=endMs;lastAnim=a;}};
    const count=snapshots.length;
    for(const [idx,snap]of snapshots.entries()){
      const natH=snap.natH;
      const fromH=newlyCreated?0:snap.liveH;
      const toH=open?natH:0;
      const fromOp=newlyCreated?0:snap.liveOp;
      const toOp=open?1:0;
      const fromY=newlyCreated?-6:snap.liveY;
      const toY=open?0:-6;
      const distFrac=natH>1?Math.min(1,Math.abs(toH-fromH)/natH):1;
      const baseDur=open?260:220;
      const dur=Math.max(140,Math.round(baseDur*Math.sqrt(Math.max(0.2,distFrac))));
      const delay=prev?0:(open?Math.min(72,idx*18):Math.min(48,(count-1-idx)*12));
      for(const cell of snap.cells){
        const a=cell.animate([
          {height:`${fromH.toFixed(2)}px`,opacity:fromOp},
          {height:`${toH.toFixed(2)}px`,opacity:toOp},
        ],{duration:dur,delay,easing:SPAN_EASE,fill:'both'});
        track(a,dur+delay);
      }
      for(const content of snap.contents){
        const a=content.animate([
          {transform:`translate3d(0,${fromY.toFixed(2)}px,0)`},
          {transform:`translate3d(0,${toY.toFixed(2)}px,0)`},
        ],{duration:dur,delay,easing:SPAN_EASE,fill:'both'});
        track(a,dur+delay);
      }
    }
    const state={open,rows,anims};
    foldGroups.set(key,state);
    const finish=()=>{
      if(foldGroups.get(key)!==state)return;
      foldGroups.delete(key);
      for(const a of state.anims)a.cancel();
      if(!open)for(const r of state.rows)r.remove();
    };
    if(lastAnim)lastAnim.onfinish=finish;
    else finish();
  }
  function stopAllHeightAnims(){
    for(const el of [...heightAnims.keys()])stopHeightAnim(el);
    stopAllFoldGroups();
    stopCustomBarAnim(period!=='custom');
    const wrap=$('selection-projects-wrap');
    stopSelectionWrapAnim(selProjWrapState?!selProjWrapState.open:(wrap?wrap.hidden:null));
  }
  function stopHeatMorph(){
    stopHeatRipples();
    if(heatMorphState){
      for(const a of heatMorphState.anims)a.cancel();
      heatMorphState.stage?.remove();
      heatMorphState=null;
    }
    $('heat')?.classList.remove('is-morphing');
  }
  function resolveHeatLevelColors(heatEl){
    const swatches=[...view.querySelectorAll('.scale .swatch')];
    if(swatches.length>=5)return swatches.slice(0,5).map(el=>getComputedStyle(el).backgroundColor);
    const fallback=heatEl?.firstElementChild?getComputedStyle(heatEl.firstElementChild).backgroundColor:'rgb(128, 128, 128)';
    return [fallback,fallback,fallback,fallback,fallback];
  }
  function readHeatTiles(calRect,heatEl){
    const buttons=[...heatEl.children];
    if(!buttons.length)return [];
    const colors=resolveHeatLevelColors(heatEl);
    return buttons.map(btn=>{
      const r=btn.getBoundingClientRect();
      const lvl=Number(btn.dataset.level||0);
      return {
        weekKey:btn.dataset.week||'',
        col:Number(btn.dataset.col||0),
        row:Number(btn.dataset.row||0),
        left:r.left-calRect.left,top:r.top-calRect.top,
        width:Math.max(2,r.width),height:Math.max(2,r.height),
        bg:colors[lvl]||colors[0],op:btn.classList.contains('future')?0.25:1,
      };
    });
  }
  function captureHeatSnapshot(){
    const heatWrap=$('heat-wrap'),cal=heatWrap?.querySelector('.calendar'),heatEl=$('heat');
    if(!heatWrap||!cal||!heatEl||$('overview').hidden||!lastHeatMeta)return null;
    const calRect=cal.getBoundingClientRect(),wrapRect=heatWrap.getBoundingClientRect();
    if(calRect.width<20||wrapRect.height<10)return null;
    const mode=lastHeatMeta.mode,yr=lastHeatMeta.year;
    if(heatMorphState&&heatMorphState.moving.length){
      const items=heatMorphState.moving.map(m=>{
        const r=m.el.getBoundingClientRect();
        return {...m.meta,left:r.left-calRect.left,top:r.top-calRect.top,width:Math.max(2,r.width),height:Math.max(2,r.height)};
      });
      stopHeatMorph();
      return {mode,year:yr,calW:calRect.width,calH:calRect.height,wrapHeight:wrapRect.height,items};
    }
    stopHeatMorph();
    const items=readHeatTiles(calRect,heatEl);
    return items.length?{mode,year:yr,calW:calRect.width,calH:calRect.height,wrapHeight:wrapRect.height,items}:null;
  }
  function makeHeatTile(bg,left,top,width,height,origin){
    const tile=node('div','motion-tile');
    tile.style.cssText=`background-color:${bg};left:${left}px;top:${top}px;width:${width}px;height:${height}px;transform-origin:${origin};`;
    return tile;
  }
  function weekCentroids(items){
    const map=new Map();
    for(const it of items){
      let g=map.get(it.weekKey);
      if(!g){g={sumX:0,sumY:0,sumW:0,sumH:0,n:0};map.set(it.weekKey,g);}
      g.sumX+=it.left+it.width/2;g.sumY+=it.top+it.height/2;g.sumW+=it.width;g.sumH+=it.height;g.n++;
    }
    const out=new Map();
    for(const [k,g]of map.entries()){
      const w=g.sumW/g.n,h=g.sumH/g.n;
      out.set(k,{left:g.sumX/g.n-w/2,top:g.sumY/g.n-h/2,width:w,height:h});
    }
    return out;
  }
  function playHeatMorph(prevSnap,direction=0){
    const heatWrap=$('heat-wrap'),cal=heatWrap?.querySelector('.calendar'),heatEl=$('heat');
    if(!prevSnap||!heatWrap||!cal||!heatEl||reducedMotion.matches||!heatEl.animate)return false;
    const calRect=cal.getBoundingClientRect();
    if(calRect.width<20)return false;
    const nextItems=readHeatTiles(calRect,heatEl);
    if(!nextItems.length)return false;
    const stage=node('div','heat-motion-stage');stage.setAttribute('aria-hidden','true');
    stage.style.height=`${Math.max(prevSnap.calH||0,prevSnap.wrapHeight||0,calRect.height)}px`;
    const frag=document.createDocumentFragment();
    const anims=[],moving=[];
    let maxEnd=0,lastAnim=null;
    const track=(anim,endMs)=>{anims.push(anim);if(endMs>=maxEnd){maxEnd=endMs;lastAnim=anim;}};
    const sameYear=prevSnap.year===year;
    if(sameYear&&prevSnap.mode!==heatMode){
      const oldCentroids=weekCentroids(prevSnap.items);
      const newCentroids=weekCentroids(nextItems);
      const newByWeek=heatMode==='week'?new Map(nextItems.map(i=>[i.weekKey,i])):null;
      const oldByWeek=prevSnap.mode==='week'?new Map(prevSnap.items.map(i=>[i.weekKey,i])):null;
      for(const oi of prevSnap.items){
        const target=newByWeek?newByWeek.get(oi.weekKey):newCentroids.get(oi.weekKey);
        const el=makeHeatTile(oi.bg,oi.left,oi.top,oi.width,oi.height,'0 0');
        frag.append(el);
        const delay=prevSnap.mode==='day'?Math.round(oi.row*11+Math.min(48,oi.col*0.9)):Math.round(Math.min(48,oi.col*1.6+oi.row*14));
        const dx=target?target.left-oi.left:0;
        const dy=target?target.top-oi.top:0;
        const sx=target?Math.max(0.15,target.width/oi.width):0.5;
        const sy=target?Math.max(0.15,target.height/oi.height):0.5;
        const anim=el.animate([
          {transform:'translate3d(0,0,0) scale(1,1)',opacity:oi.op},
          {offset:0.55,opacity:Number((oi.op*0.58).toFixed(3))},
          {transform:`translate3d(${dx.toFixed(2)}px,${dy.toFixed(2)}px,0) scale(${sx.toFixed(4)},${sy.toFixed(4)})`,opacity:0},
        ],{duration:SPAN_MORPH_MS,delay,easing:SPAN_EASE,fill:'both'});
        track(anim,SPAN_MORPH_MS+delay);
      }
      for(const ni of nextItems){
        const src=oldByWeek?oldByWeek.get(ni.weekKey):oldCentroids.get(ni.weekKey);
        const el=makeHeatTile(ni.bg,ni.left,ni.top,ni.width,ni.height,'0 0');
        frag.append(el);
        const delay=heatMode==='day'?Math.round(ni.row*11+Math.min(48,ni.col*0.9)):Math.round(Math.min(48,ni.col*1.6+ni.row*14));
        const dx=src?src.left-ni.left:0;
        const dy=src?src.top-ni.top:0;
        const sx=src?Math.max(0.15,src.width/ni.width):0.5;
        const sy=src?Math.max(0.15,src.height/ni.height):0.5;
        const anim=el.animate([
          {transform:`translate3d(${dx.toFixed(2)}px,${dy.toFixed(2)}px,0) scale(${sx.toFixed(4)},${sy.toFixed(4)})`,opacity:0},
          {offset:0.45,opacity:Number((ni.op*0.72).toFixed(3))},
          {transform:'translate3d(0,0,0) scale(1,1)',opacity:ni.op},
        ],{duration:SPAN_MORPH_MS,delay,easing:SPAN_EASE,fill:'both'});
        track(anim,SPAN_MORPH_MS+delay);
        moving.push({el,meta:ni});
      }
    }else if(!sameYear){
      const dir=direction||(Number(year)>Number(prevSnap.year)?1:-1);
      const shift=Math.min(260,Math.max(120,calRect.width*0.32));
      const maxOldCol=Math.max(1,...prevSnap.items.map(i=>i.col));
      const maxNewCol=Math.max(1,...nextItems.map(i=>i.col));
      for(const oi of prevSnap.items){
        const el=makeHeatTile(oi.bg,oi.left,oi.top,oi.width,oi.height,'center center');
        frag.append(el);
        const order=dir>0?oi.col:maxOldCol-oi.col;
        const delay=Math.round((order/maxOldCol)*115+oi.row*9);
        const anim=el.animate([
          {transform:'translate3d(0,0,0) scale(1)',opacity:oi.op},
          {offset:0.55,opacity:Number((oi.op*0.58).toFixed(3))},
          {transform:`translate3d(${(-dir*shift).toFixed(2)}px,0,0) scale(0.72)`,opacity:0},
        ],{duration:SPAN_MORPH_MS,delay,easing:SPAN_EASE,fill:'both'});
        track(anim,SPAN_MORPH_MS+delay);
      }
      for(const ni of nextItems){
        const el=makeHeatTile(ni.bg,ni.left,ni.top,ni.width,ni.height,'center center');
        frag.append(el);
        const order=dir>0?ni.col:maxNewCol-ni.col;
        const delay=Math.round((order/maxNewCol)*115+ni.row*9);
        const anim=el.animate([
          {transform:`translate3d(${(dir*shift).toFixed(2)}px,0,0) scale(0.72)`,opacity:0},
          {transform:'translate3d(0,0,0) scale(1)',opacity:ni.op},
        ],{duration:SPAN_MORPH_MS,delay,easing:SPAN_EASE,fill:'both'});
        track(anim,SPAN_MORPH_MS+delay);
        moving.push({el,meta:ni});
      }
    }else{
      return false;
    }
    stage.append(frag);
    heatEl.classList.add('is-morphing');
    cal.append(stage);
    const state={stage,anims,moving};
    heatMorphState=state;
    const finish=()=>{if(heatMorphState===state)stopHeatMorph();};
    if(lastAnim)lastAnim.onfinish=finish;
    else finish();
    syncContainerHeight(heatWrap,cal,prevSnap.wrapHeight,{animate:true,duration:SPAN_MORPH_MS+60});
    return true;
  }
  let heatGridKey='',heatGridSource=null;
  function renderHeat({animate=false,direction=0}={}){
    if(!value)return;
    hideTooltip(true);stopHeatRipples();
    const heatWrap=$('heat-wrap'),cal=heatWrap?.querySelector('.calendar');
    const prevWrapH=!$('overview').hidden&&heatWrap?heatWrap.getBoundingClientRect().height:0;
    const prevSnap=animate&&!reducedMotion.matches?captureHeatSnapshot():null;
    if(!prevSnap)stopHeatMorph();
    const start=week(year+'-01-01'),end=year+'-12-31',weeks=Math.floor((Date.parse(end)-Date.parse(start))/604800000)+1;
    clearTimeout(heatAnimTimer);heatAnimTimer=null;
    const heatEl=$('heat'),monthsEl=$('months'),weekdaysEl=$('weekdays');
    heatEl.classList.remove('is-animating');monthsEl.classList.remove('is-animating');weekdaysEl.classList.remove('is-animating');
    const weekCols=Math.ceil(weeks/2);
    const totalCols=heatMode==='day'?weeks:weekCols;
    const shouldAnim=animate&&!reducedMotion.matches;
    const nextGridKey=`${year}|${heatMode}|${language.language}|${value.today}|${value.requests}|${value.totalTokens}`;
    const reuseGrid=heatGridSource===value&&heatGridKey===nextGridKey&&heatEl.children.length>0;
    if(!reuseGrid){
      monthsEl.replaceChildren();weekdaysEl.replaceChildren();heatEl.className='heat'+(heatMode==='week'?' week':'');
      heatEl.style.gridTemplateColumns=`repeat(${weeks},minmax(0,1fr))`;
      if(heatMode==='week')heatEl.style.setProperty('grid-template-columns',`repeat(${weekCols},minmax(0,1fr))`,'important');
      const buckets=[];for(let i=0;i<(heatMode==='day'?weeks*7:weeks);i++){
        const date=add(start,heatMode==='day'?i:i*7),to=heatMode==='day'?date:add(date,6);
        const from=heatMode==='day'?date:(date<year+'-01-01'?year+'-01-01':date);
        const endTo=heatMode==='day'?date:(to>end?end:to);
        buckets.push({from,to:endTo,total:rangeTotalFast(from,endTo)});
      }
      const max=Math.max(1,...buckets.map(b=>b.total));
      const frag=document.createDocumentFragment();
      for(const [i,bucket]of buckets.entries()){
        const button=node('button','');button.type='button';const future=bucket.from>value.today||bucket.to<year+'-01-01'||bucket.from>year+'-12-31';
        button.dataset.level=bucket.total===0?'0':String(Math.min(4,Math.ceil(bucket.total/max*4)));
        button.dataset.from=bucket.from;
        button.dataset.to=bucket.to;
        button.dataset.week=heatMode==='day'?week(bucket.from):add(start,i*7);
        const col=heatMode==='day'?Math.floor(i/7):i%weekCols;
        const row=heatMode==='day'?i%7:Math.floor(i/weekCols);
        button.dataset.col=String(col);
        button.dataset.row=String(row);
        if(future){button.className='future';button.disabled=true;}
        const orderedCol=direction<0?Math.max(0,totalCols-1-col):col;
        button.style.setProperty('--d',`${Math.round(orderedCol*(heatMode==='day'?6.2:11)+row*(heatMode==='day'?20:34))}ms`);
        if(!future)bindBucket(button,bucket,{isHeat:true,resolve:()=>totals(bucket.from,bucket.to)});button.tabIndex=-1;frag.append(button);
      }
      heatEl.replaceChildren(frag);
      const usable=[...heatEl.children].filter(b=>!b.disabled),lastActive=[...heatEl.children].reverse().find(b=>!b.disabled&&b.dataset.level!=='0');
      if(usable.length)(lastActive||usable.at(-1)).tabIndex=0;
      if(heatMode==='day'){
        monthsEl.style.gridTemplateColumns=`repeat(${weeks},minmax(0,1fr))`;
        for(let m=1;m<=12;m++){const date=`${year}-${String(m).padStart(2,'0')}-01`,col=Math.floor((Date.parse(date)-Date.parse(start))/604800000)+1;
          const label=node('span','',zh()?m+'月':['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][m-1]);label.style.gridColumn=col;label.style.gridRow=1;monthsEl.append(label);}
        for(let i=0;i<7;i++)weekdaysEl.append(node('span','',i%2===0?(zh()?['一','','三','','五','','日'][i]:['M','','W','','F','','S'][i]):''));
      }
      heatGridSource=value;heatGridKey=nextGridKey;
    }
    lastHeatMeta={mode:heatMode,year};
    text('heat-sub',heatMode==='week'?w('周一起','Mon–Sun'):'');
    if(shouldAnim){
      const morphed=prevSnap?playHeatMorph(prevSnap,direction):false;
      if(morphed){
        monthsEl.classList.add('is-animating');
        weekdaysEl.classList.add('is-animating');
        heatAnimTimer=setTimeout(()=>{heatAnimTimer=null;monthsEl.classList.remove('is-animating');weekdaysEl.classList.remove('is-animating');},400);
      }else{
        syncContainerHeight(heatWrap,cal,prevWrapH,{animate:false,duration:SPAN_MORPH_MS+60});
        if(reuseGrid)void heatEl.offsetWidth;
        heatEl.classList.add('is-animating');
        monthsEl.classList.add('is-animating');
        weekdaysEl.classList.add('is-animating');
        heatAnimTimer=setTimeout(()=>{heatAnimTimer=null;heatEl.classList.remove('is-animating');monthsEl.classList.remove('is-animating');weekdaysEl.classList.remove('is-animating');},820);
      }
    }else{
      syncContainerHeight(heatWrap,cal,prevWrapH,{animate:false,duration:SPAN_MORPH_MS+60});
    }
    let annualTotal=0,annualCostSum=0,hasAnnualCost=typeof value?.totalCostUsd==='number';
    const yPrefix=year+'-';
    for(const day of value?.days||[]){
      if(!day.date.startsWith(yPrefix))continue;
      for(const r of Object.values(day.models||{})){
        annualTotal+=r.total||0;
        if(typeof r.costUsd==='number'){hasAnnualCost=true;annualCostSum+=r.costUsd;}
      }
    }
    const annualText=w(`${year} 年：${full(annualTotal)} Token`,`${year}: ${full(annualTotal)} tokens`),annualCost=fmtCost(hasAnnualCost?annualCostSum:null);
    if(annualCost)$('heat-summary').replaceChildren(document.createTextNode(annualText),node('i','row-sep'),node('span','metric-cost',annualCost));
    else text('heat-summary',annualText);
    for(const b of view.querySelectorAll('[data-heat]'))b.setAttribute('aria-pressed',String(b.dataset.heat===heatMode));showSelection();
  }
  function highlightModel(model){
    if(model)$('plot').dataset.highlight=model;else delete $('plot').dataset.highlight;
    for(const bar of $('plot').querySelectorAll('.bar-segment')){if(model&&bar.dataset.model===model)bar.dataset.highlight='true';else delete bar.dataset.highlight;}
  }
  const chartSummary=node('div','chart-summary');$('detail-title').after(chartSummary);
  const chartHeading=node('div','');$('detail-title').before(chartHeading);chartHeading.append($('detail-title'),chartSummary);
  function clampMinDate(date){return value?.firstDate&&date<value.firstDate&&value.firstDate<=value.today?value.firstDate:date;}
  function ensureCustomRange(){
    if(!value)return;
    if(!customFrom||!DATE_RE.test(customFrom)||!customTo||!DATE_RE.test(customTo)){
      customTo=value.today;customFrom=clampMinDate(add(value.today,-13));
    }
    if(customTo>value.today)customTo=value.today;
    if(customFrom>customTo)customFrom=customTo;
    const minAllowed=add(customTo,-729);
    if(customFrom<minAllowed)customFrom=minAllowed;
  }
  function applyBarGeometry(count,adaptive){
    const plot=$('plot'),chart=plot.parentElement;
    if(!adaptive){
      for(const prop of ['--plot-gap','--bar-width','--bar-max-width','--bar-radius'])plot.style.removeProperty(prop);
      chart.style.removeProperty('--chart-min-width');
      return;
    }
    const n=Math.max(1,count);
    const gap=n<=7?10:n<=14?8:n<=31?5:n<=60?3:n<=100?2:1;
    const widthPct=n===1?'42%':n===2?'46%':n<=5?'54%':n<=10?'60%':n<=18?'66%':n<=31?'70%':n<=50?'78%':n<=80?'84%':n<=120?'88%':'92%';
    const maxW=n===1?'76px':n===2?'72px':n<=5?'66px':n<=10?'52px':n<=18?'40px':n<=31?'30px':n<=50?'22px':n<=80?'16px':n<=120?'12px':'10px';
    const radius=n<=5?'5px':n<=31?'4px':n<=60?'3px':n<=120?'2px':'1px';
    const minW=n>90?Math.max(650,n*7+58)+'px':'650px';
    plot.style.setProperty('--plot-gap',gap+'px');
    plot.style.setProperty('--bar-width',widthPct);
    plot.style.setProperty('--bar-max-width',maxW);
    plot.style.setProperty('--bar-radius',radius);
    chart.style.setProperty('--chart-min-width',minW);
  }
  function stopChartMorph(){
    if(chartMorphState){
      for(const a of chartMorphState.anims)a.cancel();
      chartMorphState.stage?.remove();
      chartMorphState=null;
    }
    $('plot')?.classList.remove('is-morphing');
  }
  function captureChartSnapshot(){
    const plotEl=$('plot');
    if(!plotEl||$('details').hidden||!lastChartMeta)return null;
    const plotRect=plotEl.getBoundingClientRect();
    if(plotRect.width<20||plotRect.height<20)return null;
    if(chartMorphState&&chartMorphState.moving.length){
      const items=chartMorphState.moving.map(m=>{
        const r=m.el.getBoundingClientRect();
        const clone=m.el.cloneNode(true);
        clone.style.cssText='';clone.className='motion-stack';
        if(m.meta.height>0&&Math.abs(r.height-m.meta.height)>0.5){
          const scaleY=r.height/m.meta.height;
          for(const seg of clone.querySelectorAll('.bar-segment')){
            const sh=parseFloat(seg.style.height);
            if(Number.isFinite(sh))seg.style.height=`${(sh*scaleY).toFixed(3)}px`;
          }
        }
        return {...m.meta,left:r.left-plotRect.left,top:r.top-plotRect.top,width:Math.max(1,r.width),height:Math.max(1,r.height),bottom:r.bottom-plotRect.top,clone};
      });
      const range={...lastChartMeta,plotW:plotRect.width};
      stopChartMorph();
      return {range,items};
    }
    stopChartMorph();
    const cols=[...plotEl.querySelectorAll('.bar-column')];
    if(!cols.length)return null;
    const items=[];
    for(const col of cols){
      const from=col.dataset.from,to=col.dataset.to;
      if(!from||!to)continue;
      const stack=col.querySelector('.stack');
      if(!stack)continue;
      const sr=stack.getBoundingClientRect();
      const lr=col.querySelector('.x-label')?.getBoundingClientRect()||null;
      const labelEl=col.querySelector('.x-label');
      const clone=stack.cloneNode(true);
      clone.className='motion-stack';
      const hasData=Boolean(stack.querySelector('.bar-segment'));
      items.push({
        key:`${from}|${to}`,from,to,fromMs:parseDayMs(from),toMs:parseDayMs(to)+86400000,
        left:sr.left-plotRect.left,top:sr.top-plotRect.top,width:Math.max(1,sr.width),height:Math.max(1,sr.height),bottom:sr.bottom-plotRect.top,
        radius:getComputedStyle(stack).borderRadius||'4px 4px 0 0',
        hasData,clone,
        labelText:labelEl?.textContent||'',
        labelLeft:lr?lr.left-plotRect.left:null,
        labelTop:lr?lr.top-plotRect.top:null,
      });
    }
    return items.length?{range:{...lastChartMeta,plotW:plotRect.width},items}:null;
  }
  function findBestOverlap(item,candidates){
    let best=null,bestMs=0;
    for(const c of candidates){
      const ov=Math.min(item.toMs,c.toMs)-Math.max(item.fromMs,c.fromMs);
      if(ov>bestMs){bestMs=ov;best=c;}
    }
    return best;
  }
  function avgBox(list){
    let sx=0,sw=0,sh=0,sb=0;
    for(const it of list){sx+=it.left+it.width/2;sw+=it.width;sh+=it.height;sb+=it.bottom;}
    const n=list.length,w=sw/n,h=sh/n,b=sb/n;
    return {left:sx/n-w/2,width:w,height:h,bottom:b};
  }
  function playChartMorph(prevSnap,nextMeta){
    const plotEl=$('plot');
    if(!prevSnap||!plotEl||reducedMotion.matches||!plotEl.animate)return false;
    const plotRect=plotEl.getBoundingClientRect();
    if(plotRect.width<20||plotRect.height<20)return false;
    const cols=[...plotEl.querySelectorAll('.bar-column')];
    if(!cols.length)return false;
    const nextRange={...nextMeta,plotW:plotRect.width};
    const prevRange=prevSnap.range;
    const nextItems=[];
    for(const col of cols){
      const from=col.dataset.from,to=col.dataset.to;
      if(!from||!to)continue;
      const stack=col.querySelector('.stack');
      if(!stack)continue;
      const sr=stack.getBoundingClientRect();
      const labelEl=col.querySelector('.x-label');
      const lr=labelEl?.getBoundingClientRect()||null;
      const clone=stack.cloneNode(true);
      clone.className='motion-stack';
      const hasData=Boolean(stack.querySelector('.bar-segment'));
      nextItems.push({
        key:`${from}|${to}`,from,to,fromMs:parseDayMs(from),toMs:parseDayMs(to)+86400000,
        left:sr.left-plotRect.left,top:sr.top-plotRect.top,width:Math.max(1,sr.width),height:Math.max(1,sr.height),bottom:sr.bottom-plotRect.top,
        radius:getComputedStyle(stack).borderRadius||'4px 4px 0 0',
        hasData,clone,
        labelText:labelEl?.textContent||'',
        labelLeft:lr?lr.left-plotRect.left:null,
        labelTop:lr?lr.top-plotRect.top:null,
      });
    }
    if(!nextItems.length)return false;
    const oldItems=prevSnap.items;
    const oldByKey=new Map(oldItems.map(i=>[i.key,i]));
    const newByKey=new Map(nextItems.map(i=>[i.key,i]));
    // Build semantic per-object overlap maps (1-to-1, many-to-one merge, one-to-many split)
    const oldToNew=new Map(),newToOlds=new Map();
    const newToOld=new Map(),oldToNews=new Map();
    for(const oi of oldItems){
      const exact=newByKey.get(oi.key);
      const target=exact||findBestOverlap(oi,nextItems);
      if(target){
        oldToNew.set(oi.key,target);
        if(!newToOlds.has(target.key))newToOlds.set(target.key,[]);
        newToOlds.get(target.key).push(oi);
      }
    }
    for(const ni of nextItems){
      const exact=oldByKey.get(ni.key);
      const src=exact||findBestOverlap(ni,oldItems);
      if(src){
        newToOld.set(ni.key,src);
        if(!oldToNews.has(src.key))oldToNews.set(src.key,[]);
        oldToNews.get(src.key).push(ni);
      }
    }
    // Find boundary anchors (leftmost & rightmost overlapping pairs) so out-of-range bars
    // glide smoothly at matching local step spacing alongside the nearest in-range bar.
    let leftAnchor=null,rightAnchor=null;
    for(let idx=0;idx<oldItems.length;idx++){
      const oi=oldItems[idx],ni=oldToNew.get(oi.key);
      if(!ni)continue;
      const nIdx=nextItems.indexOf(ni);
      if(!leftAnchor)leftAnchor={oldIdx:idx,newIdx:nIdx,oi,ni};
      rightAnchor={oldIdx:idx,newIdx:nIdx,oi,ni};
    }
    const oldStep=oldItems.length>1?(oldItems.at(-1).left-oldItems[0].left)/(oldItems.length-1):Math.max(24,oldItems[0]?.width||24);
    const newStep=nextItems.length>1?(nextItems.at(-1).left-nextItems[0].left)/(nextItems.length-1):Math.max(24,nextItems[0]?.width||24);
    const exitPitch=Math.max(14,Math.min(newStep,oldStep*2.4));
    const enterPitch=Math.max(14,Math.min(oldStep,newStep*2.4));
    const disjointDir=nextRange.startMs>=prevRange.startMs?1:-1;
    const disjointShift=Math.min(320,Math.max(120,plotRect.width*0.42));

    const stage=node('div','chart-motion-stage');stage.setAttribute('aria-hidden','true');
    const anims=[],moving=[];
    let maxEnd=0,lastAnim=null;
    const track=(anim,endMs)=>{anims.push(anim);if(endMs>=maxEnd){maxEnd=endMs;lastAnim=anim;}};

    // 1. Exiting old bars (out-of-range, merged into coarser bars, split into finer bars, or zeroed)
    for(const [idx,oi]of oldItems.entries()){
      const exact=newByKey.get(oi.key);
      if(exact&&!(oi.hasData&&!exact.hasData))continue;
      const el=oi.clone;
      el.style.left=`${oi.left}px`;el.style.top=`${oi.top}px`;el.style.width=`${oi.width}px`;el.style.height=`${oi.height}px`;
      el.style.borderRadius=oi.radius;el.style.transformOrigin='0 100%';
      stage.append(el);
      let dx=0,sx=1,sy=1,delay=0;
      const mergedTarget=oldToNew.get(oi.key);
      const splitChildren=oldToNews.get(oi.key);
      if(exact&&oi.hasData&&!exact.hasData){
        // Model filter hid this bar's series -> collapse to baseline cleanly
        dx=exact.left-oi.left;sx=Math.max(0.05,exact.width/oi.width);sy=0.02;
      }else if(mergedTarget&&(!splitChildren||splitChildren.length<=1)){
        // Many-to-one merge (e.g. Day -> Week / Month): converge individually into target bar!
        const siblings=newToOlds.get(mergedTarget.key)||[oi];
        const sibIdx=Math.max(0,siblings.indexOf(oi));
        delay=Math.min(48,sibIdx*7);
        dx=mergedTarget.left-oi.left;
        sx=Math.max(0.08,Math.min(6,mergedTarget.width/oi.width));
        sy=oi.hasData&&mergedTarget.hasData?Math.max(0.08,Math.min(4,mergedTarget.height/oi.height)):1;
      }else if(splitChildren&&splitChildren.length>1){
        // One-to-many split (e.g. Week -> Day): glide toward children centroid while fading out
        const c=avgBox(splitChildren);
        dx=c.left-oi.left;
        sx=Math.max(0.1,Math.min(6,c.width/oi.width));
        sy=oi.hasData?Math.max(0.1,Math.min(4,c.height/oi.height)):1;
      }else if(leftAnchor&&oi.toMs<=nextRange.startMs){
        // Out-of-range to the LEFT: stay neatly spaced right behind leftmost in-range bar while fading!
        const stepsOut=Math.max(1,leftAnchor.oldIdx-idx);
        const targetLeft=leftAnchor.ni.left-stepsOut*exitPitch;
        dx=targetLeft-oi.left;
        sx=Math.max(0.1,Math.min(4,leftAnchor.ni.width/oi.width));
        sy=oi.hasData&&nextRange.ceiling>0?Math.max(0.12,Math.min(2.4,prevRange.ceiling/nextRange.ceiling)):1;
      }else if(rightAnchor&&oi.fromMs>=nextRange.endMs){
        // Out-of-range to the RIGHT: stay neatly spaced right after rightmost in-range bar while fading!
        const stepsOut=Math.max(1,idx-rightAnchor.oldIdx);
        const targetLeft=rightAnchor.ni.left+stepsOut*exitPitch;
        dx=targetLeft-oi.left;
        sx=Math.max(0.1,Math.min(4,rightAnchor.ni.width/oi.width));
        sy=oi.hasData&&nextRange.ceiling>0?Math.max(0.12,Math.min(2.4,prevRange.ceiling/nextRange.ceiling)):1;
      }else{
        // Disjoint time shift (e.g. Previous / Next month): individual bars peel out along travel direction
        const order=disjointDir>0?idx:Math.max(0,oldItems.length-1-idx);
        delay=Math.round((order/Math.max(1,oldItems.length-1))*90);
        dx=-disjointDir*disjointShift;
        sx=0.85;
        sy=oi.hasData&&nextRange.ceiling>0?Math.max(0.15,Math.min(2.2,prevRange.ceiling/nextRange.ceiling)):1;
      }
      const anim=el.animate([
        {transform:'translate3d(0,0,0) scale(1,1)',opacity:1},
        {offset:0.55,opacity:0.58},
        {transform:`translate3d(${dx.toFixed(2)}px,0,0) scale(${sx.toFixed(4)},${sy.toFixed(4)})`,opacity:0},
      ],{duration:SPAN_MORPH_MS,delay,easing:SPAN_EASE,fill:'both'});
      track(anim,SPAN_MORPH_MS+delay);
      if(oi.labelText&&oi.labelLeft!==null&&oi.labelTop!==null){
        const lbl=node('span','motion-label',oi.labelText);
        lbl.style.left=`${oi.labelLeft}px`;lbl.style.top=`${oi.labelTop}px`;
        stage.append(lbl);
        track(lbl.animate([
          {transform:'translate3d(0,0,0)',opacity:1},
          {offset:0.55,opacity:0.58},
          {transform:`translate3d(${dx.toFixed(2)}px,0,0)`,opacity:0},
        ],{duration:SPAN_MORPH_MS,delay,easing:SPAN_EASE,fill:'both'}),SPAN_MORPH_MS+delay);
      }
    }

    // 2. Persisting (exact 1-to-1) and entering new bars (split from parent, merged from children, or sliding in)
    for(const [idx,ni]of nextItems.entries()){
      const oi=oldByKey.get(ni.key);
      const el=ni.clone;
      el.style.left=`${ni.left}px`;el.style.top=`${ni.top}px`;el.style.width=`${ni.width}px`;el.style.height=`${ni.height}px`;
      el.style.borderRadius=ni.radius;el.style.transformOrigin='0 100%';
      stage.append(el);
      let dx=0,dy=0,sx=1,sy=1,op0=1,delay=0;
      const mergedFrom=newToOlds.get(ni.key);
      const splitFrom=newToOld.get(ni.key);
      if(oi){
        // Exact same date object: glide & resize smoothly at full opacity!
        dx=oi.left-ni.left;
        dy=oi.bottom-ni.bottom;
        sx=Math.max(0.08,Math.min(6,oi.width/ni.width));
        if(oi.hasData&&ni.hasData){sy=Math.max(0.05,Math.min(6,oi.height/ni.height));op0=1;}
        else if(!oi.hasData&&ni.hasData){sy=0.02;op0=0;}
        else{sy=1;op0=1;}
      }else if(mergedFrom&&mergedFrom.length>1){
        // Many-to-one target (e.g. Week bar receiving 7 daily bars): morph from constituent centroid
        const c=avgBox(mergedFrom);
        dx=c.left-ni.left;
        sx=Math.max(0.1,Math.min(6,c.width/ni.width));
        sy=ni.hasData?Math.max(0.1,Math.min(4,c.height/ni.height)):1;
        op0=0;
      }else if(splitFrom){
        // One-to-many child (e.g. Daily bar fanning out from its parent Week/Month bar!)
        const siblings=oldToNews.get(splitFrom.key)||[ni];
        const sibIdx=Math.max(0,siblings.indexOf(ni));
        delay=Math.min(48,sibIdx*6);
        dx=splitFrom.left-ni.left;
        sx=Math.max(0.08,Math.min(6,splitFrom.width/ni.width));
        sy=ni.hasData&&splitFrom.hasData?Math.max(0.08,Math.min(4,splitFrom.height/ni.height)):0.2;
        op0=0;
      }else if(leftAnchor&&ni.toMs<=prevRange.startMs){
        // Newly revealed to the LEFT (e.g. 7D -> 30D): enter smoothly alongside leftmost existing bar
        const stepsOut=Math.max(1,leftAnchor.newIdx-idx);
        const startLeft=leftAnchor.oi.left-stepsOut*enterPitch;
        dx=startLeft-ni.left;
        sx=Math.max(0.1,Math.min(4,leftAnchor.oi.width/ni.width));
        sy=ni.hasData&&prevRange.ceiling>0?Math.max(0.12,Math.min(2.4,nextRange.ceiling/prevRange.ceiling)):1;
        op0=0;
      }else if(rightAnchor&&ni.fromMs>=prevRange.endMs){
        // Newly revealed to the RIGHT
        const stepsOut=Math.max(1,idx-rightAnchor.newIdx);
        const startLeft=rightAnchor.oi.left+stepsOut*enterPitch;
        dx=startLeft-ni.left;
        sx=Math.max(0.1,Math.min(4,rightAnchor.oi.width/ni.width));
        sy=ni.hasData&&prevRange.ceiling>0?Math.max(0.12,Math.min(2.4,nextRange.ceiling/prevRange.ceiling)):1;
        op0=0;
      }else{
        // Disjoint time shift: stream in individually from the incoming side
        const order=disjointDir>0?idx:Math.max(0,nextItems.length-1-idx);
        delay=Math.round((order/Math.max(1,nextItems.length-1))*90);
        dx=disjointDir*disjointShift;
        sx=0.85;
        sy=ni.hasData&&prevRange.ceiling>0?Math.max(0.15,Math.min(2.2,nextRange.ceiling/prevRange.ceiling)):1;
        op0=0;
      }
      const frames=op0===1
        ? [{transform:`translate3d(${dx.toFixed(2)}px,${dy.toFixed(2)}px,0) scale(${sx.toFixed(4)},${sy.toFixed(4)})`,opacity:1},{transform:'translate3d(0,0,0) scale(1,1)',opacity:1}]
        : [{transform:`translate3d(${dx.toFixed(2)}px,${dy.toFixed(2)}px,0) scale(${sx.toFixed(4)},${sy.toFixed(4)})`,opacity:0},{offset:0.45,opacity:0.72},{transform:'translate3d(0,0,0) scale(1,1)',opacity:1}];
      const anim=el.animate(frames,{duration:SPAN_MORPH_MS,delay,easing:SPAN_EASE,fill:'both'});
      track(anim,SPAN_MORPH_MS+delay);
      moving.push({el,meta:ni});
      if(ni.labelText&&ni.labelLeft!==null&&ni.labelTop!==null){
        const lbl=node('span','motion-label',ni.labelText);
        lbl.style.left=`${ni.labelLeft}px`;lbl.style.top=`${ni.labelTop}px`;
        stage.append(lbl);
        const ldx=oi&&oi.labelLeft!==null?oi.labelLeft-ni.labelLeft:dx;
        const lop0=oi&&oi.labelText===ni.labelText?1:0;
        track(lbl.animate([
          {transform:`translate3d(${ldx.toFixed(2)}px,0,0)`,opacity:lop0},
          {transform:'translate3d(0,0,0)',opacity:1},
        ],{duration:SPAN_MORPH_MS,delay,easing:SPAN_EASE,fill:'both'}),SPAN_MORPH_MS+delay);
      }
    }

    plotEl.classList.add('is-morphing');
    plotEl.append(stage);
    const state={stage,anims,moving};
    chartMorphState=state;
    const finish=()=>{if(chartMorphState===state)stopChartMorph();};
    if(lastAnim)lastAnim.onfinish=finish;
    else finish();
    return true;
  }
  function renderChart({animate=false,direction=0,animateTableHeight=false}={}){
    if(!value)return;syncPalette();hideTooltip(true);highlightModel(null);
    const detailsTableWrap=$('details-table-wrap'),detailsTable=$('details-table');
    const prevTableH=!$('details').hidden&&detailsTableWrap?detailsTableWrap.getBoundingClientRect().height:0;
    const prevSnap=animate&&!reducedMotion.matches?captureChartSnapshot():null;
    if(!prevSnap)stopChartMorph();
    const buckets=[];let customGrouped=false,spanDays=0;
    if(period==='day'){const start=month(anchor,0),end=add(month(anchor,1),-1);for(let date=start;date<=end;date=add(date,1))buckets.push(totals(date,date,true));text('range-label',start.slice(0,7));}
    else if(period==='week'){const start=add(week(anchor),-11*7);for(let i=0;i<12;i++){const from=add(start,i*7);buckets.push(totals(from,add(from,6),true));}text('range-label',start.slice(5)+' – '+add(week(anchor),6).slice(5));}
    else if(period==='month'){for(let i=-11;i<=0;i++){const from=month(anchor,i);buckets.push(totals(from,add(month(from,1),-1),true));}text('range-label',buckets[0].from.slice(0,7)+' – '+month(anchor,0).slice(0,7));}
    else{
      ensureCustomRange();
      customFromInput.value=customFrom;customToInput.value=customTo;
      customFromInput.max=value.today;customToInput.max=value.today;
      customFromInput.setAttribute('aria-label',w('开始日期','Start date'));
      customToInput.setAttribute('aria-label',w('结束日期','End date'));
      spanDays=Math.max(1,Math.floor((Date.parse(customTo)-Date.parse(customFrom))/86400000)+1);
      if(spanDays<=180){for(let date=customFrom;date<=customTo;date=add(date,1))buckets.push(totals(date,date,true));}
      else{customGrouped=true;for(let date=customFrom;date<=customTo;date=add(date,7)){const to=add(date,6);buckets.push(totals(date,to>customTo?customTo:to,true));}}
      text('range-label',customFrom===customTo?customFrom:customFrom+' – '+customTo);
      text('custom-span',customGrouped?w(`${spanDays} 天（按周）`,`${spanDays}d (weekly)`):w(`${spanDays} 天`,`${spanDays}d`));
      const presetMap={'7':clampMinDate(add(value.today,-6)),'14':clampMinDate(add(value.today,-13)),'30':clampMinDate(add(value.today,-29)),'90':clampMinDate(add(value.today,-89)),all:value.firstDate||value.today};
      for(const btn of $('custom-presets').children){
        const p=btn.dataset.preset;
        btn.textContent=({7:w('近7天','7D'),14:w('近14天','14D'),30:w('近30天','30D'),90:w('近90天','90D'),all:w('全部','All')})[p];
        btn.setAttribute('aria-pressed',String(customTo===value.today&&customFrom===presetMap[p]));
      }
    }
    syncCustomBar(period==='custom',animate);
    applyBarGeometry(buckets.length,period==='custom');
    const displayModels=activeModels();
    $('next').disabled=period==='custom'?customTo>=value.today:period==='week'?week(anchor)>=week(value.today):anchor.slice(0,7)>=value.today.slice(0,7);$('legend').replaceChildren();
    for(const model of displayModels){const button=node('button',''),dot=node('i','dot');dot.style.setProperty('--model-color',color(model));button.append(dot,document.createTextNode(model));button.type='button';button.setAttribute('aria-pressed',String(!disabledModels.has(model)));button.addEventListener('click',()=>{if(disabledModels.has(model))disabledModels.delete(model);else disabledModels.add(model);renderChart({animate:true});});button.addEventListener('pointerenter',()=>highlightModel(disabledModels.has(model)?null:model));button.addEventListener('pointerleave',()=>highlightModel(null));$('legend').append(button);}
    const max=Math.max(1,...buckets.map(b=>b.total)),ceiling=max>1?Math.ceil(max/(10**Math.floor(Math.log10(max))))*10**Math.floor(Math.log10(max)):1;
    clearTimeout(chartAnimTimer);chartAnimTimer=null;
    const axisEl=$('axis'),plotEl=$('plot');
    axisEl.classList.remove('is-animating');plotEl.classList.remove('is-animating');
    axisEl.replaceChildren();plotEl.replaceChildren();
    for(let i=0;i<=4;i++){const label=node('span','',compact(ceiling*i/4));label.style.bottom=(19+(246-19)*i/4)+'px';axisEl.append(label);const line=node('i','grid-line');line.style.bottom=(19+(246-19)*i/4)+'px';plotEl.append(line);}
    const customLabelStep=period==='custom'?Math.max(1,Math.ceil(buckets.length/Math.max(6,Math.floor(Math.max(650,buckets.length*7)/76)))):1;
    const multiYear=period==='custom'&&customFrom.slice(0,4)!==customTo.slice(0,4);
    const shouldAnim=animate&&!reducedMotion.matches;
    const denom=Math.max(1,buckets.length-1);
    for(const [i,bucket]of buckets.entries()){
      const button=node('button','bar-column');button.type='button';button.dataset.from=bucket.from;button.dataset.to=bucket.to;const stack=node('div','stack');
      if(shouldAnim&&!prevSnap){
        const frac=direction<0?(buckets.length-1-i)/denom:i/denom;
        const d=`${Math.round(frac*120)}ms`;
        stack.style.setProperty('--d',d);
        button.style.setProperty('--d',d);
      }
      const segments=displayModels.filter(model=>bucket.models[model]?.total>0);
      // Continuous stack: rounding clips only its outer top corners. Internal
      // separators are inset, so small values and total heights remain exact.
      for(const [j,model]of segments.entries()){const r=bucket.models[model],bar=node('i','bar-segment'),height=r.total/ceiling*227;bar.dataset.model=model;bar.setAttribute('aria-hidden','true');bar.style.setProperty('--model-color',color(model));bar.style.height=height+'px';if(j&&height>=3)bar.style.boxShadow='inset 0 -1px 0 color-mix(in srgb,var(--pulse-background) 48%,transparent)';stack.append(bar);}
      if(!bucket.total)stack.append(node('i','empty-bar'));button.append(stack);
      if(period==='custom'){
        const showLabel=buckets.length<=10||i===0||i===buckets.length-1||(i%customLabelStep===0&&buckets.length-1-i>=Math.ceil(customLabelStep/2));
        if(showLabel){
          const prevYear=i>0?buckets[i-1].from.slice(0,4):null;
          const lbl=multiYear&&(i===0||bucket.from.slice(0,4)!==prevYear)?bucket.from.slice(2):bucket.from.slice(5);
          button.append(node('span','x-label',lbl));
        }
      }else if(period!=='day'||i%3===0||i===buckets.length-1){
        button.append(node('span','x-label',period==='day'?String(i+1):period==='week'?bucket.from.slice(5):bucket.from.slice(0,7)));
      }
      bindBucket(button,bucket);plotEl.append(button);
    }
    if(!buckets.some(b=>b.total))plotEl.append(node('div','chart-empty',w('暂无记录','No data')));
    const nextMeta=buckets.length?{startMs:parseDayMs(buckets[0].from),endMs:parseDayMs(buckets.at(-1).to)+86400000,ceiling,period}:null;
    lastChartMeta=nextMeta;
    if(shouldAnim){
      const morphed=prevSnap&&nextMeta?playChartMorph(prevSnap,nextMeta):false;
      if(morphed){
        axisEl.classList.add('is-animating');
        chartAnimTimer=setTimeout(()=>{chartAnimTimer=null;axisEl.classList.remove('is-animating');},400);
      }else{
        void plotEl.offsetWidth;
        plotEl.classList.add('is-animating');
        axisEl.classList.add('is-animating');
        chartAnimTimer=setTimeout(()=>{chartAnimTimer=null;plotEl.classList.remove('is-animating');axisEl.classList.remove('is-animating');},480);
      }
      if(direction!==0&&$('range-label').animate){
        const prevRL=rangeLabelAnim;rangeLabelAnim=null;prevRL?.cancel();
        const rlAnim=$('range-label').animate([
          {opacity:0,transform:`translate3d(${direction*10}px,0,0)`},
          {opacity:1,transform:'translate3d(0,0,0)'},
        ],{duration:200,easing:MOTION_EASE});
        rangeLabelAnim=rlAnim;
        rlAnim.onfinish=()=>{if(rangeLabelAnim===rlAnim)rangeLabelAnim=null;};
        rlAnim.oncancel=()=>{if(rangeLabelAnim===rlAnim)rangeLabelAnim=null;};
      }
    }
    $('table-head').replaceChildren(...[w('模型','Model'),w('总计','Total'),w('等效额度','API equiv.'),w('未缓存','Uncached'),w('缓存读','Cache read'),w('缓存写','Cache write'),w('输出','Output')].map(label=>node('th','',label)));
    const detailsTbody=$('table-body');
    stopFoldGroupsFor(detailsTbody);
    detailsTbody.replaceChildren();tableFoot.replaceChildren();
    const rangeTotals=totals(buckets[0].from,buckets.at(-1).to,true);
    const rangeCost=fmtCost(rangeTotals.costUsd);
    const summaryNodes=[node('strong','',compact(rangeTotals.total)+' Token'),node('i','row-sep'),node('span','',w(`${full(rangeTotals.requests)} 次请求`,`${full(rangeTotals.requests)} requests`))];
    if(rangeCost)summaryNodes.push(node('i','row-sep'),node('strong','',rangeCost));
    chartSummary.replaceChildren(...summaryNodes);
    const sortedModels=Object.entries(rangeTotals.models).sort((a,b)=>b[1].total-a[1].total);
    lastExpandableModels=sortedModels.filter(([,r])=>r.tiers&&r.tiers.size>1).map(([m])=>m);
    lastExpandableModelMeta.clear();
    syncExpandAllBtn();
    const hasRangeCost=rangeTotals.costUsd!==null;
    const sumRow={total:0,costUsd:0,uncached:0,cacheRead:0,cacheWrite:0,output:0};
    for(const [model,r]of sortedModels){
      const tiers=[...(r.tiers?.values()||[])].sort((a,b)=>TIER_ORDER.indexOf(a.tier)-TIER_ORDER.indexOf(b.tier));
      const expandable=tiers.length>1;
      const expanded=expandable&&expandedModels.has(model);
      const row=node('tr',expandable?'model-parent':''),label=node('td',''),dot=node('span','dot');
      dot.style.setProperty('--model-color',color(model));
      if(expandable){
        lastExpandableModelMeta.set(model,{tiers,parentCostUsd:r.costUsd,hasRangeCost});
        row.dataset.expanded=String(expanded);
        row.dataset.model=model;
        row.tabIndex=0;
        row.setAttribute('aria-expanded',String(expanded));
        const toggle=()=>{
          const nextOpen=!expandedModels.has(model);
          if(nextOpen)expandedModels.add(model);else expandedModels.delete(model);
          syncExpandAllBtn();
          setTableFoldGroup(detailsTbody,row,model,nextOpen,()=>buildModelTierRows(model,tiers,r.costUsd,hasRangeCost),{animate:true});
        };
        row.addEventListener('click',toggle);
        row.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle();}});
        label.append(node('span','fold-caret','▸'));
      }else if(lastExpandableModels.length){
        label.append(node('span','fold-spacer',''));
      }
      label.append(dot,document.createTextNode(model));
      if(expandable)label.append(node('span','variant-tag',String(tiers.length)));
      else if(tiers.length===1&&tiers[0].tier!=='default')label.append(node('span','variant-tag',tierLabel(tiers[0].tier)));
      const costCell=node('td','',hasRangeCost?fmtCost(r.costUsd):'—');
      if(rangeTotals.costUsd>0&&typeof r.costUsd==='number')costCell.title=`${fmtCost(r.costUsd)} (${(r.costUsd/rangeTotals.costUsd*100).toFixed(1)}%)`;
      row.append(label,node('td','',full(r.total)),costCell,...[r.uncached,r.cacheRead,r.cacheWrite,r.output].map(n=>node('td','',full(n))));
      detailsTbody.append(row);
      if(expanded){
        detailsTbody.append(...buildModelTierRows(model,tiers,r.costUsd,hasRangeCost));
      }
      for(const k of Object.keys(sumRow))sumRow[k]+=r[k]||0;
    }
    if(sortedModels.length){
      const frow=node('tr','');
      frow.append(node('td','',w('合计','Total')),node('td','',full(sumRow.total)),node('td','',rangeTotals.costUsd!==null?fmtCost(sumRow.costUsd):'—'),...[sumRow.uncached,sumRow.cacheRead,sumRow.cacheWrite,sumRow.output].map(n=>node('td','',full(n))));
      tableFoot.append(frow);
    }
    syncContainerHeight(detailsTableWrap,detailsTable,prevTableH,{animate:animate||animateTableHeight,duration:animateTableHeight?260:320,clampVisible:true});
    for(const b of view.querySelectorAll('[data-period]'))b.setAttribute('aria-pressed',String(b.dataset.period===period));
  }
  function aggregateProjectsForRange(range){
    const metaByKey=new Map((value?.projects||[]).map(p=>[p.key,p]));
    const hasCost=typeof value?.totalCostUsd==='number';
    if(range==='all'){
      return (value?.projects||[]).filter(p=>p.total>0).map(p=>({
        key:p.key,
        name:p.unassigned?null:(p.displayName||p.name||null),
        unassigned:Boolean(p.unassigned),
        conversations:p.conversations||0,
        requests:p.requests||0,
        total:p.total||0,
        uncached:p.uncached||0,
        cacheRead:p.cacheRead||0,
        cacheWrite:p.cacheWrite||0,
        output:p.output||0,
        costUsd:hasCost?(p.costUsd??0):null,
        lastDate:p.lastDate||null,
        models:p.models||{},
      }));
    }
    const today=value?.today||'';
    const wStart=today?week(today):'';
    const mPrefix=today?today.slice(0,7):'';
    const matchDay=d=>range==='today'?d.date===today:range==='week'?(d.date>=wStart&&d.date<=today):(d.date.slice(0,7)===mPrefix&&d.date<=today);
    const agg=new Map();
    let hasDayProjects=false;
    for(const day of value?.days||[]){
      if(!matchDay(day)||!day.projects)continue;
      hasDayProjects=true;
      for(const [pKey,dp]of Object.entries(day.projects)){
        let entry=agg.get(pKey);
        if(!entry){
          const m=metaByKey.get(pKey);
          entry={key:pKey,name:m?.unassigned?null:(m?.displayName||m?.name||null),unassigned:Boolean(m?.unassigned||pKey==='__unassigned__'),
            conversations:0,requests:0,total:0,uncached:0,cacheRead:0,cacheWrite:0,output:0,costUsd:hasCost?0:null,lastDate:null,models:{}};
          agg.set(pKey,entry);
        }
        entry.requests+=dp.requests||0;entry.total+=dp.total||0;
        entry.uncached+=dp.uncached||0;entry.cacheRead+=dp.cacheRead||0;entry.cacheWrite+=dp.cacheWrite||0;entry.output+=dp.output||0;
        if(hasCost)entry.costUsd+=(dp.costUsd||0);
        if(!entry.lastDate||day.date>entry.lastDate)entry.lastDate=day.date;
        for(const [rawModel,mb]of Object.entries(dp.models||{})){
          const target=entry.models[rawModel]||(entry.models[rawModel]={total:0,requests:0,uncached:0,cacheRead:0,cacheWrite:0,output:0,costUsd:0});
          target.total+=mb.total||0;target.requests+=mb.requests||0;target.uncached+=mb.uncached||0;target.cacheRead+=mb.cacheRead||0;target.cacheWrite+=mb.cacheWrite||0;target.output+=mb.output||0;target.costUsd+=mb.costUsd||0;
        }
      }
    }
    if(!hasDayProjects&&(value?.projects||[]).length){
      const tokKey=range==='today'?'todayTokens':range==='week'?'weekTokens':'monthTokens';
      const costKey=range==='today'?'todayCostUsd':range==='week'?'weekCostUsd':'monthCostUsd';
      for(const p of value.projects){
        const tok=p[tokKey]||0;
        if(tok<=0)continue;
        agg.set(p.key,{
          key:p.key,name:p.unassigned?null:(p.displayName||p.name||null),unassigned:Boolean(p.unassigned),
          conversations:0,requests:0,total:tok,uncached:0,cacheRead:0,cacheWrite:0,output:0,
          costUsd:hasCost?(p[costKey]??0):null,lastDate:p.lastDate||null,models:{},
        });
      }
    }
    return [...agg.values()].filter(p=>p.total>0).sort((a,b)=>b.total-a.total||b.requests-a.requests||(a.name||'').localeCompare(b.name||''));
  }
  function stopProjMorph(){
    if(projMorphState){
      for(const a of projMorphState.anims)a.cancel();
      projMorphState.stage?.remove();
      projMorphState=null;
    }
  }
  function captureProjSnapshot(){
    const wrapEl=$('proj-table-wrap'),tbody=$('proj-table-body'),tableEl=$('proj-table');
    if(!wrapEl||!tbody||!tableEl||$('projects').hidden||wrapEl.hidden)return null;
    const wrapRect=wrapEl.getBoundingClientRect();
    if(wrapRect.width<40||wrapRect.height<20)return null;
    const rows=[...tbody.querySelectorAll('tr[data-project]')];
    if(!rows.length){stopProjMorph();return null;}
    const items=[];
    for(const tr of rows){
      const key=tr.dataset.project;if(!key)continue;
      const r=tr.getBoundingClientRect();
      const bar=tr.querySelector('.proj-bar-fill');
      const barW=bar?bar.getBoundingClientRect().width:0;
      const ghostTable=document.createElement('table');
      ghostTable.className='table proj-table motion-proj-row';
      const gb=document.createElement('tbody');
      const trClone=tr.cloneNode(true);
      trClone.removeAttribute('tabindex');
      const origCells=[...tr.children],cloneCells=[...trClone.children];
      for(let i=0;i<origCells.length;i++){
        if(cloneCells[i])cloneCells[i].style.width=`${origCells[i].getBoundingClientRect().width}px`;
      }
      gb.append(trClone);ghostTable.append(gb);
      items.push({key,top:r.top-wrapRect.top+wrapEl.scrollTop,height:r.height,barW,ghostTable});
    }
    stopProjMorph();
    return items.length?{items,wrapHeight:wrapRect.height}:null;
  }
  function playProjMorph(prevSnap){
    const wrapEl=$('proj-table-wrap'),tbody=$('proj-table-body');
    if(!prevSnap||!wrapEl||!tbody||reducedMotion.matches||!wrapEl.animate)return false;
    const wrapRect=wrapEl.getBoundingClientRect();
    if(wrapRect.width<40)return false;
    const rows=[...tbody.querySelectorAll('tr[data-project]')];
    const oldByKey=new Map(prevSnap.items.map(i=>[i.key,i]));
    const newByKey=new Map();
    const anims=[];
    const opts={duration:SPAN_MORPH_MS,easing:SPAN_EASE};
    let avgDy=0,matchCount=0;
    for(const tr of rows){
      const key=tr.dataset.project;if(!key)continue;
      const r=tr.getBoundingClientRect();
      const top=r.top-wrapRect.top+wrapEl.scrollTop;
      const bar=tr.querySelector('.proj-bar-fill');
      const barW=bar?bar.getBoundingClientRect().width:0;
      newByKey.set(key,{tr,top,bar,barW});
      const oi=oldByKey.get(key);
      if(oi){avgDy+=top-oi.top;matchCount++;}
    }
    if(matchCount)avgDy/=matchCount;
    else avgDy=12;
    for(const [key,ni]of newByKey.entries()){
      const oi=oldByKey.get(key);
      if(oi){
        const dy=oi.top-ni.top;
        if(Math.abs(dy)>0.5){
          anims.push(ni.tr.animate([{transform:`translate3d(0,${dy.toFixed(2)}px,0)`},{transform:'translate3d(0,0,0)'}],opts));
        }
        if(ni.bar&&ni.barW>1&&oi.barW>0){
          const sx=Math.max(0.02,Math.min(8,oi.barW/ni.barW));
          if(Math.abs(sx-1)>0.01){
            anims.push(ni.bar.animate([{transform:`scaleX(${sx.toFixed(4)})`},{transform:'scaleX(1)'}],opts));
          }
        }
      }else{
        anims.push(ni.tr.animate([{transform:'translate3d(0,12px,0)',opacity:0},{transform:'translate3d(0,0,0)',opacity:1}],opts));
        if(ni.bar){
          anims.push(ni.bar.animate([{transform:'scaleX(0.04)'},{transform:'scaleX(1)'}],opts));
        }
      }
    }
    let stage=null;
    const drift=Math.max(-24,Math.min(24,avgDy||12));
    for(const oi of prevSnap.items){
      if(newByKey.has(oi.key))continue;
      if(!stage){stage=node('div','proj-motion-stage');stage.setAttribute('aria-hidden','true');}
      oi.ghostTable.style.top=`${oi.top}px`;
      stage.append(oi.ghostTable);
      anims.push(oi.ghostTable.animate([
        {transform:'translate3d(0,0,0)',opacity:1},
        {offset:0.45,opacity:0.62},
        {transform:`translate3d(0,${drift.toFixed(2)}px,0)`,opacity:0},
      ],opts));
    }
    if(!anims.length){stage?.remove();return false;}
    if(stage)wrapEl.append(stage);
    const state={stage,anims};
    projMorphState=state;
    const finish=()=>{if(projMorphState===state)stopProjMorph();};
    anims[anims.length-1].onfinish=finish;
    return true;
  }
  function renderProjects({animate=false,animateHeight=false}={}){
    if(!value)return;
    const emptyEl=$('proj-empty'),wrapEl=$('proj-table-wrap'),tableEl=$('proj-table');
    const prevWrapH=!$('projects').hidden&&wrapEl&&!wrapEl.hidden?wrapEl.getBoundingClientRect().height:0;
    const prevSnap=animate&&!reducedMotion.matches?captureProjSnapshot():null;
    if(!prevSnap)stopProjMorph();
    syncPalette();
    text('proj-title',w('按项目统计','By project'));
    const rangeLabels={today:w('今日','Today'),week:w('本周','Week'),month:w('本月','Month'),all:w('累计','All')};
    for(const b of view.querySelectorAll('[data-proj-period]')){
      b.textContent=rangeLabels[b.dataset.projPeriod]||b.dataset.projPeriod;
      b.setAttribute('aria-pressed',String(b.dataset.projPeriod===projPeriod));
    }
    const items=aggregateProjectsForRange(projPeriod);
    const totalTok=items.reduce((s,p)=>s+p.total,0);
    const totalReqs=items.reduce((s,p)=>s+p.requests,0);
    const hasCost=items.some(p=>typeof p.costUsd==='number');
    const totalCost=hasCost?items.reduce((s,p)=>s+(p.costUsd||0),0):null;
    const namedCount=items.filter(p=>!p.unassigned).length;
    const subParts=[];
    if(items.length){
      subParts.push(w(`${namedCount||items.length} 个项目`,`${namedCount||items.length} projects`));
      if(totalTok>0)subParts.push(compact(totalTok)+' Token');
      if(totalReqs>0)subParts.push(w(`${full(totalReqs)} 次请求`,`${full(totalReqs)} req`));
      if(totalCost!==null)subParts.push(fmtCost(totalCost));
      setMeta($('proj-sub'),subParts);
    }else{
      $('proj-sub').classList.remove('meta-row');
      text('proj-sub','');
    }
    clearTimeout(projAnimTimer);projAnimTimer=null;
    tableEl.classList.remove('is-animating');
    if(!items.length){
      stopProjMorph();stopHeightAnim(wrapEl);
      emptyEl.hidden=false;wrapEl.hidden=true;
      text('proj-empty',projPeriod==='all'?w('暂无项目用量记录，同步对话后会自动归类','No project usage yet — projects appear automatically as conversations sync'):w('该时间段暂无项目记录','No project activity in this range'));
      return;
    }
    emptyEl.hidden=true;wrapEl.hidden=false;
    $('proj-table-head').replaceChildren(...[w('项目','Project'),w('占比','Share'),w('总计','Total'),w('等效额度','API equiv.'),w('缓存命中','Cache hit'),w('请求','Req'),w('最近活跃','Last active')].map(label=>node('th','',label)));
    const tbody=$('proj-table-body'),tfoot=$('proj-table-foot');
    stopFoldGroupsFor(tbody);
    tbody.replaceChildren();tfoot.replaceChildren();
    const maxTok=Math.max(1,items[0]?.total||1);
    const shouldAnim=animate&&!reducedMotion.matches;
    const fmtHit=(u,r)=>u+r>0?`${(r/(u+r)*100).toFixed(1)}%`:'—';
    const buildProjModelRows=(projKey,modelRows,projTotal)=>{
      const out=[];
      for(const m of modelRows){
        const mtr=node('tr','proj-model-row');
        mtr.dataset.foldOwner=projKey;
        const mWrap=node('span','proj-model-name');
        const mDot=node('i','dot');mDot.style.setProperty('--model-color',color(m.model));
        mWrap.append(mDot,document.createTextNode(m.model));
        const mShare=projTotal>0?`${(m.total/projTotal*100).toFixed(1)}%`:'0.0%';
        mtr.append(
          makeFoldCell(mWrap),
          makeFoldCell(mShare),
          makeFoldCell(compact(m.total),`${full(m.total)} Token`),
          makeFoldCell(hasCost?fmtCost(m.costUsd):'—'),
          makeFoldCell(fmtHit(m.uncached,m.cacheRead)),
          makeFoldCell(full(m.requests)),
          makeFoldCell('—'),
        );
        out.push(mtr);
      }
      return out;
    };
    const anyExpandable=items.some(p=>Object.keys(p.models||{}).length>0);
    tableEl.dataset.expandable=String(anyExpandable);
    const sumAll={total:0,costUsd:0,uncached:0,cacheRead:0,requests:0};
    const rangeLabelText=rangeLabels[projPeriod]||projPeriod;
    for(const [idx,p]of items.entries()){
      const canonicalModels=new Map();
      for(const [rawM,mb]of Object.entries(p.models||{})){
        const cm=canonicalName(rawM);
        const cur=canonicalModels.get(cm)||{model:cm,total:0,requests:0,uncached:0,cacheRead:0,output:0,costUsd:0};
        cur.total+=mb.total||0;cur.requests+=mb.requests||0;cur.uncached+=mb.uncached||0;cur.cacheRead+=mb.cacheRead||0;cur.output+=mb.output||0;cur.costUsd+=mb.costUsd||0;
        canonicalModels.set(cm,cur);
      }
      const modelRows=[...canonicalModels.values()].filter(m=>m.total>0).sort((a,b)=>b.total-a.total);
      const modelMap=Object.fromEntries(modelRows.map(m=>[m.model,m]));
      const expandable=modelRows.length>0;
      const expanded=expandable&&expandedProjects.has(p.key);
      const tr=node('tr',expandable?'model-parent':'');
      tr.dataset.project=p.key;
      if(shouldAnim&&!prevSnap)tr.style.setProperty('--d',`${Math.min(180,idx*24)}ms`);
      const nameTd=node('td','');
      const wrap=node('div','proj-name-wrap');
      const line=node('div','proj-name-line');
      if(expandable){
        tr.dataset.expanded=String(expanded);
        tr.tabIndex=0;
        tr.setAttribute('aria-expanded',String(expanded));
        const toggle=()=>{
          hideTooltip(false);
          const nextOpen=!expandedProjects.has(p.key);
          if(nextOpen)expandedProjects.add(p.key);else expandedProjects.delete(p.key);
          setTableFoldGroup(tbody,tr,p.key,nextOpen,()=>buildProjModelRows(p.key,modelRows,p.total),{animate:true});
        };
        tr.addEventListener('click',toggle);
        tr.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle();}});
        line.append(node('span','fold-caret','▸'));
      }else if(anyExpandable){
        line.append(node('span','fold-spacer',''));
      }
      const displayLabel=p.unassigned?w('未关联项目','No project'):(p.name||p.key);
      const nameSpan=node('span','proj-name-text'+(p.unassigned?' unassigned':''),displayLabel);
      nameSpan.title=displayLabel;
      line.append(makeProjectIcon(p.unassigned),nameSpan);
      if(projPeriod==='all'&&p.conversations>0){
        line.append(node('span','variant-tag',w(`${p.conversations} 会话`,`${p.conversations} chat${p.conversations===1?'':'s'}`)));
      }
      const sharePct=totalTok>0?`${(p.total/totalTok*100).toFixed(1)}%`:'0.0%';
      const barHit=node('div','proj-bar-hit');
      const barTrack=node('div','proj-bar-track');
      const barFill=node('div','proj-bar-fill');
      barFill.style.width=`${Math.max(2,Math.min(100,(p.total/maxTok)*100)).toFixed(1)}%`;
      if(shouldAnim&&!prevSnap)barFill.style.setProperty('--d',`${Math.min(200,idx*28)}ms`);
      populateModelSegments(barFill,modelMap,p.total);
      barTrack.append(barFill);
      barHit.append(barTrack);
      if(modelRows.length){
        const projTipBucket={
          title:`${displayLabel} · ${rangeLabelText}`,
          from:p.lastDate||value.today,to:p.lastDate||value.today,
          total:p.total,requests:p.requests,costUsd:p.costUsd,
          subExtra:w(`占比 ${sharePct}`,`${sharePct} share`),
          models:modelMap,
        };
        bindProjBarTooltip(barHit,barFill,projTipBucket);
      }
      wrap.append(line,barHit);
      nameTd.append(wrap);
      const totCell=node('td','',compact(p.total));totCell.title=`${full(p.total)} Token`;
      const costCell=node('td','',typeof p.costUsd==='number'?fmtCost(p.costUsd):'—');
      if(totalCost>0&&typeof p.costUsd==='number')costCell.title=`${fmtCost(p.costUsd)} (${(p.costUsd/totalCost*100).toFixed(1)}%)`;
      const hitCell=node('td','',fmtHit(p.uncached,p.cacheRead));
      const reqCell=node('td','',p.requests>0?full(p.requests):'—');
      const dateCell=node('td','',p.lastDate||'—');
      tr.append(nameTd,node('td','',sharePct),totCell,costCell,hitCell,reqCell,dateCell);
      tbody.append(tr);
      if(expanded){
        tbody.append(...buildProjModelRows(p.key,modelRows,p.total));
      }
      sumAll.total+=p.total;sumAll.costUsd+=p.costUsd||0;sumAll.uncached+=p.uncached;sumAll.cacheRead+=p.cacheRead;sumAll.requests+=p.requests;
    }
    const frow=node('tr','');
    const fTot=node('td','',compact(sumAll.total));fTot.title=`${full(sumAll.total)} Token`;
    frow.append(node('td','',w('合计','Total')),node('td','','100%'),fTot,node('td','',hasCost?fmtCost(sumAll.costUsd):'—'),node('td','',fmtHit(sumAll.uncached,sumAll.cacheRead)),node('td','',sumAll.requests>0?full(sumAll.requests):'—'),node('td','','—'));
    tfoot.append(frow);
    if(shouldAnim){
      const morphed=prevSnap?playProjMorph(prevSnap):false;
      if(morphed){
        syncContainerHeight(wrapEl,tableEl,prevSnap.wrapHeight,{animate:true,duration:SPAN_MORPH_MS,clampVisible:true});
      }else{
        syncContainerHeight(wrapEl,tableEl,prevWrapH,{animate:Boolean(prevSnap),duration:SPAN_MORPH_MS,clampVisible:true});
        void tableEl.offsetWidth;
        tableEl.classList.add('is-animating');
        projAnimTimer=setTimeout(()=>{projAnimTimer=null;tableEl.classList.remove('is-animating');},480);
      }
    }else{
      syncContainerHeight(wrapEl,tableEl,prevWrapH,{animate:animateHeight,duration:260,clampVisible:true});
    }
  }
  function simulatedRate(pricing,shares,cacheHit){
    if(!pricing)return null;
    const outShare=Math.min(0.5,Math.max(0.005,shares?.output??0.015));
    const inShare=1-outShare;
    const h=Math.max(0,Math.min(0.99,cacheHit));
    const cost=inShare*(1-h)*pricing.input+inShare*h*pricing.cacheRead+outShare*pricing.output;
    return Number.isFinite(cost)&&cost>0?cost:null;
  }
  const EST_ODO_EASE='cubic-bezier(0.22, 1, 0.36, 1)';
  const estWindowCards=new Map(),estTableRows=new Map();
  let estRenderedGroupId=null;
  function parseEstScaledNum(str){
    if(!str)return NaN;
    const m=String(str).replace(/,/g,'').match(/^(\d+(?:\.\d+)?)([KMB])?$/i);
    if(!m)return NaN;
    const base=parseFloat(m[1]);
    const mul=m[2]?({K:1e3,M:1e6,B:1e9}[m[2].toUpperCase()]||1):1;
    return base*mul;
  }
  function updateEstOdoNum(box,numStr,cellH,doAnim,delay=0,fallbackDir=1){
    box.style.setProperty('--odo-h',`${cellH}px`);
    const prevStr=box._numText;
    if(prevStr===numStr&&box._liveEl?.isConnected)return;
    const prevVal=box._numVal;
    const nextVal=parseEstScaledNum(numStr);
    let live=box._liveEl;
    if(!live||!live.isConnected){
      box.replaceChildren();
      live=node('span','est-odo-live',numStr);
      box.append(live);
      box._liveEl=live;
      box._numText=numStr;
      box._numVal=nextVal;
      return;
    }
    const prevW=doAnim&&!reducedMotion.matches?box.getBoundingClientRect().width:0;
    if(box._ghostAnim){box._ghostAnim.cancel();box._ghostAnim=null;}
    if(box._liveAnim){box._liveAnim.cancel();box._liveAnim=null;}
    if(box._wAnim){box._wAnim.cancel();box._wAnim=null;box.style.width='';}
    box._ghostEl?.remove();box._ghostEl=null;
    live.textContent=numStr;
    box._numText=numStr;
    box._numVal=nextVal;
    if(!doAnim||reducedMotion.matches||!prevStr||prevStr===numStr||!box.animate)return;
    // Value increased -> roll UP (sign = +1); value decreased -> roll DOWN (sign = -1).
    const sign=Number.isFinite(prevVal)&&Number.isFinite(nextVal)&&nextVal!==prevVal
      ?(nextVal>prevVal?1:-1)
      :(fallbackDir>=0?1:-1);
    const nextW=live.getBoundingClientRect().width;
    if(prevW>0&&nextW>0&&Math.abs(nextW-prevW)>0.5){
      const wAnim=box.animate([{width:`${prevW.toFixed(2)}px`},{width:`${nextW.toFixed(2)}px`}],{duration:240,delay,easing:EST_ODO_EASE});
      box._wAnim=wAnim;
      wAnim.onfinish=()=>{if(box._wAnim===wAnim)box._wAnim=null;};
      wAnim.oncancel=()=>{if(box._wAnim===wAnim)box._wAnim=null;};
    }
    const ghost=document.createElement('i');
    ghost.className='est-odo-ghost';
    ghost.dataset.ghost=prevStr;
    ghost.setAttribute('aria-hidden','true');
    box.append(ghost);
    box._ghostEl=ghost;
    const travel=Math.round(cellH*0.92);
    const gAnim=ghost.animate([
      {offset:0,opacity:1,transform:'translate3d(0,0,0)',filter:'none'},
      {offset:0.35,opacity:0.45,filter:'url(#est-smear-soft)'},
      {offset:1,opacity:0,transform:`translate3d(0,${-sign*travel}px,0)`,filter:'none'},
    ],{duration:220,delay,easing:EST_ODO_EASE,fill:'both'});
    box._ghostAnim=gAnim;
    const clearGhost=()=>{if(box._ghostEl===ghost){ghost.remove();box._ghostEl=null;box._ghostAnim=null;}};
    gAnim.onfinish=clearGhost;gAnim.oncancel=clearGhost;
    const lAnim=live.animate([
      {offset:0,opacity:0,transform:`translate3d(0,${sign*travel}px,0)`,filter:'none'},
      {offset:0.3,opacity:0.85,filter:'url(#est-smear-soft)'},
      {offset:0.82,opacity:1,filter:'none'},
      {offset:1,opacity:1,transform:'translate3d(0,0,0)',filter:'none'},
    ],{duration:250,delay,easing:EST_ODO_EASE,fill:delay>0?'backwards':'none'});
    box._liveAnim=lAnim;
    lAnim.onfinish=()=>{if(box._liveAnim===lAnim)box._liveAnim=null;};
    lAnim.oncancel=()=>{if(box._liveAnim===lAnim)box._liveAnim=null;};
  }
  function playEstSlide(hostEl,liveEl,prevStr,nextStr,{animate=false,dir=1,axis='y',alignRight=false,delay=0}={}){
    if(hostEl._ghostAnim){hostEl._ghostAnim.cancel();hostEl._ghostAnim=null;}
    if(hostEl._liveAnim){hostEl._liveAnim.cancel();hostEl._liveAnim=null;}
    hostEl._ghostEl?.remove();hostEl._ghostEl=null;
    if(!animate||reducedMotion.matches||!hostEl.animate||!prevStr||prevStr===nextStr)return;
    const ghost=document.createElement('i');
    ghost.className='est-slide-ghost'+(alignRight?' align-right':'');
    ghost.dataset.ghost=prevStr;
    ghost.setAttribute('aria-hidden','true');
    hostEl.append(ghost);
    hostEl._ghostEl=ghost;
    const dist=axis==='x'?8:6;
    const outTx=axis==='x'?`translate3d(${-dir*dist}px,0,0)`:`translate3d(0,${-dir*dist}px,0)`;
    const inTx=axis==='x'?`translate3d(${dir*dist}px,0,0)`:`translate3d(0,${dir*dist}px,0)`;
    const gAnim=ghost.animate([{opacity:1,transform:'translate3d(0,0,0)'},{opacity:0,transform:outTx}],{duration:175,delay,easing:MOTION_EASE,fill:'both'});
    hostEl._ghostAnim=gAnim;
    const clearGhost=()=>{if(hostEl._ghostEl===ghost){ghost.remove();hostEl._ghostEl=null;hostEl._ghostAnim=null;}};
    gAnim.onfinish=clearGhost;gAnim.oncancel=clearGhost;
    if(liveEl?.animate){
      const lAnim=liveEl.animate([{opacity:0,transform:inTx},{opacity:1,transform:'translate3d(0,0,0)'}],{duration:225,delay,easing:MOTION_EASE,fill:delay>0?'backwards':'none'});
      hostEl._liveAnim=lAnim;
      lAnim.onfinish=()=>{if(hostEl._liveAnim===lAnim)hostEl._liveAnim=null;};
      lAnim.oncancel=()=>{if(hostEl._liveAnim===lAnim)hostEl._liveAnim=null;};
    }
  }
  function setEstSlideText(hostEl,nextStr,{animate=false,dir=1,axis='y',alignRight=false,delay=0}={}){
    const s=String(nextStr??'');
    const prev=hostEl._plainText;
    if(prev===s&&hostEl._mode==='text')return;
    let live=hostEl._liveSpan;
    if(hostEl._mode!=='text'||!live||!live.isConnected){
      hostEl.replaceChildren();
      live=node('span','est-slide-live',s);
      hostEl.append(live);
      hostEl._liveSpan=live;
      hostEl._mode='text';
      hostEl._odoSlots=null;
    }else if(live.textContent!==s){
      live.textContent=s;
    }
    hostEl._plainText=s;
    playEstSlide(hostEl,live,prev,s,{animate,dir,axis,alignRight,delay});
  }
  // Splits strings like "~16.4M / ~180M / ~4.2M" into persistent digit-rolling slots + text glue.
  function renderEstOdoValue(hostEl,rawStr,{cellH=16,animate=false,dir=1,alignRight=false,delay=0}={}){
    const s=String(rawStr??'—');
    const prev=hostEl._plainText;
    if(prev===s&&hostEl.childElementCount>0)return;
    const hasDigits=/\d/.test(s);
    if(!hasDigits){
      setEstSlideText(hostEl,s,{animate,dir,alignRight,delay});
      return;
    }
    // Match each complete number + optional K/M/B suffix as one unified rolling reel; ignore '/1M'.
    const parts=s.split(/((?<!\/)\d[\d,]*(?:\.\d+)?[KMB]?)/);
    const numCount=Math.floor(parts.length/2);
    const canRoll=Boolean(animate&&prev&&/\d/.test(prev)&&hostEl._mode==='odo'&&hostEl._odoSlots?.nums.length===numCount);
    if(hostEl._mode!=='odo'||hostEl._odoSlots?.nums.length!==numCount){
      const prevNums=prev?[...String(prev).matchAll(/(?<!\/)\d[\d,]*(?:\.\d+)?[KMB]?/g)].map(m=>m[0]):[];
      hostEl.replaceChildren();
      const wrap=node('span','est-odo-line');
      wrap.style.setProperty('--odo-h',`${cellH}px`);
      const texts=[],nums=[];
      for(let i=0;i<parts.length;i++){
        if(i%2===0){
          const tSpan=node('span','est-odo-txt',parts[i]);
          texts.push(tSpan);
          wrap.append(tSpan);
        }else{
          const nBox=node('span','est-odo-num');
          const slotIdx=(i-1)/2;
          nums.push(nBox);
          wrap.append(nBox);
          if(animate&&prevNums[slotIdx]&&prevNums[slotIdx]!==parts[i]){
            updateEstOdoNum(nBox,prevNums[slotIdx],cellH,false,0,dir);
            updateEstOdoNum(nBox,parts[i],cellH,true,delay+slotIdx*18,dir);
          }else{
            updateEstOdoNum(nBox,parts[i],cellH,false,0,dir);
          }
        }
      }
      hostEl.append(wrap);
      hostEl._mode='odo';
      hostEl._odoSlots={wrap,texts,nums};
      hostEl._liveSpan=wrap;
      hostEl._plainText=s;
      if(animate&&prev&&prev!==s&&!prevNums.length){
        playEstSlide(hostEl,wrap,prev,s,{animate:true,dir,alignRight,delay});
      }
      return;
    }
    if(hostEl._ghostEl){hostEl._ghostAnim?.cancel();hostEl._ghostEl.remove();hostEl._ghostEl=null;}
    const {texts,nums}=hostEl._odoSlots;
    for(let i=0;i<texts.length;i++){
      const nextT=parts[i*2]||'';
      if(texts[i].textContent!==nextT){
        texts[i].textContent=nextT;
        if(canRoll&&!reducedMotion.matches&&texts[i].animate){
          texts[i].animate([{opacity:.4,transform:`translateY(${dir*2.5}px)`},{opacity:1,transform:'translateY(0)'}],{duration:185,delay,easing:MOTION_EASE});
        }
      }
    }
    for(let i=0;i<nums.length;i++){
      updateEstOdoNum(nums[i],parts[i*2+1],cellH,canRoll,delay+i*18,dir);
    }
    hostEl._plainText=s;
  }
  function renderEstPairValue(hostEl,leftStr,rightStr,{animate=false,dir=1,delay=0}={}){
    const sig=`${leftStr}||${rightStr}`;
    const prev=hostEl._plainText;
    if(prev===sig&&hostEl._mode==='pair')return;
    if(hostEl._mode!=='pair'||!hostEl._pairLeft?.isConnected){
      const prevFlat=prev?prev.replace('||',' | '):'';
      hostEl.replaceChildren();
      const wrap=node('span','est-odo-line');
      const lSpan=node('span',''),sep=node('i','row-sep'),rSpan=node('span','');
      wrap.append(lSpan,sep,rSpan);
      hostEl.append(wrap);
      hostEl._mode='pair';hostEl._pairLeft=lSpan;hostEl._pairRight=rSpan;hostEl._liveSpan=wrap;hostEl._odoSlots=null;
      renderEstOdoValue(lSpan,leftStr,{cellH:16,animate:false});
      renderEstOdoValue(rSpan,rightStr,{cellH:16,animate:false});
      hostEl._plainText=sig;
      if(animate&&prevFlat){
        playEstSlide(hostEl,wrap,prevFlat,`${leftStr} | ${rightStr}`,{animate:true,dir,alignRight:true,delay});
      }
      return;
    }
    renderEstOdoValue(hostEl._pairLeft,leftStr,{cellH:16,animate,dir,delay});
    renderEstOdoValue(hostEl._pairRight,rightStr,{cellH:16,animate,dir,delay:delay+20});
    hostEl._plainText=sig;
  }
  function renderEstMetaSub(subEl,parts,{animate=false,dir=1}={}){
    const clean=parts.filter(Boolean);
    if(!clean.length){
      subEl.classList.remove('meta-row');
      subEl._metaItems=null;
      setEstSlideText(subEl,'',{animate:false});
      return;
    }
    if(clean.length===1&&!/^\$|\d+%/.test(clean[0])){
      subEl.classList.remove('meta-row');
      subEl._metaItems=null;
      setEstSlideText(subEl,clean[0],{animate,dir});
      return;
    }
    const prevSig=subEl._plainText||'';
    const nextSig=clean.join(' | ');
    if(prevSig===nextSig&&subEl._mode==='meta'&&subEl._metaItems?.length===clean.length)return;
    subEl.classList.add('meta-row');
    // Key items by semantic role ('model', 'rate', 'cache') so switching Mix <-> Single rolls rate & cache!
    const classify=p=>/\/1M\b/i.test(p)?'rate':/%/.test(p)?'cache':'model';
    const prevMap=subEl._metaMap||new Map();
    const nextMap=new Map();
    const items=[];
    for(const [idx,part] of clean.entries()){
      const role=classify(part);
      let item=prevMap.get(role);
      const isNew=!item;
      if(!item){
        item=node('span','meta-item');
      }
      nextMap.set(role,item);
      items.push(item);
      if(role==='model'){
        setEstSlideText(item,part,{animate:animate&&!isNew,dir,axis:'x',delay:idx*16});
        if(animate&&isNew&&!reducedMotion.matches&&item.animate){
          item.animate([{opacity:0,transform:`translate3d(${dir*8}px,0,0)`},{opacity:1,transform:'translate3d(0,0,0)'}],{duration:220,easing:MOTION_EASE});
        }
      }else{
        renderEstOdoValue(item,part,{cellH:16,animate:animate&&!isNew,dir,delay:idx*18});
        if(animate&&isNew&&!reducedMotion.matches&&item.animate){
          item.animate([{opacity:0,transform:`translate3d(0,${dir*5}px,0)`},{opacity:1,transform:'translate3d(0,0,0)'}],{duration:210,easing:MOTION_EASE});
        }
      }
    }
    subEl.replaceChildren(...items);
    subEl._mode='meta';
    subEl._metaItems=items;
    subEl._metaMap=nextMap;
    subEl._plainText=nextSig;
  }
  function setEstOptRow(optWrap,optRow,visible,{animate=false}={}){
    const wasOpen=optWrap._open===true;
    const liveH=!optWrap.hidden?optWrap.getBoundingClientRect().height:0;
    const liveOp=!optWrap.hidden?Number(getComputedStyle(optWrap).opacity)||1:0;
    if(optWrap._anim){optWrap._anim.cancel();optWrap._anim=null;}
    optWrap.style.height='';optWrap.style.opacity='';
    if(visible===wasOpen){
      optWrap.hidden=!visible;optWrap._open=visible;
      return;
    }
    if(!animate||reducedMotion.matches||!optWrap.animate){
      optWrap.hidden=!visible;optWrap._open=visible;
      return;
    }
    optWrap._open=visible;
    if(visible){
      optWrap.hidden=false;
      const targetH=Math.max(20,optWrap.scrollHeight||optRow.offsetHeight||22);
      const startH=liveH>0.5?liveH:0;
      const startOp=liveH>0.5?liveOp:0;
      const anim=optWrap.animate([
        {height:`${startH.toFixed(2)}px`,opacity:startOp},
        {height:`${targetH.toFixed(2)}px`,opacity:1},
      ],{duration:220,easing:MOTION_EASE});
      optWrap._anim=anim;
      anim.onfinish=()=>{if(optWrap._anim===anim)optWrap._anim=null;};
      anim.oncancel=()=>{if(optWrap._anim===anim)optWrap._anim=null;};
    }else{
      const startH=liveH>0.5?liveH:Math.max(20,optWrap.offsetHeight||22);
      const startOp=liveH>0.5?liveOp:1;
      // hold 0px until onfinish flips hidden=true, otherwise WAAPI flashes 22px for 1 frame on Linux/macOS timers
      const anim=optWrap.animate([
        {height:`${startH.toFixed(2)}px`,opacity:startOp},
        {height:'0px',opacity:0},
      ],{duration:195,easing:MOTION_EASE,fill:'forwards'});
      optWrap._anim=anim;
      anim.onfinish=()=>{if(optWrap._anim===anim){optWrap._anim=null;optWrap.hidden=true;anim.cancel();}};
      anim.oncancel=()=>{if(optWrap._anim===anim)optWrap._anim=null;};
    }
  }
  function ensureEstWindowCard(wKey){
    let ref=estWindowCards.get(wKey);
    if(ref&&ref.card.isConnected)return ref;
    const card=node('div','est-card');
    const head=node('div','est-card-head');
    const titleEl=node('span','est-card-title');
    const meta=node('div','est-card-meta');
    const remBadge=node('span','est-badge');
    const modeBadge=node('span','est-badge');
    meta.append(remBadge,modeBadge);
    head.append(titleEl,meta);
    const primary=node('div','est-primary');
    const mainVal=node('span','');
    const unitEl=node('span','unit');
    primary.append(mainVal,unitEl);
    const sub=node('div','est-sub');
    const rows=node('div','est-rows');
    const mkRow=(cls='')=>{
      const r=node('div','est-row'+(cls?' '+cls:''));
      const k=node('span','est-row-k'),v=node('span','est-row-v');
      r.append(k,v);
      return {row:r,k,v};
    };
    const rReset=mkRow('est-row-reset');
    const optWrap=node('div','est-opt-wrap');optWrap.hidden=true;optWrap._open=false;
    const rOpt=mkRow('');
    optWrap.append(rOpt.row);
    const rQuota=mkRow('est-row-muted');
    const rUsed=mkRow('');
    const rBreak=mkRow('');
    rows.append(rReset.row,optWrap,rQuota.row,rUsed.row,rBreak.row);
    card.append(head,primary,sub,rows);
    ref={card,titleEl,remBadge,modeBadge,primary,mainVal,unitEl,sub,rReset,optWrap,rOpt,rQuota,rUsed,rBreak};
    estWindowCards.set(wKey,ref);
    return ref;
  }
  function renderEstimate(animOpts={}){
    if(!value)return;
    const est=value.quotaEstimate;
    const groups=est?.groups||[];
    text('est-title',w('剩余额度测算','Remaining tokens'));
    if(!groups.length){
      estRenderedGroupId=null;estWindowCards.clear();estTableRows.clear();
      text('est-sub','');$('est-groups').replaceChildren();$('est-windows').replaceChildren();$('est-table-body').replaceChildren();
      $('est-content').hidden=true;$('est-empty').hidden=false;
      text('est-empty',w('暂无额度数据','No quota data'));
      return;
    }
    $('est-empty').hidden=true;$('est-content').hidden=false;
    const group=groups.find(g=>g.id===estGroupId)||groups.find(g=>g.activeModel)||groups[0];
    const groupSwitched=estRenderedGroupId!==null&&estRenderedGroupId!==group.id;
    estGroupId=group.id;
    estRenderedGroupId=group.id;
    const doSwitchAnim=Boolean((animOpts?.switchAnim||groupSwitched)&&!estDragging&&!reducedMotion.matches&&tab==='estimate');
    const animDir=animOpts?.dir||1;
    $('est-groups').replaceChildren(...groups.map((g,gi)=>{
      const btn=node('button','',groupShortName(g));btn.type='button';btn.setAttribute('aria-pressed',String(g.id===group.id));
      btn.addEventListener('click',()=>{
        if(estGroupId===g.id)return;
        const prevIdx=groups.findIndex(x=>x.id===estGroupId);
        estGroupId=g.id;
        renderEstimate({switchAnim:true,dir:gi>=prevIdx?1:-1,source:'group'});
      });
      return btn;
    }));
    if(group.recentRequests>0){
      const spanText=group.recentBasis==='weekly-reset'&&group.recentSinceAt
        ?w(`自 ${fmtStamp(group.recentSinceAt)}`,`Since ${fmtStamp(group.recentSinceAt)}`)
        :group.recentWindowDays?w(`近 ${group.recentWindowDays} 天`,`${group.recentWindowDays}d`):w('全部','All');
      const hitPct=((group.recentCacheHitRate??0)*100).toFixed(1)+'%';
      setMeta($('est-sub'),[spanText,w(`${full(group.recentRequests)} 次`,`${full(group.recentRequests)} req`),w(`${hitPct} 缓存`,`${hitPct} cache`),`~${fmtUsd(group.recentCostUsd)}`]);
    }else{
      $('est-sub').classList.remove('meta-row');
      text('est-sub',w('暂无近期记录','No recent usage'));
    }
    // Compute estimation basis: recent model mix vs single selected model
    const groupHit=group.recentCacheHitRate??0.9;
    const activeEntry=group.models.find(m=>m.active)||group.models[0]||null;
    const chosenModel=group.models.find(m=>m.model===estSelectedModel)||activeEntry||null;
    if(chosenModel)estSelectedModel=chosenModel.model;

    text('est-basis-label',w('口径','Basis'));
    const basisLabels={mix:w('当前比例','Mix'),single:w('单模型','Single')};
    for(const item of estBasisButtons){
      if(item.button.textContent!==basisLabels[item.id])item.button.textContent=basisLabels[item.id];
      item.button.setAttribute('aria-pressed',String(estBasis===item.id));
    }
    text('est-cal-label',w('校准','Mode'));
    const calLabels={window:w('全窗口','Window'),delta:w('增量','Delta')};
    for(const item of estCalButtons){
      if(item.button.textContent!==calLabels[item.id])item.button.textContent=calLabels[item.id];
      item.button.setAttribute('aria-pressed',String(estCalMode===item.id));
    }
    estRecalBtn.hidden=!onRecalibrate;
    estRecalBtn.disabled=estRecalBusy;
    estRecalBtn.setAttribute('aria-expanded',String(estRecalConfirmOpen));
    estRecalBtn.textContent=estRecalBusy?w('校准中…','Recalibrating…'):w('重新校准','Recalibrate');
    estRecalBtn.title=w('当家庭组成员共享消耗导致本机测算偏低时，按当前剩余额度重设测算起点','Reset baseline to current remaining percentage when shared usage skews local estimate');
    estRecalConfirmBox.hidden=!onRecalibrate||!estRecalConfirmOpen;
    if(estRecalConfirmOpen){
      estRecalCopy.textContent=w(
        '将当前账号全部额度窗口（Gemini 与 Claude / GPT 的 5h 及周额度）按当前剩余比例重设测算起点，并清除旧校准记录。确认重新校准？',
        'Reset estimation baselines for all quota windows on this account using current remaining percentages and clear prior history?'
      );
      estRecalCancelBtn.textContent=w('取消','Cancel');
      estRecalConfirmBtn.textContent=estRecalBusy?w('校准中…','Recalibrating…'):w('确认校准','Confirm');
      estRecalCancelBtn.disabled=estRecalBusy;
      estRecalConfirmBtn.disabled=estRecalBusy;
    }
    const modelOptKey=language.language+'|'+group.models.map(m=>m.model+':'+m.active+':'+m.recentTokens).join('|');
    const recentTotalTok=group.models.reduce((s,m)=>s+(m.recentTokens||0),0);
    if(estModelSelect.dataset.key!==modelOptKey){
      estModelSelect.replaceChildren(...group.models.map(m=>{
        const opt=document.createElement('option');opt.value=m.model;
        const meta=[];if(m.active)meta.push(w('当前','Active'));if(recentTotalTok>0&&m.recentTokens>0)meta.push(`${(m.recentTokens/recentTotalTok*100).toFixed(0)}%`);
        opt.textContent=m.model+(meta.length?w(`（${meta.join('，')}）`,` (${meta.join(', ')})`):'');
        return opt;
      }));
      estModelSelect.dataset.key=modelOptKey;
    }
    const wasSelectHidden=estModelSelect.hidden;
    const wasMixHidden=estMixHint.hidden;
    if(chosenModel&&estModelSelect.value!==chosenModel.model)estModelSelect.value=chosenModel.model;
    estModelSelect.setAttribute('aria-label',w('选择测算模型','Select model'));
    estModelSelect.hidden=estBasis!=='single'||!group.models.length;
    const mixParts=recentTotalTok>0
      ?group.models.filter(m=>m.recentTokens>0).sort((a,b)=>b.recentTokens-a.recentTokens).slice(0,3).map(m=>`${m.model.replace(/^Gemini (?:4 )?(?=[A-Z][a-z]+$)|^Claude /,'')} ${(m.recentTokens/recentTotalTok*100).toFixed(0)}%`)
      :[];
    estMixHint.hidden=estBasis!=='mix'||!mixParts.length;
    if(mixParts.length){estMixHint.replaceChildren(...mixParts.map(p=>node('span','mix-chip',p)));estMixHint.title=group.models.filter(m=>m.recentTokens>0).sort((a,b)=>b.recentTokens-a.recentTokens).map(m=>`${m.model}: ${(m.recentTokens/recentTotalTok*100).toFixed(1)}%`).join('\n');}
    if(doSwitchAnim&&animOpts?.source==='basis'){
      const revealed=!estModelSelect.hidden&&wasSelectHidden?estModelSelect:(!estMixHint.hidden&&wasMixHidden?estMixHint:null);
      if(revealed?.animate){
        revealed.animate([{opacity:0,transform:`translate3d(${animDir*10}px,0,0)`},{opacity:1,transform:'translate3d(0,0,0)'}],{duration:220,easing:MOTION_EASE});
      }
    }

    const groupAvgPricing=(()=>{
      const priced=group.models.filter(m=>m.recentTokens>0&&m.pricing);
      if(!priced.length)return activeEntry?.pricing||null;
      const tot=priced.reduce((s,m)=>s+m.recentTokens,0);
      return {
        input:priced.reduce((s,m)=>s+m.pricing.input*m.recentTokens,0)/tot,
        cacheRead:priced.reduce((s,m)=>s+m.pricing.cacheRead*m.recentTokens,0)/tot,
        output:priced.reduce((s,m)=>s+m.pricing.output*m.recentTokens,0)/tot,
      };
    })();
    const groupAvgQuotaPricing=(()=>{
      const priced=group.models.filter(m=>m.recentTokens>0&&m.pricing);
      if(!priced.length){
        if(!activeEntry?.pricing)return null;
        const aw=activeEntry.quotaWeight??activeEntry.pricing.quotaWeight??1;
        return {input:activeEntry.pricing.input*aw,cacheRead:activeEntry.pricing.cacheRead*aw,output:activeEntry.pricing.output*aw};
      }
      const tot=priced.reduce((s,m)=>s+m.recentTokens,0);
      return {
        input:priced.reduce((s,m)=>s+m.pricing.input*(m.quotaWeight??m.pricing.quotaWeight??1)*m.recentTokens,0)/tot,
        cacheRead:priced.reduce((s,m)=>s+m.pricing.cacheRead*(m.quotaWeight??m.pricing.quotaWeight??1)*m.recentTokens,0)/tot,
        output:priced.reduce((s,m)=>s+m.pricing.output*(m.quotaWeight??m.pricing.quotaWeight??1)*m.recentTokens,0)/tot,
      };
    })();
    const customHit=simCachePct/100;
    const mixHit=simMode==='custom'?customHit:groupHit;
    const mixRate=simMode==='actual'?group.recentBlendedCostPer1M:(groupAvgPricing?simulatedRate(groupAvgPricing,group.recentShares,mixHit):null);
    const mixQuotaRate=simMode==='actual'?(group.recentQuotaBlendedCostPer1M??group.recentBlendedCostPer1M):(groupAvgQuotaPricing?simulatedRate(groupAvgQuotaPricing,group.recentShares,mixHit):null);
    const singleHit=chosenModel?(simMode==='custom'?customHit:simMode==='group'?groupHit:(chosenModel.cacheHitRate??groupHit)):groupHit;
    const singleRate=chosenModel?(simMode==='actual'?chosenModel.blendedCostPer1M:simulatedRate(chosenModel.pricing,chosenModel.shares,singleHit)):null;
    const singleWeight=chosenModel?(chosenModel.quotaWeight??chosenModel.pricing?.quotaWeight??1):1;
    const singleQuotaRate=singleRate?singleRate*singleWeight:null;
    const badgeInfo=(wd,useDelta)=>{
      if(!wd?.available)return [w('不可用','N/A'),''];
      if(wd.disabled)return [wd.blockedByWeekly?w('周已耗尽','Weekly 0%'):w('已暂停','Paused'),'low'];
      if(useDelta){
        const c=wd.delta.confidence;
        return [w('增量','Delta'),c==='high'?'high':c==='low'?'low':''];
      }
      if(estCalMode==='delta'&&wd.calibrated)return [w('待增量','Pending Δ'),'low'];
      if(!wd.calibrated)return [wd.recalibratedAt?w('已重设起点','Reset'):w('待校准','Pending'),'low'];
      if(wd.calibrationSource==='exhausted')return [w('耗尽','Exhausted'),'low'];
      if(wd.confidence==='low')return [w('低样本','Low'),'low'];
      if(wd.calibrationSource==='prior-window')return [w('上周期','Prior'),''];
      if(wd.calibrationSource==='blended')return [w('混合','Blended'),'high'];
      return [w('当前','Window'),wd.confidence==='high'?'high':''];
    };
    const buildBreakdown=(estTokens,shares,hit,useActualShares)=>{
      if(estTokens===null)return null;
      if(estTokens===0)return {uncached:0,cacheRead:0,cacheWrite:0,output:0};
      if(useActualShares&&shares){
        return {
          uncached:Math.round(estTokens*(shares.uncached||0)),
          cacheRead:Math.round(estTokens*(shares.cacheRead||0)),
          cacheWrite:Math.round(estTokens*(shares.cacheWrite||0)),
          output:Math.round(estTokens*(shares.output||0)),
        };
      }
      const outS=Math.min(0.5,Math.max(0.005,shares?.output??0.015)),inS=1-outS;
      return {uncached:Math.round(estTokens*inS*(1-hit)),cacheRead:Math.round(estTokens*inS*hit),cacheWrite:0,output:Math.round(estTokens*outS)};
    };
    const resolveWindowQuota=wd=>{
      if(!wd?.available)return {calibrated:false,useDelta:false,totalUsd:null,remUsd:null};
      const useDelta=estCalMode==='delta'&&wd.delta?.available===true;
      if(useDelta)return {calibrated:true,useDelta:true,totalUsd:wd.delta.totalQuotaUsd,remUsd:wd.delta.remainingQuotaUsd};
      return {calibrated:Boolean(wd.calibrated),useDelta:false,totalUsd:wd.totalQuotaUsd,remUsd:wd.remainingQuotaUsd};
    };
    const winContainer=$('est-windows');
    const winSpecs=[['5h','5h'],['weekly',w('周额度','Weekly')]];
    for(const [cardIdx,[wKey,wTitle]] of winSpecs.entries()){
      const cardDelay=doSwitchAnim?cardIdx*24:0;
      const wd=group.windows?.[wKey];
      const q=resolveWindowQuota(wd);
      const ref=ensureEstWindowCard(wKey);
      if(winContainer.children[cardIdx]!==ref.card)winContainer.insertBefore(ref.card,winContainer.children[cardIdx]||null);
      if(ref.titleEl.textContent!==wTitle)ref.titleEl.textContent=wTitle;
      const hasRem=Boolean(wd?.available&&typeof wd.remaining==='number');
      ref.remBadge.hidden=!hasRem;
      if(hasRem){
        const remTxt=(wd.remaining*100).toFixed(1)+'%';
        if(ref.remBadge.textContent!==remTxt)ref.remBadge.textContent=remTxt;
      }
      const [bLabel,bClass]=badgeInfo(wd,q.useDelta);
      ref.modeBadge.className='est-badge'+(bClass?' '+bClass:'');
      setEstSlideText(ref.modeBadge,bLabel,{animate:doSwitchAnim,dir:animDir,axis:'y',delay:cardDelay});

      let breakdown=null;
      if(q.calibrated){
        let estTokens=null,totalTokensEst=null,subParts=[];
        if(estBasis==='single'&&chosenModel){
          if(wd.remaining===0){estTokens=0;}
          else if(q.remUsd!=null&&singleQuotaRate){estTokens=Math.round((q.remUsd/singleQuotaRate)*1e6);}
          if(q.totalUsd!=null&&singleQuotaRate){totalTokensEst=Math.round((q.totalUsd/singleQuotaRate)*1e6);}
          breakdown=buildBreakdown(estTokens,chosenModel.shares,singleHit,simMode==='actual');
          subParts=singleRate?[chosenModel.model,`$${singleRate.toFixed(3)}/1M`,`${(singleHit*100).toFixed(1)}%`]:[chosenModel.model];
        }else{
          const effectiveRate=simMode==='actual'
            ?(q.useDelta?(wd.delta.blendedCostPer1M??wd.blendedCostPer1M??mixRate):(wd.blendedCostPer1M??mixRate))
            :(mixRate??wd.blendedCostPer1M);
          const effectiveQuotaRate=simMode==='actual'
            ?(q.useDelta?(wd.delta.quotaBlendedCostPer1M??wd.quotaBlendedCostPer1M??mixQuotaRate??effectiveRate):(wd.quotaBlendedCostPer1M??mixQuotaRate??effectiveRate))
            :(mixQuotaRate??wd.quotaBlendedCostPer1M??effectiveRate);
          const effectiveHit=simMode==='actual'
            ?(q.useDelta?(wd.delta.cacheHitRate??wd.cacheHitRate??mixHit):(wd.cacheHitRate??mixHit))
            :mixHit;
          if(wd.remaining===0){estTokens=0;}
          else if(simMode==='actual'&&q.useDelta){estTokens=wd.delta.estimatedRemainingTokens;}
          else if(simMode==='actual'&&!q.useDelta){estTokens=wd.estimatedRemainingTokens;}
          else if(q.remUsd!=null&&effectiveQuotaRate){estTokens=Math.round((q.remUsd/effectiveQuotaRate)*1e6);}
          if(simMode==='actual'&&q.useDelta){totalTokensEst=wd.delta.estimatedTotalTokens??(q.totalUsd!=null&&effectiveQuotaRate?Math.round((q.totalUsd/effectiveQuotaRate)*1e6):null);}
          else if(simMode==='actual'&&!q.useDelta){totalTokensEst=wd.estimatedTotalTokens??(q.totalUsd!=null&&effectiveQuotaRate?Math.round((q.totalUsd/effectiveQuotaRate)*1e6):null);}
          else if(q.totalUsd!=null&&effectiveQuotaRate){totalTokensEst=Math.round((q.totalUsd/effectiveQuotaRate)*1e6);}
          breakdown=simMode==='actual'?(q.useDelta?wd.delta.breakdown:wd.breakdown):buildBreakdown(estTokens,wd.shares||group.recentShares,effectiveHit,false);
          subParts=effectiveRate?[`$${effectiveRate.toFixed(3)}/1M`,w(`${(effectiveHit*100).toFixed(1)}% 缓存`,`${(effectiveHit*100).toFixed(1)}% cache`)]:[];
        }
        const mainStr=estTokens===null?'—':estTokens===0?'0':'~'+compact(estTokens);
        const unitLabel=totalTokensEst!=null?`/ ~${compact(totalTokensEst)} Token`:'Token';
        ref.unitEl.hidden=false;
        renderEstOdoValue(ref.mainVal,mainStr,{cellH:29,animate:doSwitchAnim,dir:animDir,delay:cardDelay});
        renderEstOdoValue(ref.unitEl,unitLabel,{cellH:16,animate:doSwitchAnim,dir:animDir,delay:cardDelay+22});
        ref.primary.title=estTokens!==null?(totalTokensEst!=null?`${full(estTokens)} / ${full(totalTokensEst)} Token`:full(estTokens)+' Token'):'';
        renderEstMetaSub(ref.sub,subParts,{animate:doSwitchAnim,dir:animDir});
        ref.sub.title=subParts.join(' | ');
      }else if(wd?.disabled){
        ref.unitEl.hidden=true;ref.unitEl.replaceChildren();ref.unitEl._plainText='';
        renderEstOdoValue(ref.mainVal,wd.blockedByWeekly?'0':'—',{cellH:29,animate:doSwitchAnim,dir:animDir,delay:cardDelay});
        ref.primary.title='';
        const msg=wd.blockedByWeekly?w('周额度已耗尽，5h 暂不适用','Weekly exhausted; 5h paused'):w('当前窗口未启用','Window disabled');
        renderEstMetaSub(ref.sub,[msg],{animate:doSwitchAnim,dir:animDir});
        ref.sub.title=msg;
      }else{
        ref.unitEl.hidden=true;ref.unitEl.replaceChildren();ref.unitEl._plainText='';
        renderEstOdoValue(ref.mainVal,'—',{cellH:29,animate:doSwitchAnim,dir:animDir,delay:cardDelay});
        ref.primary.title='';
        const msg=wd?.recalibratedAt?w('已按当前余额重设起点，产生新消耗后自动换算','Baseline reset; calibrates on new usage'):w('暂无窗口消耗','No usage in window');
        renderEstMetaSub(ref.sub,[msg],{animate:doSwitchAnim,dir:animDir});
        ref.sub.title=msg;
      }

      const spanRange=wd?.windowStartAt&&wd?.resetAt?`${fmtStamp(wd.windowStartAt)} – ${fmtStamp(wd.resetAt)}`:'—';
      const resetKeyTxt=w('重置时间','Resets');
      if(ref.rReset.k.textContent!==resetKeyTxt)ref.rReset.k.textContent=resetKeyTxt;
      ref.rReset.row.title=spanRange;
      if(wd?.resetAt){
        const rLeft=fmtStamp(wd.resetAt),rRight=language.countdown(wd.resetAt,Date.now(),true),rSig=`${rLeft}|${rRight}`;
        if(ref.rReset.v._sig!==rSig){ref.rReset.v._sig=rSig;ref.rReset.v.replaceChildren(makePair(rLeft,rRight));}
      }else if(ref.rReset.v.textContent!=='—'){
        ref.rReset.v._sig='';ref.rReset.v.textContent='—';
      }

      if(q.useDelta){
        setEstSlideText(ref.rOpt.k,w('起点','Since'),{animate:doSwitchAnim&&!ref.optWrap.hidden,dir:animDir});
        setEstSlideText(ref.rOpt.v,`${fmtStamp(wd.delta.sinceAt)} (+${(wd.delta.deltaFraction*100).toFixed(1)}%)`,{animate:doSwitchAnim&&!ref.optWrap.hidden,dir:animDir,alignRight:true,delay:cardDelay});
        ref.rOpt.row.title=spanRange;
        setEstOptRow(ref.optWrap,ref.rOpt.row,true,{animate:doSwitchAnim});
      }else if(wd?.recalibratedAt){
        const baseRemPct=((1-(wd.baselineUsedFraction??0))*100).toFixed(1)+'%';
        setEstSlideText(ref.rOpt.k,w('校准起点','Baseline'),{animate:doSwitchAnim&&!ref.optWrap.hidden,dir:animDir});
        setEstSlideText(ref.rOpt.v,`${fmtStamp(wd.recalibratedAt)} (${baseRemPct})`,{animate:doSwitchAnim&&!ref.optWrap.hidden,dir:animDir,alignRight:true,delay:cardDelay});
        ref.rOpt.row.title=spanRange;
        setEstOptRow(ref.optWrap,ref.rOpt.row,true,{animate:doSwitchAnim});
      }else{
        setEstOptRow(ref.optWrap,ref.rOpt.row,false,{animate:doSwitchAnim});
      }

      setEstSlideText(ref.rQuota.k,w('等效额度','API quota'),{animate:false});
      renderEstOdoValue(ref.rQuota.v,q.calibrated&&q.totalUsd!=null?`~${fmtUsd(q.remUsd)} / ~${fmtUsd(q.totalUsd)}`:'—',{cellH:16,animate:doSwitchAnim,dir:animDir,alignRight:true,delay:cardDelay+18});

      if(q.useDelta){
        setEstSlideText(ref.rUsed.k,w('增量','Delta'),{animate:doSwitchAnim,dir:animDir});
        renderEstPairValue(ref.rUsed.v,`~${fmtUsd(wd.delta.deltaQuotaUsd??wd.delta.deltaCostUsd)}`,`${compact(wd.delta.deltaTokens)} (${full(wd.delta.deltaRequests)})`,{animate:doSwitchAnim,dir:animDir,delay:cardDelay+28});
      }else{
        setEstSlideText(ref.rUsed.k,w('已消耗','Used'),{animate:doSwitchAnim,dir:animDir});
        if(wd?.windowRequests>0){
          renderEstPairValue(ref.rUsed.v,`~${fmtUsd(wd.usedQuotaUsd??wd.usedCostUsd)}`,`${compact(wd.usedTokens)} (${full(wd.windowRequests)})`,{animate:doSwitchAnim,dir:animDir,delay:cardDelay+28});
        }else{
          setEstSlideText(ref.rUsed.v,'—',{animate:doSwitchAnim,dir:animDir,alignRight:true,delay:cardDelay+28});
        }
      }

      setEstSlideText(ref.rBreak.k,w('输入 / 缓存 / 输出','In / Cache / Out'),{animate:false});
      renderEstOdoValue(ref.rBreak.v,breakdown?`~${compact(breakdown.uncached)} / ~${compact(breakdown.cacheRead)} / ~${compact(breakdown.output)}`:'—',{cellH:16,animate:doSwitchAnim,dir:animDir,alignRight:true,delay:cardDelay+36});
    }

    text('est-sim-label',w('缓存命中','Cache hit'));
    const presetLabels={
      actual:w('实际','Actual'),
      group:w(`均值 ${(groupHit*100).toFixed(0)}%`,`Avg ${(groupHit*100).toFixed(0)}%`),
      p90:'90%',p50:'50%',p0:'0%',
    };
    for(const p of estPresetButtons){
      const label=presetLabels[p.id];
      if(p.button.textContent!==label)p.button.textContent=label;
      const active=p.pct!==undefined?(simMode==='custom'&&simCachePct===p.pct):simMode===p.id;
      p.button.setAttribute('aria-pressed',String(active));
    }
    const sliderDisplayPct=simMode==='custom'?simCachePct:Math.round((estBasis==='single'&&simMode==='actual'&&chosenModel?(chosenModel.cacheHitRate??groupHit):groupHit)*100);
    if(!estDragging&&estSlider.value!==String(sliderDisplayPct))estSlider.value=String(sliderDisplayPct);
    estSliderValue.textContent=sliderDisplayPct+'%';
    estSlider.setAttribute('aria-label',w('缓存命中率','Cache hit rate'));

    // Live Google pricing status bar & custom price editor
    const pMeta=est.pricingMeta;
    const statusParts=[];
    if(pMeta?.liveFetchedAt&&pMeta.liveModelCount>0){
      statusParts.push(w('Google 定价','Google pricing'),fmtStamp(pMeta.liveFetchedAt));
    }else{
      statusParts.push(w('内置定价','Built-in pricing'));
    }
    if(pMeta?.overrideCount>0)statusParts.push(w(`${pMeta.overrideCount} 自定义`,`${pMeta.overrideCount} custom`));
    if(estPricingMsg)statusParts.push(estPricingMsg);
    const pStatus=$('est-pricing-status');
    pStatus.className=estPricingErr?'est-pricing-msg err':'';
    setMeta(pStatus,statusParts);
    pStatus.title=pMeta?.liveModelCount>0?w(`已同步 ${pMeta.liveModelCount} 个模型`,`${pMeta.liveModelCount} models synced`):'';
    estFetchPricingBtn.hidden=!onPricing;
    estFetchPricingBtn.disabled=estPricingBusy;
    estFetchPricingBtn.textContent=estPricingBusy?w('同步中…','Syncing…'):w('同步定价','Sync pricing');
    estResetAllBtn.hidden=!onPricing||!(pMeta?.overrideCount>0);
    estResetAllBtn.disabled=estPricingBusy;
    estResetAllBtn.textContent=w('重置自定义','Reset custom');
    if(estEditingModel){
      const editEntry=group.models.find(m=>m.model===estEditingModel);
      if(editEntry)syncPriceEditor(editEntry);
      else closePriceEditor();
    }

    const headLabels=[w('模型','Model'),w('$/1M (入/缓/出)','$/1M (In/Cache/Out)'),w('缓存','Cache'),w('均价','Avg'),w('5h 剩余','5h left'),w('周剩余','Weekly left')];
    const headSig=headLabels.join('|');
    if($('est-table-head').dataset.sig!==headSig){
      $('est-table-head').dataset.sig=headSig;
      $('est-table-head').replaceChildren(...headLabels.map(label=>node('th','',label)));
    }
    const tbody=$('est-table-body');
    const q5=resolveWindowQuota(group.windows?.['5h']);
    const qw=resolveWindowQuota(group.windows?.weekly);
    const rem5hUsd=q5.calibrated?q5.remUsd:null;
    const remWUsd=qw.calibrated?qw.remUsd:null;
    const wantedModels=new Set(group.models.map(m=>m.model));
    for(const [mKey,entry] of [...estTableRows.entries()]){
      if(!wantedModels.has(mKey)){entry.row.remove();estTableRows.delete(mKey);}
    }
    for(const [rowIdx,m] of group.models.entries()){
      let entry=estTableRows.get(m.model);
      if(!entry||!entry.row.isConnected){
        const row=node('tr','est-model-row'),nameCell=node('td',''),dot=node('span','dot');
        const nameText=document.createTextNode(m.model),activeTag=node('span','est-active-tag');
        nameCell.append(dot,nameText,activeTag);
        const priceTd=node('td',''),hitTd=node('td',''),avgTd=node('td',''),c5=node('td',''),cw=node('td','');
        row.append(nameCell,priceTd,hitTd,avgTd,c5,cw);
        row.addEventListener('click',()=>{
          const curModels=([...tbody.querySelectorAll('tr.est-model-row')].map(r=>r.dataset.model));
          const prevIdx=curModels.indexOf(estSelectedModel),nextIdx=curModels.indexOf(m.model);
          const sameSingle=estBasis==='single'&&estSelectedModel===m.model;
          if(sameSingle)return;
          const dir=estBasis!=='single'?1:(prevIdx>=0&&nextIdx>=0&&nextIdx<prevIdx?-1:1);
          estSelectedModel=m.model;estBasis='single';
          renderEstimate({switchAnim:true,dir,source:'model'});
        });
        entry={row,dot,activeTag,priceTd,hitTd,avgTd,c5,cw,priceSig:''};
        row.dataset.model=m.model;
        estTableRows.set(m.model,entry);
      }
      if(tbody.children[rowIdx]!==entry.row)tbody.insertBefore(entry.row,tbody.children[rowIdx]||null);
      if(estBasis==='single'&&chosenModel?.model===m.model)entry.row.dataset.selected='true';
      else delete entry.row.dataset.selected;
      entry.dot.style.setProperty('--model-color',color(m.model));
      entry.activeTag.hidden=!m.active;
      if(m.active)entry.activeTag.textContent=w('当前','Active');
      const hit=simMode==='custom'?customHit:simMode==='group'?groupHit:(m.cacheHitRate??groupHit);
      const rate=simMode==='actual'?m.blendedCostPer1M:simulatedRate(m.pricing,m.shares,hit);
      const qRate=rate?rate*(m.quotaWeight??m.pricing?.quotaWeight??1):null;
      const t5=rem5hUsd===0?0:(rem5hUsd!==null&&qRate?Math.round((rem5hUsd/qRate)*1e6):null);
      const tw=remWUsd===0?0:(remWUsd!==null&&qRate?Math.round((remWUsd/qRate)*1e6):null);
      const pSig=`${m.pricing.input}|${m.pricing.cacheRead}|${m.pricing.output}|${m.pricing.cacheWrite||0}|${m.pricing.source||''}|${Boolean(onPricing)}|${language.language}`;
      if(entry.priceSig!==pSig){
        entry.priceSig=pSig;
        const priceWrap=node('span','est-price-cell');
        priceWrap.append(document.createTextNode(`$${m.pricing.input} / $${m.pricing.cacheRead} / $${m.pricing.output}`));
        if(m.pricing.source==='custom')priceWrap.append(node('span','est-src-tag custom',w('自定义','Custom')));
        else if(m.pricing.source==='live-google')priceWrap.append(node('span','est-src-tag live',w('实时','Live')));
        if(onPricing){
          const editBtn=node('button','est-edit-btn',w('编辑','Edit'));editBtn.type='button';
          editBtn.setAttribute('aria-label',w(`编辑 ${m.model} 定价`,`Edit ${m.model} pricing`));
          editBtn.addEventListener('click',event=>{event.stopPropagation();openPriceEditor(m);});
          priceWrap.append(editBtn);
        }
        entry.priceTd.replaceChildren(priceWrap);
        entry.priceTd.title=m.pricing.cacheWrite>0?w(`缓存写 $${m.pricing.cacheWrite}/1M`,`Cache write: $${m.pricing.cacheWrite}/1M`):'';
      }
      const hitStr=(hit*100).toFixed(1)+'%';
      if(entry.hitTd.textContent!==hitStr)entry.hitTd.textContent=hitStr;
      const avgStr=rate?`$${rate.toFixed(3)}/1M`:'—';
      if(entry.avgTd.textContent!==avgStr)entry.avgTd.textContent=avgStr;
      const s5=t5===null?'—':t5===0?'0':'~'+compact(t5);
      const sw=tw===null?'—':tw===0?'0':'~'+compact(tw);
      const rowDelay=doSwitchAnim?Math.min(110,rowIdx*16):0;
      renderEstOdoValue(entry.c5,s5,{cellH:16,animate:doSwitchAnim,dir:animDir,alignRight:true,delay:rowDelay});
      renderEstOdoValue(entry.cw,sw,{cellH:16,animate:doSwitchAnim,dir:animDir,alignRight:true,delay:rowDelay+14});
      entry.c5.title=t5!==null?full(t5)+' Token':'';
      entry.cw.title=tw!==null?full(tw)+' Token':'';
    }
    text('est-note','');
  }
  function sinceLastResetMetric(data){
    const groups=data?.quotaEstimate?.groups||[];
    const pick=key=>groups.filter(g=>g?.windows?.[key]?.available&&!g.windows[key].disabled&&typeof g.windows[key].usedTokens==='number');
    let key='weekly',active=pick('weekly');
    if(!active.length){key='5h';active=pick('5h');}
    if(!active.length)return {total:null,costUsd:null,stamp:null,title:''};
    const total=active.reduce((sum,g)=>sum+(g.windows[key].usedTokens||0),0);
    const hasCost=active.some(g=>typeof g.windows[key].usedCostUsd==='number');
    const costUsd=hasCost?active.reduce((sum,g)=>sum+(g.windows[key].usedCostUsd||0),0):null;
    const entries=active.map(g=>({name:groupShortName(g),startAt:g.windows[key].windowStartAt,ms:Date.parse(g.windows[key].windowStartAt||''),tokens:g.windows[key].usedTokens||0,cost:g.windows[key].usedCostUsd,active:Boolean(g.activeModel)}));
    const valid=entries.filter(e=>Number.isFinite(e.ms));
    const primary=valid.slice().sort((a,b)=>(b.tokens-a.tokens)||(Number(b.active)-Number(a.active))||(b.ms-a.ms))[0]||entries[0];
    const stamp=primary?.startAt?fmtStamp(primary.startAt):null;
    const detail=entries.length===1
      ?(primary?.startAt?fmtStamp(primary.startAt):'')
      :entries.map(e=>`${e.name}${e.startAt?' ('+fmtStamp(e.startAt)+')':''}: ${compact(e.tokens)}${typeof e.cost==='number'?' ('+fmtCost(e.cost)+')':''}`).join('\n');
    const head=full(total)+' Token'+(costUsd!==null?' ('+fmtCost(costUsd)+')':'');
    return {total,costUsd,stamp,title:head+(detail?'\n'+detail:'')};
  }
  function render({animateActive=false}={}){
    renderGuide();
    if(!value){
      closeYear(false);hideTooltip(true);stopHeatRipples();$('overview').hidden=true;$('details').hidden=true;$('projects').hidden=true;$('estimate').hidden=true;$('usage-waiting').hidden=false;
      text('usage-waiting',w('重新连接中…','Reconnecting…'));text('subtitle',w('重新连接中','Reconnecting'));text('coverage','');text('timezone','');$('alert').hidden=true;
      for(const metric of $('totals').children){metric.title='';metric.querySelector('.value')?.replaceChildren(node('span','','—'));metric.querySelector('.metric-sub')?.remove();}
      return;
    }
    $('usage-waiting').hidden=true;
    syncPalette();
    text('title',w('用量统计','Token usage'));text('subtitle',hostLabel);
    text('overview-tab',w('概览','Activity'));text('details-tab',w('详情','Details'));text('projects-tab',w('项目','Projects'));text('estimate-tab',w('额度测算','Estimate'));text('activity-title',w('Token 活动','Activity'));text('detail-title',w('按模型统计','By model'));
    text('locale-label',zh()?'EN':'中');for(const [id,label]of [['locale',w('切换到英文','Switch to Chinese')],['refresh',w('刷新','Refresh')],['close',w('关闭','Close')]]){$(id).setAttribute('aria-label',label);$(id).title=label;}text('less',w('少','Less'));text('more',w('多','More'));text('selection-details',w('详情 →','Details →'));
    for(const b of view.querySelectorAll('[data-heat]'))b.textContent=b.dataset.heat==='day'?w('天','Daily'):w('周','Weekly');
    for(const b of view.querySelectorAll('[data-period]'))b.textContent=({day:w('天','Day'),week:w('周','Week'),month:w('月','Month'),custom:w('自定义','Custom')})[b.dataset.period];
    $('overview-tab').setAttribute('aria-selected',String(tab==='overview'));$('details-tab').setAttribute('aria-selected',String(tab==='details'));$('projects-tab').setAttribute('aria-selected',String(tab==='projects'));$('estimate-tab').setAttribute('aria-selected',String(tab==='estimate'));
    $('overview').hidden=tab!=='overview';$('details').hidden=tab!=='details';$('projects').hidden=tab!=='projects';$('estimate').hidden=tab!=='estimate';
    syncTabInk(animateActive);
    const sinceReset=sinceLastResetMetric(value);
    const cardTitle=(tok,cost)=>full(tok)+' Token'+(fmtCost(cost)?' ('+fmtCost(cost)+')':'');
    const totalCards=[
      {label:w('今日','Today'),total:value.todayTokens,costUsd:value.todayCostUsd,title:cardTitle(value.todayTokens,value.todayCostUsd)},
      {label:w('本周','This week'),total:value.weekTokens,costUsd:value.weekCostUsd,title:cardTitle(value.weekTokens,value.weekCostUsd)},
      {label:w('上次重置以来','Since last reset'),total:sinceReset.total,costUsd:sinceReset.costUsd,stamp:sinceReset.stamp,title:sinceReset.title},
      {label:w('本月','This month'),total:value.monthTokens,costUsd:value.monthCostUsd,title:cardTitle(value.monthTokens,value.monthCostUsd)},
      {label:w('累计','All time'),total:value.totalTokens,costUsd:value.totalCostUsd,title:cardTitle(value.totalTokens,value.totalCostUsd)},
    ];
    $('totals').replaceChildren();for(const item of totalCards){
      const metric=node('div','metric');
      const n=node('div','value',item.total===null?'—':compact(item.total));
      if(item.total!==null)n.append(node('span','unit','Token'));
      metric.append(node('label','',item.label),n);
      const costText=fmtCost(item.costUsd);
      if(costText||item.stamp){
        const sub=node('div','metric-sub');
        if(costText)sub.append(node('span','metric-cost',costText));
        if(costText&&item.stamp)sub.append(node('i','row-sep'));
        if(item.stamp)sub.append(node('span','',item.stamp));
        metric.append(sub);
      }
      metric.title=item.title;$('totals').append(metric);
    }
    const years=[];const first=Number(value.firstDate?.slice(0,4)||value.today.slice(0,4)),currentYear=Number(value.today.slice(0,4)),minimum=Math.max(first,currentYear-10);for(let y=currentYear;y>=minimum;y--)years.push(y);
    if($('year').dataset.years!==years.join(',')){
      $('year-menu').replaceChildren(...years.map(y=>{const option=node('button','year-option');option.type='button';option.dataset.year=String(y);option.setAttribute('role','option');option.tabIndex=-1;
        setMarkup(option,'<span></span><svg class="year-check" viewBox="0 0 16 16" aria-hidden="true"><path d="m3 8 3 3 7-7"/></svg>');option.firstElementChild.textContent=String(y);
        option.addEventListener('click',()=>{const prevY=Number(year);year=String(y);syncYear();closeYear();renderHeat({animate:true,direction:y===prevY?0:(y>prevY?1:-1)});});return option;}));$('year').dataset.years=years.join(',');
    }
    syncYear();
    text('coverage',w(`${full(value.requests)} 次请求${value.firstDate?'（'+value.firstDate+' 起）':''}`,`${full(value.requests)} req${value.firstDate?' (since '+value.firstDate+')':''}`));
    text('timezone',value.timeZone+(value.syncing?w('（同步中…）',' (Syncing…)'):''));
    const alerts=[];if(value.unknownRequests)alerts.push(w(`${value.unknownRequests} 次无日期 (${compact(value.unknownTokens)})`,`${value.unknownRequests} undated (${compact(value.unknownTokens)})`));
    if(value.unreadableFiles||value.missingConversations||value.persistenceError)alerts.push(w('部分记录缺失','Partial records'));
    $('alert').hidden=!alerts.length;text('alert',alerts.join(w('；','; ')));
    if(tab==='overview')renderHeat({animate:animateActive});else if(tab==='details')renderChart({animate:animateActive});else if(tab==='projects')renderProjects({animate:animateActive});else renderEstimate();
  }
  function changeTab(next){
    if(tab===next)return;
    stopChartMorph();stopHeatMorph();stopProjMorph();stopAllHeightAnims();
    closeYear(false);tab=next;hideTooltip(true);
    const prevTabAnim=tabAnim;tabAnim=null;prevTabAnim?.cancel();
    render({animateActive:true});
    const panel=$(tab);
    if(panel&&!reducedMotion.matches&&panel.animate){
      const anim=panel.animate([
        {opacity:0,transform:'translate3d(0,12px,0)'},
        {opacity:1,transform:'translate3d(0,0,0)'},
      ],{duration:240,easing:MOTION_EASE});
      tabAnim=anim;
      anim.onfinish=()=>{if(tabAnim===anim)tabAnim=null;};
      anim.oncancel=()=>{if(tabAnim===anim)tabAnim=null;};
    }
  }
  $('overview-tab').addEventListener('click',()=>changeTab('overview'));$('details-tab').addEventListener('click',()=>changeTab('details'));$('projects-tab').addEventListener('click',()=>changeTab('projects'));$('estimate-tab').addEventListener('click',()=>changeTab('estimate'));
  for(const b of view.querySelectorAll('[data-heat]'))b.addEventListener('click',()=>{if(heatMode===b.dataset.heat)return;heatMode=b.dataset.heat;renderHeat({animate:true});});
  for(const b of view.querySelectorAll('[data-period]'))b.addEventListener('click',()=>{if(period===b.dataset.period)return;period=b.dataset.period;if(period==='custom')ensureCustomRange();renderChart({animate:true});});
  for(const b of view.querySelectorAll('[data-proj-period]'))b.addEventListener('click',()=>{if(projPeriod===b.dataset.projPeriod)return;projPeriod=b.dataset.projPeriod;renderProjects({animate:true});});
  const onCustomDateChange=which=>{
    if(!value)return;
    const fromVal=customFromInput.value,toVal=customToInput.value;
    if(DATE_RE.test(fromVal))customFrom=fromVal;
    if(DATE_RE.test(toVal))customTo=toVal;
    if(customFrom>customTo){if(which==='from')customTo=customFrom;else customFrom=customTo;}
    ensureCustomRange();renderChart({animate:true});
  };
  customFromInput.addEventListener('change',()=>onCustomDateChange('from'));
  customToInput.addEventListener('change',()=>onCustomDateChange('to'));
  for(const btn of $('custom-presets').children)btn.addEventListener('click',()=>{
    if(!value)return;const p=btn.dataset.preset;
    customTo=value.today;
    customFrom=p==='all'?(value.firstDate||value.today):clampMinDate(add(value.today,-(Number(p)-1)));
    ensureCustomRange();renderChart({animate:true});
  });
  const startSliderDrag=()=>{estDragging=true;page.classList.add('dragging-slider');};
  const endSliderDrag=()=>{
    if(!estDragging)return;
    estDragging=false;page.classList.remove('dragging-slider');
    if(pendingDeferredRender&&!disposed&&dialog.open){pendingDeferredRender=false;render();}
  };
  estSlider.addEventListener('pointerdown',startSliderDrag);
  estSlider.addEventListener('mousedown',startSliderDrag);
  window.addEventListener('pointerup',endSliderDrag);
  window.addEventListener('pointercancel',endSliderDrag);
  window.addEventListener('mouseup',endSliderDrag);
  window.addEventListener('blur',endSliderDrag);
  estSlider.addEventListener('input',()=>{simMode='custom';simCachePct=Number(estSlider.value);renderEstimate();});
  function syncYear(){
    text('year-label',String(year));$('year').setAttribute('aria-label',w('选择年份 ','Select year ')+year);$('year-menu').setAttribute('aria-label',w('年份','Year'));
    for(const option of $('year-menu').children)option.setAttribute('aria-selected',String(option.dataset.year===String(year)));
  }
  function closeYear(restore=true){if(!$('year-menu').matches(':popover-open'))return;$('year-menu').hidePopover();$('year').setAttribute('aria-expanded','false');if(restore)$('year').focus({preventScroll:true});}
  function positionYear(){
    if(!$('year-menu').matches(':popover-open'))return;const menu=$('year-menu'),r=$('year').getBoundingClientRect(),bounds=dialog.getBoundingClientRect(),width=menu.offsetWidth,height=menu.offsetHeight;
    menu.style.left=Math.max(bounds.left+12,Math.min(r.right-width,bounds.right-width-12))+'px';const below=r.bottom+7;
    menu.style.top=(below+height<=bounds.bottom-12?below:Math.max(bounds.top+12,r.top-height-7))+'px';
  }
  function openYear(){
    hideTooltip(true);$('year-menu').showPopover();$('year').setAttribute('aria-expanded','true');positionYear();
    ($('year-menu').querySelector('[aria-selected=true]')||$('year-menu').firstElementChild)?.focus({preventScroll:true});
  }
  $('year').addEventListener('click',()=>{$('year-menu').matches(':popover-open')?closeYear():openYear();});
  $('year').addEventListener('keydown',event=>{if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();openYear();if(event.key==='Home')$('year-menu').firstElementChild?.focus();if(event.key==='End')$('year-menu').lastElementChild?.focus();}});
  $('year-menu').addEventListener('keydown',event=>{
    const options=[...$('year-menu').children],current=options.indexOf(view.activeElement);let next=null;
    if(event.key==='ArrowDown')next=Math.min(options.length-1,current+1);else if(event.key==='ArrowUp')next=Math.max(0,current-1);else if(event.key==='Home')next=0;else if(event.key==='End')next=options.length-1;
    if(next!==null){event.preventDefault();options[next]?.focus({preventScroll:true});}else if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeYear();}else if(event.key==='Tab')closeYear();
  });
  view.addEventListener('pointerdown',event=>{const path=event.composedPath();if(!path.includes($('year'))&&!path.includes($('year-menu')))closeYear(false);});
  page.addEventListener('scroll',closeYearOnScroll,{passive:true});function closeYearOnScroll(){closeYear(false);hideTooltip(true);}
  const onWindowResize=()=>{positionYear();syncTabInk(false);};
  window.addEventListener('resize',onWindowResize);
  $('heat').addEventListener('pointerleave',scheduleHideTooltip);
  $('heat').addEventListener('keydown',event=>{
    const buttons=[...$('heat').children],index=buttons.indexOf(event.target);if(index<0)return;
    const delta=heatMode==='day'?{ArrowLeft:-7,ArrowRight:7,ArrowUp:-1,ArrowDown:1}:{ArrowLeft:-1,ArrowRight:1,ArrowUp:-Math.ceil(buttons.length/2),ArrowDown:Math.ceil(buttons.length/2)};
    let next=event.key==='Home'?buttons.findIndex(b=>!b.disabled):event.key==='End'?buttons.findLastIndex(b=>!b.disabled):index+(delta[event.key]??NaN);
    if(!Number.isFinite(next)||next<0||next>=buttons.length||buttons[next].disabled)return;event.preventDefault();event.target.tabIndex=-1;buttons[next].tabIndex=0;buttons[next].focus();
  });
  $('selection-details').addEventListener('click',()=>{anchor=(selected?.from||value.today);period=heatMode;changeTab('details');});
  for(const [id,step]of [['previous',-1],['next',1]])$(id).addEventListener('click',()=>{
    if(period==='custom'){
      ensureCustomRange();
      const span=Math.max(1,Math.floor((Date.parse(customTo)-Date.parse(customFrom))/86400000)+1);
      if(step<0){customFrom=add(customFrom,-span);customTo=add(customTo,-span);}
      else{const nextTo=add(customTo,span);customTo=nextTo>value.today?value.today:nextTo;customFrom=add(customTo,-(span-1));}
      ensureCustomRange();
    }else{
      anchor=period==='day'?month(anchor,step):period==='week'?add(anchor,step*84):month(anchor,step*12);
    }
    renderChart({animate:true,direction:step});
  });
  $('locale').addEventListener('click',()=>void onLanguage(zh()?'en':'zh-CN'));
  $('refresh').addEventListener('click',async()=>{
    if(busy||disposed)return;busy=true;const button=$('refresh'),turn=600,started=performance.now();button.disabled=true;button.setAttribute('aria-busy','true');
    refreshMotion=button.querySelector('svg').animate([{transform:'rotate(0deg)'},{transform:'rotate(360deg)'}],{duration:turn,iterations:Infinity});
    try{await onRefresh();}
    catch{if(!disposed){text('alert',w('暂时无法刷新，请稍后重试','Refresh unavailable. Try again shortly.'));$('alert').hidden=false;}}
    finally{
      // Fast requests still paint one whole turn. Slow requests finish their
      // current turn, so cancel never snaps a half-rotated icon back to zero.
      if(!disposed){const elapsed=performance.now()-started,remaining=Math.max(turn,Math.ceil(elapsed/turn)*turn)-elapsed;
        await new Promise(resolve=>{finishRefresh=resolve;refreshDelay=setTimeout(resolve,Math.max(0,remaining));});}
      clearTimeout(refreshDelay);refreshDelay=null;finishRefresh=null;refreshMotion?.cancel();refreshMotion=null;busy=false;
      if(!disposed){button.disabled=false;button.setAttribute('aria-busy','false');}
    }
  });
  function setScrimStyles(open){
    scrim.style.backgroundColor=open?SCRIM_BG:'rgba(0, 0, 0, 0)';
    scrim.style.backdropFilter=open?SCRIM_BLUR:'blur(0px)';
    scrim.style.webkitBackdropFilter=open?SCRIM_BLUR:'blur(0px)';
  }
  function showScrim(animate=false){
    if(!hasPopover||!scrim.isConnected)return;
    scrimAnim?.cancel();scrimAnim=null;
    const canAnim=animate&&!reducedMotion.matches&&typeof scrim.animate==='function';
    setScrimStyles(!canAnim);
    scrim.hidden=false;
    if(scrim.matches(':popover-open'))scrim.hidePopover();
    scrim.showPopover();
    if(canAnim){
      const anim=scrim.animate([
        {backgroundColor:'rgba(0, 0, 0, 0)',backdropFilter:'blur(0px)',webkitBackdropFilter:'blur(0px)'},
        {backgroundColor:SCRIM_BG,backdropFilter:SCRIM_BLUR,webkitBackdropFilter:SCRIM_BLUR},
      ],{duration:MORPH_MS,easing:MOTION_EASE});
      scrimAnim=anim;
      anim.onfinish=()=>{if(scrimAnim===anim){scrimAnim=null;setScrimStyles(true);}};
      anim.oncancel=()=>{if(scrimAnim===anim)scrimAnim=null;};
    }
  }
  function hideScrim(animate=false){
    if(!hasPopover||!scrim.isConnected)return;
    scrimAnim?.cancel();scrimAnim=null;
    if(!scrim.matches(':popover-open')){scrim.hidden=true;setScrimStyles(false);return;}
    if(animate&&!reducedMotion.matches&&typeof scrim.animate==='function'){
      setScrimStyles(false);
      const anim=scrim.animate([
        {backgroundColor:SCRIM_BG,backdropFilter:SCRIM_BLUR,webkitBackdropFilter:SCRIM_BLUR},
        {backgroundColor:'rgba(0, 0, 0, 0)',backdropFilter:'blur(0px)',webkitBackdropFilter:'blur(0px)'},
      ],{duration:MORPH_MS,easing:MOTION_EASE});
      scrimAnim=anim;
      const done=()=>{if(scrimAnim===anim){scrimAnim=null;if(scrim.isConnected&&scrim.matches(':popover-open'))scrim.hidePopover();scrim.hidden=true;}};
      anim.onfinish=done;anim.oncancel=()=>{if(scrimAnim===anim)scrimAnim=null;};
    }else{
      scrim.hidePopover();scrim.hidden=true;setScrimStyles(false);
    }
  }
  const resolveOpener=()=>{const t=typeof opener==='function'?opener():opener;return t?.isConnected?t:null;};
  function close(){
    if(!dialog.open)return;
    endSliderDrag();closePriceEditor();closeRecalConfirm();closeYear(false);hideTooltip(true);
    stopChartMorph();stopHeatMorph();stopProjMorph();stopAllHeightAnims();
    stopModalAnimations();
    const canAnimate=hasPopover&&!reducedMotion.matches&&typeof closeGhost.animate==='function'&&closeGhost.isConnected;
    const targetEl=resolveOpener();
    let fromRect=null,targetRect=null,clonedPage=null,restShadow='none';
    if(canAnimate){
      fromRect=dialog.getBoundingClientRect();
      restShadow=getComputedStyle(dialog).boxShadow;
      if(targetEl){
        const r=targetEl.getBoundingClientRect();
        if(r.width>=6&&r.height>=6)targetRect=r;
      }
      if(fromRect.width>40&&fromRect.height>40){
        ghostStyle.textContent=css.textContent;
        for(const prev of [...ghostView.children])if(prev!==ghostStyle)prev.remove();
        clonedPage=page.cloneNode(true);
        clonedPage.removeAttribute('id');
        for(const el of clonedPage.querySelectorAll('[id],[popover],[role]')){
          el.removeAttribute('id');
          el.removeAttribute('popover');
          el.removeAttribute('role');
        }
        ghostView.append(clonedPage);
        clonedPage.scrollTop=page.scrollTop;
      }
    }
    dialog.close();
    hideScrim(canAnimate);
    if(canAnimate&&clonedPage&&fromRect){
      closeGhost.style.left=`${fromRect.left}px`;
      closeGhost.style.top=`${fromRect.top}px`;
      closeGhost.style.width=`${fromRect.width}px`;
      closeGhost.style.height=`${fromRect.height}px`;
      closeGhost.hidden=false;
      if(!closeGhost.matches(':popover-open'))closeGhost.showPopover();
      const m=targetRect?buildMorphFrames(targetRect,fromRect,{fromRadius:6,toRadius:18,restShadow,direction:'close'}):null;
      const clearSh=zeroShadow(restShadow);
      if(m){
        closeGhostFadeAnim=clonedPage.animate(m.pageFrames,{duration:MORPH_MS,easing:MOTION_EASE});
      }
      const anim=m
        ? closeGhost.animate(m.shellFrames,{duration:MORPH_MS,easing:MOTION_EASE})
        : closeGhost.animate([
            {transform:'translate3d(0,0,0) scale(1)',opacity:1,boxShadow:restShadow},
            {transform:'translate3d(0,8px,0) scale(0.94)',opacity:0,boxShadow:clearSh},
          ],{duration:MORPH_MS,easing:MOTION_EASE});
      closeGhostAnim=anim;
      const done=()=>{
        if(closeGhostAnim!==anim)return;
        closeGhostAnim=null;closeGhostFadeAnim?.cancel();closeGhostFadeAnim=null;
        if(closeGhost.isConnected){
          if(closeGhost.matches(':popover-open'))closeGhost.hidePopover();
          closeGhost.hidden=true;
        }
        for(const prev of [...ghostView.children])if(prev!==ghostStyle)prev.remove();
      };
      anim.onfinish=done;anim.oncancel=()=>{if(closeGhostAnim===anim){closeGhostAnim=null;closeGhostFadeAnim?.cancel();closeGhostFadeAnim=null;}};
    }
    targetEl?.focus({preventScroll:true});
  }
  $('close').addEventListener('click',close);dialog.addEventListener('cancel',event=>{event.preventDefault();close();});dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)close();}});
  const contentKey=data=>JSON.stringify([{...data,updatedAt:undefined},language.language,themeSignature()]);
  // CSS surfaces update immediately; JS model colors must follow in the same
  // theme change, rather than waiting for the next metrics poll.
  const themeObserver=new MutationObserver(()=>{if(!disposed&&value&&dialog.open){const key=contentKey(value);if(key!==lastKey){lastKey=key;render();}}});
  if(themeHostEl())themeObserver.observe(themeHostEl(),{attributes:true,attributeFilter:['data-pulse-theme','style']});
  return {open(data,trigger,initialTab=null,originRect=null){
      if(!data||disposed)return;
      const wasOpen=dialog.open;
      stopModalAnimations();
      accountKey=data.accountKey;value=data;opener=trigger;year||=data.today.slice(0,4);anchor||=data.today;
      if(initialTab&&['overview','details','projects','estimate'].includes(initialTab))tab=initialTab;
      lastKey=contentKey(data);render();
      if(!wasOpen){
        const trigEl=resolveOpener();
        const fromRect=originRect||(trigEl?trigEl.getBoundingClientRect():null);
        showScrim(true);
        dialog.showModal();
        syncTabInk(false);
        if(!reducedMotion.matches&&typeof dialog.animate==='function'){
          const toRect=dialog.getBoundingClientRect();
          const restSh=getComputedStyle(dialog).boxShadow;
          const m=buildMorphFrames(fromRect,toRect,{fromRadius:6,toRadius:18,restShadow:restSh,direction:'open'});
          if(m){
            openDialogAnim=dialog.animate(m.shellFrames,{duration:MORPH_MS,easing:MOTION_EASE});
            openPageAnim=page.animate(m.pageFrames,{duration:MORPH_MS,easing:MOTION_EASE});
          }else{
            const clearSh=zeroShadow(restSh);
            openDialogAnim=dialog.animate([
              {transform:'translate3d(0,8px,0) scale(0.94)',opacity:0,boxShadow:clearSh},
              {transform:'translate3d(0,0,0) scale(1)',opacity:1,boxShadow:restSh},
            ],{duration:MORPH_MS,easing:MOTION_EASE});
          }
        }
      }else{
        syncTabInk(false);
      }
    },
    update(data){if(disposed)return;if(!data){if(!value)return;value=null;lastKey='';heatGridSource=null;heatGridKey='';if(dialog.open){if(estDragging){pendingDeferredRender=true;return;}render();}return;}if(accountKey&&accountKey!==data.accountKey){stopChartMorph();stopHeatMorph();stopProjMorph();stopAllHeightAnims();lastChartMeta=null;lastHeatMeta=null;heatGridSource=null;heatGridKey='';selected=null;disabledModels.clear();expandedModels.clear();expandedProjects.clear();projPeriod='all';customFrom=null;customTo=null;estGroupId=null;estSelectedModel=null;year=data.today.slice(0,4);anchor=data.today;}accountKey=data.accountKey;value=data;if(!dialog.open)return;const key=contentKey(data);if(key===lastKey)return;lastKey=key;if(estDragging){pendingDeferredRender=true;return;}render();},
    restoreModal(){if(!disposed&&dialog.open&&dialog.isConnected&&!dialog.matches(':modal')){closeYear(false);dialog.close();showScrim(false);dialog.showModal();syncTabInk(false);}},
    close,syncGuideDismissed(){if(!replayGuide)dismissGuide();},dispose(){disposed=true;hideTooltip(true);stopChartMorph();stopHeatMorph();stopProjMorph();stopAllHeightAnims();stopModalAnimations();tabAnim?.cancel();rangeLabelAnim?.cancel();clearTimeout(heatAnimTimer);clearTimeout(chartAnimTimer);clearTimeout(projAnimTimer);hideScrim(false);endSliderDrag();themeObserver.disconnect();clearTimeout(refreshDelay);finishRefresh?.();refreshMotion?.cancel();closeYear(false);window.removeEventListener('resize',onWindowResize);window.removeEventListener('pointerup',endSliderDrag);window.removeEventListener('pointercancel',endSliderDrag);window.removeEventListener('mouseup',endSliderDrag);window.removeEventListener('blur',endSliderDrag);dialog.close();scrim.remove();closeGhost.remove();dialog.remove();backdrop.remove();},get isOpen(){return dialog.open;}};
};
