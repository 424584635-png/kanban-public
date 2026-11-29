/*!
 * charts.js — 骑手排班产能规划看板 · 零依赖纯前端 SVG 图表模块
 * 用法（无需构建、无 ES module）：
 *   Charts.figA(container, days, opts)   十四天 预估/实际推单 + 全天规划排班
 *   Charts.figB(container, slots, rows, A) 时段推单 / 时段在岗
 *   Charts.figC(container, lines, plan)   运力线 × 订单类型结构
 * 兼容 ES5：不使用箭头函数 / let / const / 模板字符串 / 默认参数。
 */
(function (global) {
  'use strict';

  /* ---------------------------------------------------------------- 基础工具 */

  function esc(s) {
    if (s === null || s === undefined) { return ''; }
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmt(n) {
    if (n === null || n === undefined || n === '') { return '-'; }
    var v = Number(n);
    if (isNaN(v) || !isFinite(v)) { return '-'; }
    var neg = v < 0;
    v = Math.abs(v);
    var s = (Math.round(v * 10) / 10).toString();
    var parts = s.split('.');
    var head = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + head + (parts[1] ? '.' + parts[1] : '');
  }

  function num(v) {
    var x = Number(v);
    return (isNaN(x) || !isFinite(x)) ? 0 : x;
  }

  function has(v) { return v !== null && v !== undefined && v !== '' && !isNaN(Number(v)); }

  function r1(v) { return Math.round(v * 10) / 10; }

  /* 每次渲染生成唯一后缀：同一页面出现多张图时，渐变 id 不会互相覆盖 */
  var UID = 0;
  function nextId(prefix) { UID += 1; return prefix + '-' + UID; }

  function pct1(v) { return (Math.round(v * 10) / 10).toFixed(1); }

  /* 粗略估算 <text> 渲染宽度（无需测量 DOM）：全角字符按 1em，半角按 .56em */
  function textW(s, size) {
    s = String(s === null || s === undefined ? '' : s);
    var w = 0, i, c;
    for (i = 0; i < s.length; i++) {
      c = s.charCodeAt(i);
      w += (c > 0x2e80 && c < 0xff65) ? 1 : 0.56;
    }
    return w * (size || 11);
  }

  /* 把字号压到能塞进 maxW 的宽度，最小 8.4px */
  function fitSize(s, maxW, base) {
    var w = textW(s, base);
    if (w <= maxW) { return base; }
    var sz = base * maxW / w;
    return Math.max(sz, 8.4);
  }

  /* 统一 SVG 外壳：字体继承宿主，宽度自适应 */
  function svgWrap(w, h, body) {
    return '<svg class="chsvg" viewBox="0 0 ' + w + ' ' + h + '"'
      + ' preserveAspectRatio="xMidYMid meet" role="img"'
      + ' style="font-family:inherit;display:block;width:100%;height:auto">'
      + body + '</svg>';
  }

  /* <text> 构造器；halo = 白色描边宽度（paint-order:stroke 让描边垫在字下） */
  function txt(x, y, s, o) {
    o = o || {};
    var a = ' x="' + r1(x) + '" y="' + r1(y) + '"';
    a += ' text-anchor="' + (o.anchor || 'start') + '"';
    a += ' font-size="' + (o.size || 11) + '"';
    if (o.weight) { a += ' font-weight="' + o.weight + '"'; }
    a += ' fill="' + (o.fill || '#4b5f76') + '"';
    if (o.halo) { a += ' stroke="#ffffff" stroke-width="' + o.halo + '" paint-order="stroke"'; }
    return '<text' + a + '>' + esc(s) + '</text>';
  }

  /* 带 <title> 的图形组（原生 tooltip） */
  function g(title, inner) {
    return '<g><title>' + esc(title) + '</title>' + inner + '</g>';
  }

  function rect(x, y, w, h, o) {
    o = o || {};
    var a = ' x="' + r1(x) + '" y="' + r1(y) + '" width="' + r1(Math.max(w, 0)) + '" height="' + r1(Math.max(h, 0)) + '"';
    if (o.rx !== undefined) { a += ' rx="' + o.rx + '"'; }
    a += ' fill="' + (o.fill || '#2b6fd4') + '"';
    if (o.opacity !== undefined) { a += ' fill-opacity="' + o.opacity + '"'; }
    if (o.stroke) { a += ' stroke="' + o.stroke + '" stroke-width="' + (o.sw || 0.8) + '"'; }
    return '<rect' + a + '/>';
  }

  /* 同列标签避让：同一 x 的多个标签，最小间距 15px；整体越界则整列上移 */
  function avoid(list, bottomY, gap) {
    gap = gap || 15;
    var groups = {}, keys = [], i, k;
    for (i = 0; i < list.length; i++) {
      k = String(list[i].x);
      if (!groups[k]) { groups[k] = []; keys.push(k); }
      groups[k].push(list[i]);
    }
    for (i = 0; i < keys.length; i++) {
      var a = groups[keys[i]];
      a.sort(function (p, q) { return p.y - q.y; });
      var last = -1e9, j;
      for (j = 0; j < a.length; j++) {
        if (a[j].y - last < gap) { a[j].y = last + gap; }
        last = a[j].y;
      }
      var over = a[a.length - 1].y - bottomY;
      if (over > 0) { for (j = 0; j < a.length; j++) { a[j].y -= over; } }
    }
    return list;
  }

  function emptyBox(container, msg) {
    container.innerHTML = '<div style="padding:18px;text-align:center;color:#98a8ba;font-size:12.5px">'
      + esc(msg || '暂无数据') + '</div>';
  }

  /* ============================================================== 图1 */

  /**
   * Charts.figA(container, days, opts)
   * days: 14 项，按日期升序
   *   {date, mmdd, wd, type, wx, kind:'past'|'future', push, actPush, head, isT1, isToday}
   * opts: {slots: [...]}（本图不使用，保留签名兼容）
   */
  function figA(container, days, opts) {
    if (!container) { return; }
    days = days || [];
    opts = opts || {};
    var n = days.length;
    if (!n) { emptyBox(container, '图1：无日期数据'); return; }

    var W = 1560, H = 440, L = 78, R = 78, T = 54, B = 350;
    var pw = W - L - R, ph = B - T, band = pw / n;
    function X(i) { return L + band * i + band * 0.5; }

    var push = [], act = [], head = [], maxV = 0, maxH = 0, i, d;
    for (i = 0; i < n; i++) {
      d = days[i] || {};
      push.push(num(d.push));
      act.push(has(d.actPush) ? num(d.actPush) : null);
      head.push(num(d.head));
      if (push[i] > maxV) { maxV = push[i]; }
      if (act[i] !== null && act[i] > maxV) { maxV = act[i]; }
      if (head[i] > maxH) { maxH = head[i]; }
    }
    var vmax = Math.max(maxV, 1) * 1.25;   /* 左轴：推单 */
    var hmax = Math.max(maxH, 1) * 2.2;    /* 右轴：人数 */

    function YL(v) { return T + ph - (v / vmax) * ph; }
    function YR(v) { return T + ph - (v / hmax) * ph; }

    var gGP = nextId('fa-gp'), gGO = nextId('fa-go'), gGG = nextId('fa-gg');
    var o = [];
    o.push('<defs>'
      + '<linearGradient id="' + gGP + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5b98ea"/><stop offset="1" stop-color="#2b6fd4"/></linearGradient>'
      + '<linearGradient id="' + gGO + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff9a52"/><stop offset="1" stop-color="#ff5a1f"/></linearGradient>'
      + '<linearGradient id="' + gGG + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c3cedb"/><stop offset="1" stop-color="#93a5b9"/></linearGradient>'
      + '</defs>');

    /* 复盘期 / 预测期 背景分区 */
    var split = n;
    for (i = 0; i < n; i++) { if ((days[i] || {}).kind === 'future') { split = i; break; } }
    var leftW = band * split, rightW = pw - leftW;
    if (split > 0) { o.push(rect(L, T, leftW, ph, { fill: 'rgba(92,132,190,.06)' })); }
    if (split < n) { o.push(rect(L + leftW, T, rightW, ph, { fill: 'rgba(43,111,212,.05)' })); }

    /* 网格 + 左右轴刻度 */
    for (var k = 0; k < 6; k++) {
      var gy = T + ph - ph * k / 5;
      o.push('<line x1="' + L + '" y1="' + r1(gy) + '" x2="' + (W - R) + '" y2="' + r1(gy) + '" stroke="#e3e9f1" stroke-width="1"/>');
      o.push(txt(L - 8, gy + 4, fmt(Math.round(vmax * k / 5)), { anchor: 'end', size: 11, fill: '#7f8fa3' }));
      o.push(txt(W - R + 8, gy + 4, fmt(Math.round(hmax * k / 5)), { anchor: 'start', size: 11, fill: '#a8863f' }));
    }

    /* 基线 + 分区分隔线 */
    o.push('<line x1="' + L + '" y1="' + B + '" x2="' + (W - R) + '" y2="' + B + '" stroke="#b9c6d6" stroke-width="1.2"/>');
    if (split > 0 && split < n) {
      var dx = r1(L + leftW);
      o.push('<line x1="' + dx + '" y1="' + T + '" x2="' + dx + '" y2="' + B + '" stroke="#b9c6d6" stroke-width="1.2"/>');
      var leftTxt = '复盘期（' + esc(days[0].mmdd) + '~' + esc(days[split - 1].mmdd) + '）';
      var rightTxt = '预测期（' + esc(days[split].mmdd) + '~' + esc(days[n - 1].mmdd) + '）';
      o.push(txt(L + leftW, 37, leftTxt + '｜' + rightTxt, { anchor: 'middle', size: 11, weight: 600, fill: '#5a6b80', halo: 2.4 }));
    }

    /* 柱 + 实际推单绿色横线 */
    var bw = band * 0.52;
    for (i = 0; i < n; i++) {
      d = days[i] || {};
      var bx = X(i) - bw / 2;
      var yTop = YL(push[i]);
      var fill = (d.kind === 'past') ? 'url(#' + gGG + ')' : 'url(#' + gGP + ')';
      if (d.isT1) { fill = 'url(#' + gGO + ')'; }
      var tip = d.date + ' ' + d.wd + ' · ' + d.type + ' · ' + d.wx
        + '｜预估 ' + fmt(push[i]) + ' 单｜全天规划 ' + fmt(head[i]) + ' 人';
      if (act[i] !== null) {
        var dev = push[i] ? (act[i] / push[i] - 1) * 100 : 0;
        tip += '｜实际 ' + fmt(act[i]) + ' 单（偏差 ' + (dev > 0 ? '+' : '') + pct1(dev) + '%）';
      }
      if (push[i] > 0) {
        o.push(g(tip, rect(bx, yTop, bw, B - yTop, { rx: 3.5, fill: fill, stroke: 'rgba(16,32,54,.16)', sw: 0.8 })));
      }
      if (act[i] !== null && act[i] > 0) {
        var ay = YL(act[i]);
        o.push(g(d.mmdd + ' 实际推单 ' + fmt(act[i]) + ' 单（' + fmt(push[i]) + ' 单的预估）',
          '<line x1="' + r1(bx - 2.5) + '" y1="' + r1(ay) + '" x2="' + r1(bx + bw + 2.5) + '" y2="' + r1(ay)
          + '" stroke="#1c8a5f" stroke-width="2.8" stroke-linecap="round"/>'));
      }
    }

    /* 金色虚线折线（读右轴）+ 白心圆点 */
    var pts = [];
    for (i = 0; i < n; i++) { pts.push(r1(X(i)) + ',' + r1(YR(head[i]))); }
    o.push(g('全天规划排班（人）', '<polyline points="' + pts.join(' ') + '" fill="none" stroke="#c8952c"'
      + ' stroke-width="2.2" stroke-dasharray="7 4" stroke-linejoin="round"/>'));
    for (i = 0; i < n; i++) {
      o.push(g((days[i] || {}).mmdd + ' 全天规划排班 ' + fmt(head[i]) + ' 人',
        '<circle cx="' + r1(X(i)) + '" cy="' + r1(YR(head[i])) + '" r="4" fill="#ffffff" stroke="#c8952c" stroke-width="2.2"/>'));
    }

    /* 数值标签 + 同列避让 */
    var LB = [];
    for (i = 0; i < n; i++) {
      d = days[i] || {};
      var cx = X(i);
      var greenY = (act[i] !== null && act[i] > 0) ? YL(act[i]) : null;
      var barTop = YL(push[i]);

      /* 实际推单：压在绿色横线上方 */
      if (greenY !== null) {
        LB.push({ x: cx, y: greenY - 8, t: fmt(act[i]), fill: '#1c8a5f', size: 11, halo: 2.6, weight: 700 });
      }
      /* 预估推单：柱顶上方；若与绿色横线太挤，改放柱体内（白字）避免与线打架 */
      if (push[i] > 0) {
        var crowded = greenY !== null && (greenY - barTop) < 34;
        if (crowded) {
          LB.push({ x: cx, y: barTop + 16, t: fmt(push[i]), fill: '#ffffff', size: 11.4, weight: 700, inBar: true, i: i });
        } else {
          LB.push({ x: cx, y: barTop - 8, t: fmt(push[i]), fill: d.isT1 ? '#c2400f' : '#123a6b', size: 11.4, halo: 2.6, weight: 700 });
        }
      }
      /* 全天规划排班人数：圆点下方 */
      if (head[i] > 0) {
        LB.push({ x: cx, y: YR(head[i]) + 18, t: fmt(head[i]) + '人', fill: '#8a5a06', size: 11.2, halo: 2.6, weight: 700, head: true, i: i });
      }
    }
    avoid(LB, B - 3, 15);
    for (i = 0; i < LB.length; i++) {
      var lb = LB[i];
      /* 落在柱体内的标签转白字，落在柱体外的用描边深色字，保证两种底色都可读 */
      var inBar = lb.inBar || (lb.head && lb.y > YL(push[lb.i]) + 4 && lb.y < B - 2);
      if (inBar) {
        /* 落在柱体内的字转白；浅灰柱上白字对比不足，改用深灰 */
        var barLight = (days[lb.i] || {}).kind === 'past';
        o.push(txt(lb.x, lb.y, lb.t, { anchor: 'middle', size: lb.size, weight: lb.weight || 700, fill: barLight ? '#2b3a4d' : '#ffffff' }));
      } else {
        o.push(txt(lb.x, lb.y, lb.t, { anchor: 'middle', size: lb.size, weight: lb.weight || 700, fill: lb.fill, halo: lb.halo }));
      }
    }

    /* x 轴两行：mmdd + 星期 */
    for (i = 0; i < n; i++) {
      d = days[i] || {};
      var cc = '#4b5f76';
      if (d.isT1) { cc = '#ff5a1f'; } else if (d.isToday) { cc = '#2b6fd4'; }
      o.push(txt(X(i), 372, d.mmdd, { anchor: 'middle', size: 11.8, weight: 800, fill: cc, halo: 2.4 }));
      o.push(txt(X(i), 390, d.wd, { anchor: 'middle', size: 10.8, weight: 500, fill: '#7f8fa3', halo: 2.4 }));
    }

    /* 顶部图例 */
    o.push(txt(6, 20, '图例', { size: 11.5, weight: 700, fill: '#5a6b80' }));
    var leg = [
      ['#93a5b9', '预估（复盘日）'],
      ['#2b6fd4', '未来预估'],
      ['#ff5a1f', 'T+1 明天'],
      ['#1c8a5f', '实际推单'],
      ['#c8952c', '排班人数']
    ];
    var lx = 430;
    for (i = 0; i < leg.length; i++) {
      o.push(g('图例：' + leg[i][1], rect(lx, 11, 14, 11, { rx: 2.5, fill: leg[i][0] })));
      o.push(txt(lx + 20, 20, leg[i][1], { size: 11.2, weight: 600, fill: '#4b5f76', halo: 2 }));
      lx += 152;
    }
    o.push(txt(W - 6, 20, '全天规划排班（人）', { anchor: 'end', size: 11.5, weight: 700, fill: '#a8863f' }));

    container.innerHTML = svgWrap(W, H, o.join(''));
  }

  /* ============================================================== 图2 */

  /**
   * Charts.figB(container, slots, rows, A)
   * slots: ['早餐1', ...] 共 11 个
   * rows:  [{slot, slot_push, act_q, head}]，与 slots 对齐（按 slot 名匹配）
   * A:     {push, peakSlot, isPast, isT1?}
   */
  function figB(container, slots, rows, A) {
    if (!container) { return; }
    slots = slots || [];
    rows = rows || [];
    A = A || {};
    var n = slots.length;
    if (!n) { emptyBox(container, '图2：无时段数据'); return; }

    var W = 1560, H = 434, L = 92, R = 94, T = 60, BT = 94;
    var pw = W - L - R, ph = H - T - BT, band = pw / n;
    function X(i) { return L + band * i + band * 0.5; }

    var bySlot = {}, i;
    for (i = 0; i < rows.length; i++) { if (rows[i] && rows[i].slot) { bySlot[rows[i].slot] = rows[i]; } }

    var q = [], aq = [], hh = [], maxV = 0, maxH = 0;
    for (i = 0; i < n; i++) {
      var r = bySlot[slots[i]] || {};
      q.push(num(r.slot_push));
      aq.push(has(r.act_q) ? num(r.act_q) : null);
      hh.push(num(r.head));
      if (q[i] > maxV) { maxV = q[i]; }
      if (aq[i] !== null && aq[i] > maxV) { maxV = aq[i]; }
      if (hh[i] > maxH) { maxH = hh[i]; }
    }
    var isP = !!A.isPast;
    var vmax = Math.max(maxV, 1) * 1.22;
    var hmax = Math.max(maxH, 1) * 2.7;
    function YL(v) { return T + ph - (v / vmax) * ph; }
    function YR(v) { return T + ph - (v / hmax) * ph; }

    var gGP = nextId('fb-gp'), gGO = nextId('fb-go'), gGG = nextId('fb-gg');
    var o = [];
    o.push('<defs>'
      + '<linearGradient id="' + gGP + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5b98ea"/><stop offset="1" stop-color="#2b6fd4"/></linearGradient>'
      + '<linearGradient id="' + gGO + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff9a52"/><stop offset="1" stop-color="#ff5a1f"/></linearGradient>'
      + '<linearGradient id="' + gGG + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4ecb95"/><stop offset="1" stop-color="#1c8a5f"/></linearGradient>'
      + '</defs>');

    /* 峰值时段竖条高亮 */
    var pk = A.peakSlot;
    for (i = 0; i < n; i++) {
      if (pk && slots[i] === pk) {
        o.push(rect(L + band * i + 3, T - 8, band - 6, ph + 8, { fill: 'rgba(255,90,31,.075)' }));
      }
    }

    /* 网格 + 左右轴 */
    for (var k = 0; k < 6; k++) {
      var gy = T + ph - ph * k / 5;
      o.push('<line x1="' + L + '" y1="' + r1(gy) + '" x2="' + (W - R) + '" y2="' + r1(gy) + '" stroke="#e3e9f1" stroke-width="1"/>');
      o.push(txt(L - 8, gy + 4, fmt(Math.round(vmax * k / 5)), { anchor: 'end', size: 11, fill: '#7f8fa3' }));
      o.push(txt(W - R + 8, gy + 4, fmt(Math.round(hmax * k / 5)), { anchor: 'start', size: 11, fill: '#a8863f' }));
    }
    o.push('<line x1="' + L + '" y1="' + (T + ph) + '" x2="' + (W - R) + '" y2="' + (T + ph) + '" stroke="#c2cede" stroke-width="1.2"/>');

    /* 柱：复盘日双柱并排，否则单柱 */
    var bw = band * (isP ? 0.30 : 0.52);
    var estFill = A.isT1 ? 'url(#' + gGO + ')' : 'url(#' + gGP + ')';
    for (i = 0; i < n; i++) {
      var s = slots[i];
      if (q[i] > 0) {
        var y1 = YL(q[i]);
        var x1 = isP ? (X(i) - (bw + 3)) : (X(i) - bw / 2);
        o.push(g(s + ' · 预估推单 ' + fmt(q[i]) + ' 单',
          rect(x1, y1, bw, T + ph - y1, { rx: 4, fill: estFill, stroke: 'rgba(16,32,54,.16)', sw: 0.8 })));
      }
      if (isP && aq[i] !== null) {
        var y2 = YL(aq[i]);
        o.push(g(s + ' · 实际推单 ' + fmt(aq[i]) + ' 单',
          rect(X(i) + 3, y2, bw, T + ph - y2, { rx: 4, fill: 'url(#' + gGG + ')', stroke: 'rgba(16,32,54,.16)', sw: 0.8 })));
      }
    }

    /* 金色虚线折线：时段在岗（右轴） */
    var pts = [];
    for (i = 0; i < n; i++) { pts.push(r1(X(i)) + ',' + r1(YR(hh[i]))); }
    o.push(g('时段在岗人数（右轴）', '<polyline points="' + pts.join(' ') + '" fill="none" stroke="#c8952c"'
      + ' stroke-width="2.2" stroke-dasharray="7 4" stroke-linejoin="round"/>'));
    for (i = 0; i < n; i++) {
      o.push(g(slots[i] + ' 时段在岗 ' + fmt(hh[i]) + ' 人',
        '<circle cx="' + r1(X(i)) + '" cy="' + r1(YR(hh[i])) + '" r="4" fill="#ffffff" stroke="#c8952c" stroke-width="2.2"/>'));
    }

    /* 标签 + 同列避让 */
    var LB = [];
    for (i = 0; i < n; i++) {
      if (isP && aq[i] !== null && q[i] > 0) {
        var t1 = '预 ' + fmt(q[i]) + ' ※实 ' + fmt(aq[i]);
        LB.push({ i: i, x: X(i), y: Math.min(YL(q[i]), YL(aq[i])) - 11, t: t1, fill: '#26415f', size: fitSize(t1, band * 0.86, 11.2) });
      } else if (q[i] > 0) {
        var t2 = fmt(q[i]);
        LB.push({ i: i, x: X(i), y: YL(q[i]) - 11, t: t2, fill: A.isT1 ? '#c2400f' : '#123a6b', size: fitSize(t2, band * 0.86, 11.6) });
      }
      if (hh[i] > 0) {
        var t3 = fmt(hh[i]) + '人';
        LB.push({ i: i, x: X(i), y: YR(hh[i]) + 21, t: t3, fill: '#8a5a06', size: fitSize(t3, band * 0.86, 11.2), head: true });
      }
    }
    avoid(LB, T + ph - 3, 15);
    for (i = 0; i < LB.length; i++) {
      var lb = LB[i];
      var white = (lb.fill === '#26415f' && q[lb.i] > 0 && lb.y > YL(q[lb.i]))
        || (lb.head && !isP && q[lb.i] > 0 && lb.y > YL(q[lb.i]) + 4 && lb.y < T + ph - 2);
      if (white) {
        o.push(txt(lb.x, lb.y, lb.t, { anchor: 'middle', size: lb.size, weight: 700, fill: '#ffffff' }));
      } else {
        o.push(txt(lb.x, lb.y, lb.t, { anchor: 'middle', size: lb.size, weight: 700, fill: lb.fill, halo: 2.6 }));
      }
    }

    /* x 轴：时段名（峰值加粗橙色 ▼）+ 全天占比 */
    var tot = num(A.push);
    for (i = 0; i < n; i++) {
      var isPk = pk && slots[i] === pk;
      o.push(txt(X(i), T + ph + 21, (isPk ? '▼ ' : '') + slots[i], {
        anchor: 'middle', size: 11.6, weight: isPk ? 800 : 600, fill: isPk ? '#ff5a1f' : '#4b5f76', halo: 2.4
      }));
      o.push(txt(X(i), T + ph + 38, tot ? pct1(q[i] / tot * 100) + '%' : '-', {
        anchor: 'middle', size: 10.6, weight: 500, fill: '#98a8ba', halo: 2.2
      }));
    }

    /* 标题 + 图例 */
    o.push(txt(6, 22, '时段推单（单）', { size: 11.5, weight: 700, fill: '#5a6b80' }));
    var leg = [[A.isT1 ? '#ff5a1f' : '#2b6fd4', A.isT1 ? 'T+1 预估' : '预估'], ['#1c8a5f', '实际'], ['#c8952c', '时段在岗（人）']];
    var lx = 200;
    for (i = 0; i < leg.length; i++) {
      if (leg[i][1] === '实际' && !isP) { continue; }
      o.push(g('图例：' + leg[i][1], rect(lx, 13, 14, 11, { rx: 2.5, fill: leg[i][0] })));
      o.push(txt(lx + 20, 22, leg[i][1], { size: 11.4, weight: 600, fill: '#4b5f76', halo: 2 }));
      lx += 110;
    }
    o.push(txt(W - 6, 22, '时段在岗（人）', { anchor: 'end', size: 11.5, weight: 700, fill: '#a8863f' }));

    container.innerHTML = svgWrap(W, H, o.join(''));
  }

  /* ============================================================== 图3 */

  /**
   * Charts.figC(container, lines, plan)
   * lines: [{line, nonGroup, group, over4km, total}]
   * plan:  {专送:50, 优选:5, ...}（规划占比 %）
   */
  function figC(container, lines, plan) {
    if (!container) { return; }
    lines = lines || [];
    plan = plan || {};
    var n = lines.length;
    if (!n) { emptyBox(container, '图3：无运力线数据'); return; }

    var W = 1560, H = 354;
    var LX = 106;          /* 左侧线名右对齐位置 */
    var X0 = 118, X1 = 1168;   /* 条形区 */
    var TOP = 58, ROW = 57, BARH = 13, GAP = 3;
    var SPAN = X1 - X0;
    var i, k;

    var maxTotal = 0;
    for (i = 0; i < n; i++) { if (num(lines[i].total) > maxTotal) { maxTotal = num(lines[i].total); } }
    maxTotal = Math.max(maxTotal, 1);
    var scale = SPAN / maxTotal;

    var barBottom = TOP + (n - 1) * ROW + 3 * BARH + 2 * GAP;   /* 最后一根条底 */
    var gridBottom = barBottom + 6;

    var o = [];
    o.push(txt(6, 20, '运力线', { size: 11.5, weight: 700, fill: '#5a6b80' }));

    /* 图例 */
    var leg = [['#2b6fd4', '非拼团订单'], ['#ff8a3d', '拼团订单'], ['#7b5cd6', '4km以上订单']];
    var lx = 210;
    for (i = 0; i < leg.length; i++) {
      o.push(g('图例：' + leg[i][1], rect(lx, 11, 14, 11, { rx: 2.5, fill: leg[i][0] })));
      o.push(txt(lx + 20, 20, leg[i][1], { size: 11.4, weight: 600, fill: '#4b5f76', halo: 2 }));
      lx += 156;
    }

    /* 顶部网格刻度（共享绝对刻度） */
    for (k = 1; k <= 4; k++) {
      var gx = X0 + SPAN * k / 4;
      o.push('<line x1="' + r1(gx) + '" y1="50" x2="' + r1(gx) + '" y2="' + r1(gridBottom) + '" stroke="#edf1f6" stroke-width="1"/>');
      o.push(txt(gx, 44, fmt(Math.round(maxTotal * k / 4)), { anchor: 'middle', size: 10.2, weight: 500, fill: '#98a8ba', halo: 2.2 }));
    }

    var colors = ['#2b6fd4', '#ff8a3d', '#7b5cd6'];
    var keys = ['nonGroup', 'group', 'over4km'];
    var names = ['非拼团订单', '拼团订单', '4km以上订单'];

    for (i = 0; i < n; i++) {
      var ln = lines[i] || {};
      var baseY = TOP + i * ROW;
      var total = num(ln.total);

      o.push(txt(LX, baseY + BARH / 2 + 4, ln.line, { anchor: 'end', size: 13, weight: 700, fill: '#12233d', halo: 2.4 }));

      for (k = 0; k < 3; k++) {
        var v = num(ln[keys[k]]);
        var share = total ? v / total * 100 : 0;
        var by = baseY + k * (BARH + GAP);
        var w = v > 0 ? Math.max(v * scale, 2) : 0;
        var tip = ln.line + ' · ' + names[k] + '：复盘期 ' + fmt(v) + ' 单（占该线 ' + pct1(share) + '%）';

        if (w > 0) {
          o.push(g(tip, rect(X0, by, w, BARH, { rx: 3, fill: colors[k], opacity: 0.92 })));
        }

        var label = fmt(v) + ' ｜ ' + pct1(share) + '%';
        /* 占比 <18% 或条内放不下时，字移到条外右侧（深灰） */
        var inside = share >= 18 && w >= textW(label, 11.2) + 18;
        if (inside) {
          o.push(txt(X0 + 8, by + BARH - 2.4, label, { size: 11.2, weight: 700, fill: '#ffffff' }));
        } else {
          var ox = Math.min(X0 + w + 8, 1128);
          o.push(txt(ox, by + BARH - 2.4, label, { size: 11.2, weight: 700, fill: '#4b5f76', halo: 2 }));
        }
      }

      /* 行分隔基线 */
      var bl = baseY + 3 * BARH + 2 * GAP + 6;
      o.push('<line x1="' + X0 + '" y1="' + r1(bl) + '" x2="' + X1 + '" y2="' + r1(bl) + '" stroke="#e6ebf2" stroke-width="1"/>');

      /* 右侧合计 + 规划占比 */
      var pv = plan[ln.line];
      var rightTxt = '复盘期合计 ' + fmt(total) + ' 单 ｜ 规划占比 ' + (pv === undefined || pv === null ? '-' : pv + '%');
      o.push(txt(1180, baseY + (3 * BARH + 2 * GAP) / 2 + 4, rightTxt, { size: 11.6, weight: 700, fill: '#4b5f76', halo: 2.2 }));
    }

    container.innerHTML = svgWrap(W, H, o.join(''));
  }

  /* ---------------------------------------------------------------- 挂载 */

  global.Charts = {
    version: '1.0.0',
    fmt: fmt,
    escape: esc,
    figA: figA,
    figB: figB,
    figC: figC
  };

})(typeof window !== 'undefined' ? window : this);
