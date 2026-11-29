/* =========================================================================
 * 骑手排班产能规划看板 · 复刻版
 * render.js —— 纯渲染层：给定数据，产出各板块 HTML
 * 不发起请求、不绑定事件，便于单独测试与替换数据源。
 * ========================================================================= */
(function (global) {
  "use strict";

  function esc(s) {
    return String(s === null || s === undefined ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  function f(x) {
    if (x === null || x === undefined || x === "") return "—";
    var n = Number(x);
    if (!isFinite(n)) return "—";
    return n.toLocaleString("zh-CN", { maximumFractionDigits: 1 });
  }
  function fi(x) {
    if (x === null || x === undefined || x === "") return "—";
    var n = Number(x);
    if (!isFinite(n)) return "—";
    return n.toLocaleString("zh-CN", { maximumFractionDigits: 0 });
  }
  function pct(x, d) {
    if (x === null || x === undefined || x === "") return "—";
    var n = Number(x);
    if (!isFinite(n)) return "—";
    return n.toFixed(d === undefined ? 1 : d) + "%";
  }
  function devClass(v) {
    if (v === null || v === undefined || v === "") return "lo";
    var a = Math.abs(Number(v));
    return a <= 5 ? "dev-good" : (a <= 10 ? "dev-warn" : "dev-bad");
  }
  function devText(v) {
    if (v === null || v === undefined || v === "") return "—";
    var n = Number(v);
    return (n > 0 ? "+" : "") + n.toFixed(1) + "%";
  }
  function pill(text, cls) { return '<span class="pill ' + cls + '">' + esc(text) + "</span>"; }
  function typePill(t) {
    var c = t === "工作日" ? "p-wd" : (t === "周末" ? "p-we" : "p-ho");
    return pill(t, c);
  }
  function wxPill(w, text) {
    // 展示真实气象描述（小雨/中雨/阵雨…）；"恶天"仍用醒目样式
    var label = text || w;
    var bad = (w === "恶天");
    return pill(label, bad ? "p-rain" : (label === "无雨" || label === "晴" ? "p-ok" : "p-wx"));
  }

  /* ---------- 页头 ---------- */
  function header(D) {
    var m = D.meta;
    var tags = (m.tags || []).map(function (t, i) {
      return i === 0
        ? '<span class="tag" style="background:#fff;color:#c0392b;border-color:#c0392b;font-weight:700">' + esc(t) + "</span>"
        : '<span class="tag">' + esc(t) + "</span>";
    }).join("");
    return '<div class="hd"><h1>' + esc(m.headTitle || "骑手排班产能规划看板") + "</h1>" +
      '<div class="sub">' + esc(m.subtitle) + "</div>" +
      "<div>" + tags + "</div>" +
      '<div class="stamp">' + esc(m.stamp).replace(/\n/g, "<br>") + "</div></div>";
  }

  /* ---------- KPI 卡 ---------- */
  function kpis(D) {
    var K = D.kpi, P = D.config.planEff;
    var future = D.days.filter(function (d) { return d.kind !== "past"; });
    var peakDayRec = D.days.filter(function (d) { return d.mmdd === K.peak_day; })[0];
    var peakPush = peakDayRec ? peakDayRec.push : Math.max.apply(null, future.map(function (d) { return d.push; }));
    var maxHead = Math.max.apply(null, D.days.map(function (d) { return d.headcount; }));
    var maxHeadDay = D.days.filter(function (d) { return d.headcount === maxHead; })[0];
    var pzLine = D.efficiencyCheck.filter(function (e) { return e.line === "普通众包"; })[0] || {};
    var nfCfg = D.config.nightFallback || {};
    var cards = [
      { c: "amber", lab: "近一周预估偏差 MAPE", big: Number(K.bt_mape).toFixed(1), unit: "%",
        note: "as-of 回测 " + K.past_n + " 天（每天只用该日之前的数据预测当日）；实际÷预估整体比值 " + Number(K.bt_bias).toFixed(4) + "，偏差超 ±10% 共 " + K.bt_over10 + " 天；全天人数偏差因无实际在岗数据本版不展示" },
      { c: "", lab: "七天推单总量预估", big: fi(K.tot7), unit: "单",
        note: "日均 " + f(K.tot7 / 7) + " 单；峰值日 " + K.peak_day + " " + fi(peakPush) + " 单" },
      { c: "blue", lab: "七天平均全天规划排班", big: fi(K.avg_head), unit: "人",
        note: "全天口径 = 当日总推单 × 实测/规划占比 ÷ 规划人效（专送" + P["专送"] + "/优选" + P["优选"] + "/蜂跑" + P["蜂跑"] + "/优远" + P["优远"] + "/普众" + P["普通众包"] + " 实测）；五线统一按人效折算；线级单量与全天人数均为五线口径" },
      { c: "blue", lab: "下发人数(全天/峰值取大)", big: fi(K.avg_rose), unit: "人",
        note: "全天口径峰值 " + fi(maxHead) + "（" + (maxHeadDay ? maxHeadDay.mmdd : "—") + "）；花名册峰值 " + fi(K.peak_head) + "（" + K.peak_day + "）" },
      { c: "", lab: "峰值时段 " + K.peak_slot, big: fi(K.peak_slot_avg), unit: "人",
        note: "七天日均；单日最高 " + fi(K.peak_slot_max) + "（" + ((D.days.filter(function (d) { return d.peak.head === K.peak_slot_max; })[0] || {}).mmdd || "—") + "）" },
      { c: "green", lab: "时段健康人效覆盖", big: Number(K.cover).toFixed(1), unit: "%",
        note: K.cells + " 个「日期x时段x运力线」格中 " + K.fine + " 格命中最细粒度（日型x天气），" + K.degrade + " 格降级" },
      { c: "amber", lab: "人效偏离最大线", big: "普通众包 " + (pzLine.dev || "—"), unit: "",
        note: "规划 vs 近7天实测：" + D.efficiencyCheck.map(function (e) { return e.line + " " + e.dev; }).join(" / ") + "；超15%需复核" },
      { c: "green", lab: "单量占比", big: "普众" + (Math.round(D.config.shareRatio["普通众包"] * 1000) / 10) + "% 实测", unit: "",
        note: "普众按近7天实测推单占比；剩余份额按专送60:优选5:蜂跑20:优远8 归一化分摊，逐日滚动；尾差计入专送" },
      { c: "blue", lab: "普众实测人效", big: f(P["普通众包"]), unit: "单/人日",
        note: "近7天 普众推单÷活跃骑手（当天完单>1）实测，逐日滚动；全天人数 = 普众分配单量 ÷ 该实测人效" },
      { c: "blue", lab: "专送夜宵兜底", big: (nfCfg.triggered || 0) + " 格", unit: "",
        note: "专送 夜宵1/2/3 下发人数 = max(时段折算 calc, 相似日历史实际在岗 hist 上取整)：七天 21 格中 " + (nfCfg.triggered || 0) + " 格触发，合计上浮 +" + (nfCfg.upliftTotal || 0) + " 人次" },
      { c: "amber", lab: "线级口径冲突点", big: fi(K.nfl), unit: "处",
        note: "该线某时段折算在岗 > 全天折算人数，跨 7 天；根因是该线各时段人效累加达不到规划人效" },
      { c: "green", lab: "60天基数池结构", big: K.hpool + "天", unit: "",
        note: K.dty["工作日"] + "工作 / " + K.dty["周末"] + "周末 / " + K.dty["法定节假日"] + "节假日 / " + K.dty["调休上班日"] + "调休；恶天 " + K.wx["恶天"] + " 天" }
    ];
    return '<div class="row" id="kpi">' + cards.map(function (k) {
      return '<div class="card kpi ' + k.c + '"><div class="lab">' + esc(k.lab) + "</div>" +
        '<div class="big">' + k.big + (k.unit ? "<small>" + esc(k.unit) + "</small>" : "") + "</div>" +
        '<div class="note">' + esc(k.note) + "</div></div>";
    }).join("") + "</div>";
  }

  /* ---------- Tabs ---------- */
  var TABS = [
    ["a", "一 · 未来七天+近一周复盘"],
    ["b", "二 · 分时段推单与在岗"],
    ["heat", "三 · 时段×日期矩阵"],
    ["pool", "四 · 60天基准日池"],
    ["struct", "五 · 时段健康人效矩阵"],
    ["chk", "六 · 订单结构校验"],
    ["param", "七 · 口径·参数·校验"]
  ];
  function tabs(active) {
    return '<div class="tabs" id="tabs">' + TABS.map(function (t) {
      return '<button data-t="' + t[0] + '"' + (t[0] === active ? ' class="on"' : "") + ">" + esc(t[1]) + "</button>";
    }).join("") + "</div>";
  }

  /* ---------- 板块一 ---------- */
  function rowClass(d, C) {
    if (d.date === C.dates.nx) return "row-t1";
    if (d.kind === "past") return "row-past";
    if (d.date === C.dates.rd) return "row-today";
    return "";
  }
  function dayLabel(d, C) {
    if (d.kind === "past") {
      var s = d.mmdd + '<span class="pasttag">复盘</span>';
      if (d.date === C.dates.t0) s += '<span class="todaytag">数据日</span>';
      return s;
    }
    var s2 = d.mmdd;
    if (d.date === C.dates.nx) s2 += '<span class="t1tag">T+1 明天 · 今日 12:00 需下发</span>';
    else if (d.date === C.dates.rd) s2 += '<span class="todaytag">今天</span>';
    return s2;
  }
  function restShape(d) { return esc(d.bucket) + "连休" + d.L + "天·第" + d.pos; }

  function dayCells(d, D) {
    var C = D.config, isPast = d.kind === "past";
    var out = [];
    out.push("<td>" + dayLabel(d, C) + "</td>");
    out.push("<td>" + esc(d.wd) + "</td>");
    out.push("<td>" + typePill(d.type) + "</td>");
    out.push("<td>" + restShape(d) + "</td>");
    out.push("<td>" + wxPill(d.wx, d.wxText) + "</td>");
    out.push('<td style="text-align:left;font-size:11.6px;color:#5c6f88">' + esc(d.base.text) + "</td>");
    out.push("<td><b>" + fi(d.push) + "</b></td>");
    out.push("<td>" + (isPast ? fi(d.actual.push) : "—") + "</td>");
    out.push("<td class='" + (isPast ? devClass(d.actual.devPush) : "lo") + "'>" + (isPast ? devText(d.actual.devPush) : "—") + "</td>");
    C.lines.forEach(function (l) {
      var L = d.lines[l] || {};
      out.push("<td>" + fi(L.push) + "</td>");
      var cell = "<td class='hlc'>" + fi(L.full);
      if (isPast && L.rider !== null && L.rider !== undefined) cell += "<span class='chip'>实" + fi(L.rider) + "</span>";
      out.push(cell + "</td>");
    });
    out.push("<td class='hlc'><b>" + fi(d.headcount) + "</b></td>");
    out.push("<td>" + (isPast ? fi(d.actual.headcount) : "—") + "</td>");
    out.push("<td class='" + (isPast ? devClass(d.actual.devHead) : "lo") + "'>" + (isPast ? devText(d.actual.devHead) : "—") + "</td>");
    out.push("<td>" + esc(d.peak.slot) + "</td>");
    out.push("<td class='hlc'>" + fi(d.peak.head) + "</td>");
    out.push("<td>" + (isPast ? fi(d.actual.peakHead) : "—") + "</td>");
    out.push("<td class='hlc'><b>" + fi(Math.max(d.headcount, d.peak.head)) + "</b></td>");
    out.push("<td>" + (d.conflict.lines ? '<span class="flag">' + d.conflict.lines + "</span>" : '<span class="lo">-</span>') + "</td>");
    return out;
  }

  function secA(D) {
    var C = D.config;
    var future = D.days.filter(function (d) { return d.kind !== "past"; });
    var past = D.days.filter(function (d) { return d.kind === "past"; });
    var head = "<thead><tr><th>日期</th><th>星期</th><th>日型</th><th>连休形态</th><th>天气</th>" +
      "<th>相似基准日(权重)</th><th>预估推单</th><th>实际推单</th><th>单量偏差</th>";
    C.lines.forEach(function (l) {
      var showPct = (l === "专送" || l === "蜂跑");
      var pct = showPct ? "<br><span style='font-size:10.5px;font-weight:400'>占" + Math.round(C.shareRatio[l] * 100) + "%</span>" : "";
      head += "<th>" + esc(l) + " 单" + pct + "</th><th>" + esc(l) + " 人</th>";
    });
    head += "<th>全天规划<br>排班(人)</th><th>实际到岗<br>人日</th><th>人数偏差</th><th>峰值时段</th>" +
      "<th>峰值时段<br>在岗(人)</th><th>峰值<br>实际在岗</th><th>下发人数<br>(全天/峰值取大)</th><th>冲突线</th></tr></thead>";

    var body = "<tbody>";
    body += '<tr class="tot"><td colspan="27" style="text-align:left;font-size:12.5px;color:#8a4b04">▼ 未来七天排班规划（' +
      future[0].mmdd + " ~ " + future[future.length - 1].mmdd + "，人数按预估推单折算（统一乘偏差修正系数 " + C.corr.value +
      "，即复盘期实际/预估）；" +
      "橙行 = T+1（" + (C.dates.nx || "").slice(5).replace("-", "/") + "，当日 12:00 需下发）、蓝行 = 今天（" +
      (C.dates.rd || "").slice(5).replace("-", "/") + "）；<b>预估锁定</b>：每天首次发布后冻结，" +
      "当天/次日不再改动，与实际偏差仅作复盘</td></tr>";
    future.forEach(function (d) {
      body += '<tr class="' + rowClass(d, C) + '">' + dayCells(d, D).join("") + "</tr>";
    });

    var fp = future.reduce(function (a, d) { return a + d.push; }, 0);
    var fh = future.reduce(function (a, d) { return a + d.headcount; }, 0) / future.length;
    var fpk = future.reduce(function (a, d) { return a + d.peak.head; }, 0) / future.length;
    var fconf = future.reduce(function (a, d) { return a + (d.conflict.lines || 0); }, 0);
    var t = '<tr class="tot"><td>未来七天合计 / 日均</td><td>' + fi(fp) + "</td><td>—</td><td>—</td>";
    C.lines.forEach(function (l) {
      var p = future.reduce(function (a, d) { return a + (d.lines[l] ? d.lines[l].push : 0); }, 0);
      var hh = future.reduce(function (a, d) { return a + (d.lines[l] ? d.lines[l].full : 0); }, 0) / future.length;
      t += "<td>" + fi(p) + "</td><td>" + f(hh) + "</td>";
    });
    t += "<td>" + f(fh) + "</td><td>—</td><td>—</td><td>—</td><td>" + f(fpk) + "</td><td>—</td><td>" + f(fh) + "</td><td>" + fconf + "</td></tr>";
    body += t;

    body += '<tr class="tot"><td colspan="27" style="text-align:left;font-size:12.5px;color:#42586f">▼ 近一周预估 → 实际复盘（' +
      past[0].mmdd + " ~ " + past[past.length - 1].mmdd + "，共 " + past.length + " 天，逐日 as-of 重算）</td></tr>";
    past.forEach(function (d) {
      body += '<tr class="' + rowClass(d, C) + '">' + dayCells(d, D).join("") + "</tr>";
    });

    var pp = past.reduce(function (a, d) { return a + d.push; }, 0);
    var pa = past.reduce(function (a, d) { return a + d.actual.push; }, 0);
    var pdev = (pa / pp - 1) * 100;
    var ph = past.reduce(function (a, d) { return a + d.headcount; }, 0) / past.length;
    var ppk = past.reduce(function (a, d) { return a + d.peak.head; }, 0) / past.length;
    var pconf = past.reduce(function (a, d) { return a + (d.conflict.lines || 0); }, 0);
    var t2 = '<tr class="tot"><td>近一周合计 / 日均（预估 → 实际）</td><td>' + fi(pp) + "</td><td>" + fi(pa) +
      "</td><td class='" + devClass(pdev) + "'>" + devText(pdev) + "</td>";
    C.lines.forEach(function (l) {
      var a1 = past.reduce(function (a, d) { return a + (d.lines[l] ? d.lines[l].push : 0); }, 0);
      var a2 = past.reduce(function (a, d) { return a + (d.lines[l] ? (d.lines[l].act || 0) : 0); }, 0);
      var h1 = past.reduce(function (a, d) { return a + (d.lines[l] ? d.lines[l].full : 0); }, 0) / past.length;
      var h2 = past.reduce(function (a, d) { return a + (d.lines[l] ? (d.lines[l].rider || 0) : 0); }, 0) / past.length;
      t2 += "<td>" + fi(a1) + "→" + fi(a2) + "</td><td>" + f(h1) + "→" + f(h2) + "</td>";
    });
    t2 += "<td>" + f(ph) + "</td><td>—</td><td>—</td><td>—</td><td>" + f(ppk) + "</td><td>—</td><td>" + f(ph) + "</td><td>" + fconf + "</td></tr>";
    body += t2 + "</tbody>";

    return '<div class="sec on" id="s-a"><h2>一、未来七天全天排班（T+1~T+7）＋ 近一周预估复盘</h2>' +
      '<div class="desc">' + esc(D.texts.descs[0] || "") + "</div>" +
      '<div class="cbox card"><h3>图1 · 十四天预估推单 / 实际推单 / 全天规划排班</h3>' +
      '<div class="cn">灰柱 = 已落地复盘日的<b>预估</b>推单，蓝柱 = 未来七天预估，橙柱 = T+1；绿色横线 = 该日<b>实际</b>推单（仅复盘日有）；金色虚线圆点 = 该日<b>全天规划排班人数</b>（读右轴）。柱顶数字为推单（单），圆点旁数字为排班（人）。</div>' +
      '<div class="chartwrap" id="c1wrap"></div></div>' +
      '<div class="tblwrap card"><table id="tblA">' + head + body + "</table></div>" +
      '<div class="ctl"><button class="btn" data-export="tblA">导出表A为CSV</button></div></div>';
  }

  /* ---------- 板块二 ---------- */
  function secB(D) {
    var C = D.config;
    var opts = D.days.map(function (d) {
      var pre = d.kind === "past" ? "复盘 · " : (d.date === C.dates.nx ? "◆ T+1 明天 " : (d.date === C.dates.rd ? "◇ 今天 " : "预估 · "));
      return '<option value="' + d.date + '">' + esc(pre + d.mmdd + " " + d.wd + "（" + d.type + "）") + "</option>";
    }).join("");
    var nx = D.days.filter(function (d) { return d.date === C.dates.nx; })[0] || {};
    return '<div class="sec" id="s-b"><h2>二、分时段推单与在岗人数（近一周复盘日 + 未来七天可切换）</h2>' +
      '<div class="desc">' + esc(D.texts.descs[1] || "") + "</div>" +
      '<div class="ctl"><label>选择日期</label><select id="selDate">' + opts + "</select>" +
      '<button class="btn" data-export="tblB">导出当前表CSV</button>' +
      '<span class="desc" style="margin:0">默认落在 T+1（' + esc(nx.mmdd || "") + "）。</span></div>" +
      '<div class="cbox card"><h3>图2 · 当日 11 个物流时段推单与在岗人数</h3>' +
      '<div class="cn">柱 = 该时段<b>预估推单</b>（切到复盘日时并列给出<b>实际</b>推单，双柱并排），金色折线 = 该时段<b>折算在岗人数</b>（读右轴）；柱顶标注单量，折线点标注人数，峰值时段列顶部 ▼。随上方日期下拉切换。</div>' +
      '<div id="c2wrap" class="chartwrap"></div></div>' +
      '<div class="tblwrap card"><table id="tblB"></table></div>' +
      '<div class="desc" id="bNote"></div></div>';
  }

  function renderBTable(D, date) {
    var C = D.config;
    var day = D.days.filter(function (d) { return d.date === date; })[0];
    if (!day) return "";
    var isPast = day.kind === "past";
    var h = "<thead><tr><th>时段</th><th class='th-t1'>预估推单</th>";
    if (isPast) h += "<th class='th-act'>实际推单</th><th class='th-act'>推单偏差</th>";
    h += "<th>推单占比</th>";
    C.lines.forEach(function (l) {
      h += "<th>" + esc(l) + "<br>健康人效</th><th class='hlc'>" + esc(l) + " 在岗(人)</th>";
    });
    h += "<th class='hlc'>时段在岗合计</th>";
    if (isPast) h += "<th class='th-act'>实际在岗</th><th class='th-act'>在岗偏差</th>";
    h += "<th>取数粒度</th><th>样本天数</th><th>冲突</th></tr></thead><tbody>";

    day.slots.forEach(function (r) {
      var sumh = 0, grains = {}, dmin = 99, fl = 0;
      h += "<tr" + (r.slot === day.peak.slot ? " class='row-t1'" : "") + "><td>" + esc(r.slot) +
        (r.slot === day.peak.slot ? " <span class='chip'>峰值</span>" : "") + "</td><td><b>" + fi(r.slotPush) + "</b></td>";
      if (isPast) {
        var dq = r.slotPush ? ((r.actQ / r.slotPush - 1) * 100) : null;
        h += "<td>" + fi(r.actQ) + "</td><td class='" + devClass(dq) + "'>" + devText(dq) + "</td>";
      }
      h += "<td>" + (day.push ? (r.slotPush / day.push * 100).toFixed(1) : "—") + "%</td>";
      C.lines.forEach(function (l) {
        var c = r.lines[l];
        if (!c || !c.q) {
          h += "<td><span class='lo'>无推单</span></td><td class='hlc'><span class='lo'>0</span></td>";
          return;
        }
        sumh += c.h; grains[c.grain] = 1; if (c.days < dmin) dmin = c.days; if (c.conflict) fl++;
        // lineAct[l] 是对象 {q:实际推单, h:实际在岗}；这里要的是「实际在岗人数」
        var av = (isPast && r.lineAct && r.lineAct[l]) ? r.lineAct[l].h : null;
        h += "<td>" + f(c.e !== undefined ? c.e : c.eff) + "</td><td class='hlc'>" +
          (c.fallback ? "<span class='fb'>" + fi(c.h) + "<i>兜底</i></span>"
            : (c.h > c.allDay ? "<span class='flag'>" + fi(c.h) + "</span>" : fi(c.h))) +
          (isPast ? "<span class='chip'>实" + f(av) + "</span>" : "") + "</td>";
      });
      h += "<td class='hlc'><b>" + fi(sumh) + "</b></td>";
      if (isPast) {
        var dh = (r.actHead && r.head) ? ((r.actHead / r.head - 1) * 100) : null;
        h += "<td>" + fi(r.actHead) + "</td><td class='" + devClass(dh) + "'>" + devText(dh) + "</td>";
      }
      h += "<td>" + Object.keys(grains).join("/") + "</td><td>" + (dmin === 99 ? "—" : dmin + "天") +
        "</td><td>" + (fl ? '<span class="flag">' + fl + "线</span>" : "<span class='lo'>-</span>") + "</td></tr>";
    });

    var sh = 0; C.lines.forEach(function (l) { sh += day.lines[l] ? day.lines[l].full : 0; });
    h += "<tr class='tot'><td>全天口径</td><td>" + fi(day.push) + "</td>";
    if (isPast) h += "<td>" + fi(day.actual.push) + "</td><td class='" + devClass(day.actual.devPush) + "'>" + devText(day.actual.devPush) + "</td>";
    h += "<td>100%</td>";
    C.lines.forEach(function (l) {
      var L = day.lines[l] || {};
      h += "<td>" + (l === "普通众包" ? "基数日活跃" : "规划 " + L.plan) + "</td><td class='hlc'>" + fi(L.full) +
        (isPast ? "<span class='chip'>实" + fi(L.rider) + "</span>" : "") + "</td>";
    });
    h += "<td class='hlc'>" + fi(sh) + "</td>";
    if (isPast) {
      var dH = sh ? ((day.actual.headcount / sh - 1) * 100) : null;
      h += "<td>" + fi(day.actual.headcount) + "</td><td class='" + devClass(dH) + "'>" + devText(dH) + "</td>";
    }
    h += "<td>—</td><td>—</td><td>" + (day.conflict.lines ? day.conflict.lines + "线" : "-") + "</td></tr></tbody>";
    return h;
  }

  function bNote(D, date) {
    var C = D.config;
    var day = D.days.filter(function (d) { return d.date === date; })[0];
    if (!day) return "";
    var isPast = day.kind === "past";
    var rc = rowClass(day, C);
    var sty = rc === "row-t1" ? "background:#fff0cf;border-left:5px solid #ff5a1f"
      : (rc === "row-today" ? "background:#eaf2ff;border-left:5px solid #2b6fd4"
        : "background:#fafbfd;border-left:5px solid #cbd6e4");
    var upTxt = (D.weather.upDays && D.weather.upDays.length)
      ? D.weather.upDays.join("、") + " 恶天再上浮 12%" : "预测期无恶天（上浮 1.00）";
    var tail = isPast
      ? "；实际到岗 " + fi(day.actual.headcount) + " 人日，单量偏差 " + devText(day.actual.devPush)
      : "；全天规划人数 = 预估推单按固定占比拆线 ÷ 规划人效（已乘偏差修正系数 " + C.corr.value + "，" +
      C.dates.rd.slice(5).replace("-", "/") + " 沿用上一版已下发系数 " + C.corr.frozenValue + "、" + upTxt + "）";
    return "<div style='" + sty + ";padding:9px 13px;border-radius:8px'><b>" +
      esc(day.mmdd + " " + day.wd + " · " + day.type + " · " + day.wx) + "</b> " +
      (day.date === C.dates.nx ? "<span class='t1tag'>T+1 明天 · 今日 12:00 需下发</span>" : "") +
      "（相似基准日 " + esc(day.base.text) + "）→ 各时段按同「日型×天气」组取时段健康人效。" +
      "<b>时段单量 = 该线全天分配单量 × 该线时段占比；时段在岗人数 = 时段单量 ÷ 该格时段健康人效</b>，向上取整；专送夜宵1/2/3 再与相似日历史实际在岗取较大值。" +
      "各时段人数不可相加为当天花名册（骑手跨时段在岗）；当日峰值时段 " + esc(day.peak.slot) +
      "，最小可用花名册 " + fi(day.peak.head) + " 人，全天口径 " + fi(day.headcount) +
      " 人，建议下发 " + fi(day.ridersOnDuty) + " 人" + tail +
      "。标红格子表示该时段折算人数已超过该线全天折算人数。</div>";
  }

  /* ---------- 板块三 ---------- */
  function secHeat(D) {
    var C = D.config, days = D.days;
    function headRow(label) {
      return "<thead><tr><th>" + label + "</th>" + days.map(function (d) {
        var cls = d.kind === "past" ? ' class="th-past"' : (d.date === C.dates.nx ? ' class="th-t1"' : "");
        var sub = d.kind === "past" ? "实际" : (d.date === C.dates.nx ? "预估·T+1" : "预估");
        return "<th" + cls + ">" + esc(d.mmdd + " " + d.wd.slice(1)) +
          '<br><span style="font-size:10px;font-weight:400">' + sub + "</span></th>";
      }).join("") + "<th>未来七天<br>预估均值</th></tr></thead>";
    }
    function heat(v, max, rgb) {
      if (v === null || v === undefined) return "";
      var a = Math.max(0.06, Math.min(0.42, (v / max) * 0.42));
      return ' style="background:rgba(' + rgb + "," + a.toFixed(2) + ')"';
    }
    var b1 = "<tbody>", b2 = "<tbody>";
    C.slots.forEach(function (s) {
      var hv = [], pv = [];
      days.forEach(function (d) {
        var r = d.slots.filter(function (x) { return x.slot === s; })[0];
        // 复盘日优先用「实际在岗 actHead」；未来日用「规划在岗 head」
        var _h = r ? (d.kind === "past" ? (r.actHead != null ? r.actHead : null) : r.head) : null;
        var _p = r ? (d.kind === "past" ? (r.actQ != null ? r.actQ : null) : r.slotPush) : null;
        hv.push({ v: _h, past: d.kind === "past" });
        pv.push({ v: _p, past: d.kind === "past" });
      });
      var mv = Math.max.apply(null, hv.map(function (x) { return x.v || 0; }).concat([1]));
      var mp = Math.max.apply(null, pv.map(function (x) { return x.v || 0; }).concat([1]));
      var fv = days.filter(function (d) { return d.kind !== "past"; });
      var ah = fv.reduce(function (a, d) {
        var r = d.slots.filter(function (x) { return x.slot === s; })[0]; return a + (r ? r.head : 0);
      }, 0) / fv.length;
      var ap = fv.reduce(function (a, d) {
        var r = d.slots.filter(function (x) { return x.slot === s; })[0]; return a + (r ? r.slotPush : 0);
      }, 0) / fv.length;
      // 复盘日无「实际在岗」数据（宽表不含在岗），按原口径显示 —；仅未来日展示规划在岗
      b1 += "<tr><td>" + esc(s) + "</td>" + hv.map(function (x) {
        if (x.v === null) return "<td>—</td>";
        return "<td" + heat(x.v, mv, x.past ? "92,132,190" : "255,90,31") + ">" + fi(x.v) + "</td>";
      }).join("") + "<td><b>" + f(ah) + "</b></td></tr>";
      b2 += "<tr><td>" + esc(s) + "</td>" + pv.map(function (x) {
        if (x.v === null) return "<td>—</td>";
        return "<td" + heat(x.v, mp, x.past ? "92,132,190" : "255,90,31") + ">" + fi(x.v) + "</td>";
      }).join("") + "<td><b>" + f(ap) + "</b></td></tr>";
    });
    b1 += "</tbody>"; b2 += "</tbody>";
    return '<div class="sec" id="s-heat"><h2>三、时段 × 日期矩阵</h2>' +
      '<div class="desc">' + esc(D.texts.descs[3] || "") + "</div>" +
      '<div class="tblwrap card"><table>' + headRow("时段在岗人数（人）") + b1 + "</table></div>" +
      '<div style="height:14px"></div>' +
      '<div class="tblwrap card"><table>' + headRow("时段推单（单）· 近一周为实际") + b2 + "</table></div>" +
      '<div class="desc">' + esc(D.texts.descs[4] || "") + "</div></div>";
  }

  /* ---------- 板块四 ---------- */
  function secPool(D) {
    var h = "<thead><tr><th>日期</th><th>星期</th><th>日型</th><th>连休桶</th><th>L/pos</th><th>天气</th>" +
      "<th>恶天单占比</th><th>总推单</th>" +
      D.config.lines.map(function (l) { return "<th>" + esc(l) + "</th>"; }).join("") +
      '<th>普众活跃<br>完单&gt;1</th></tr></thead>';
    var b = "<tbody>" + D.pool.map(function (p) {
      return "<tr><td>" + esc(p.date) + "</td><td>" + esc(p.wd) + "</td><td>" + typePill(p.dtype) + "</td><td>" + esc(p.bucket) +
        "</td><td>" + p.L + "/" + p.pos + "</td><td>" + wxPill(p.wx) + "</td><td>" +
        (p.badRatio !== null && p.badRatio !== undefined ? Number(p.badRatio).toFixed(1) + "%" : "—") +
        "</td><td><b>" + fi(p.push) + "</b></td>" +
        D.config.lines.map(function (l) { return "<td>" + fi(p.lines[l]) + "</td>"; }).join("") +
        "<td><b>" + fi(p.pzActive) + "</b></td></tr>";
    }).join("");
    var T = D.poolTotal;
    b += '<tr class="tot"><td>合计</td><td></td><td></td><td></td><td></td><td></td><td></td><td>' + fi(T.push) + "</td>" +
      D.config.lines.map(function (l) { return "<td>" + fi(T.lines[l]) + "</td>"; }).join("") +
      "<td>" + fi(T.pzActive) + "</td></tr></tbody>";
    return '<div class="sec" id="s-pool"><h2>四、60天基准日池</h2>' +
      '<div class="desc">' + esc(D.texts.descs[5] || "") + "</div>" +
      '<div class="tblwrap card maxh"><table id="tblP">' + h + b + "</table></div>" +
      '<div class="ctl"><button class="btn" data-export="tblP">导出基准池CSV</button></div></div>';
  }

  /* ---------- 板块五 ---------- */
  function secStruct(D) {
    var lopt = D.config.lines.map(function (l) { return "<option>" + esc(l) + "</option>"; }).join("");
    var groups = {};
    Object.keys(D.efficiency).forEach(function (k) { groups[k.split("|")[1]] = 1; });
    var gopt = Object.keys(groups).sort().map(function (g) { return "<option>" + esc(g) + "</option>"; }).join("");
    return '<div class="sec" id="s-struct"><h2>五、时段健康人效矩阵（单/人/小时）</h2>' +
      '<div class="desc">' + esc(D.texts.descs[6] || "") + "</div>" +
      '<div class="ctl"><label>运力线</label><select id="selHp">' + lopt + "</select>" +
      '<label>日型-天气组</label><select id="selHp2"><option>ALL</option>' + gopt + "</select></div>" +
      '<div class="tblwrap card"><table id="tblR6"></table></div>' +
      '<div class="desc" id="hpNote"></div></div>';
  }
  function renderHpTable(D, line, group) {
    var m = D.efficiency[line + "|" + group] || {};
    var h = "<thead><tr><th>" + esc(line) + "</th>" +
      D.config.slots.map(function (s) { return "<th>" + esc(s) + "</th>"; }).join("") +
      "<th>时段合计</th></tr></thead><tbody><tr><td>健康人效（单/人/小时）</td>";
    var tt = 0;
    D.config.slots.forEach(function (s) {
      var v = m[s]; tt += (v || 0);
      h += "<td>" + ((v === undefined || v === null) ? "<span class='lo'>-</span>" : f(v)) + "</td>";
    });
    h += "<td><b>" + f(tt) + "</b></td></tr></tbody>";
    return h;
  }
  function hpNote(group) {
    return "组 <b>" + esc(group) + "</b> 为该线在此「日型×天气」组合下、各时段的实测平均单人时产能，是表B该时段人数的取数依据；" +
      "复盘日与实际在岗对比可直接定位人效高估或低估。若某组样本天数过少会降级并标注。";
  }

  /* ---------- 板块六 ---------- */
  function secChk(D) {
    var O = D.orderStructure;
    var h1 = "<thead><tr><th>运力线</th><th>非拼团订单</th><th>拼团订单</th><th>4km以上订单</th><th>线内总量</th><th>拼团占比</th><th>4km以上占比</th></tr></thead>";
    var b1 = "<tbody>" + O.lines.map(function (r) {
      return "<tr><td>" + esc(r.line) + "</td><td>" + fi(r.nonGroup) + "</td><td>" + fi(r.group) + "</td><td>" + fi(r.over4km) +
        "</td><td><b>" + fi(r.total) + "</b></td><td>" + pct(r.groupPct) + "</td><td>" + pct(r.over4kmPct) + "</td></tr>";
    }).join("") + "</tbody>";
    var h2 = "<thead><tr><th>订单类型</th>" +
      D.config.lines.map(function (l) { return "<th>" + esc(l) + "</th>"; }).join("") +
      "<th>类型总量</th></tr></thead>";
    var b2 = "<tbody>" + O.types.map(function (r) {
      return "<tr><td>" + esc(r.type) + "</td>" + r.vals.map(function (v) {
        return "<td>" + fi(v.n) + (v.pct === null || v.pct === undefined ? "" : ' <span class="chip">' + v.pct + "%</span>") + "</td>";
      }).join("") + "<td><b>" + fi(r.total) + "</b></td></tr>";
    }).join("") + "</tbody>";
    return '<div class="sec" id="s-chk"><h2>六、运力线 × 订单类型结构校验</h2>' +
      '<div class="desc">' + esc(D.texts.descs[8] || "") + "</div>" +
      '<div class="cbox card"><h3>图3 · 运力线 × 订单类型 复盘期实测单量结构</h3>' +
      '<div class="cn">每条运力线拆 3 根独立子条（非拼团 / 拼团 / 4km以上），同一刻度下可直接横向比较绝对单量；条内白字为「单量 ｜ 占该线比重」，右侧标注该线合计与规划占比。三类标签允许重叠，故子条长度不可相加。数据窗口 ' +
      esc(O.window) + "（7 天宽表实测，五线全量口径）。</div>" +
      '<div class="chartwrap" id="c3wrap"></div></div>' +
      '<div class="tblwrap card"><table>' + h1 + b1 + "</table></div>" +
      '<div style="height:14px"></div>' +
      '<div class="tblwrap card"><table>' + h2 + b2 + "</table></div>" +
      '<div class="desc">' + esc(D.texts.descs[9] || "") + "</div></div>";
  }

  /* ---------- 板块七 ---------- */
  function secParam(D) {
    var C = D.config;
    var e = "<thead><tr><th>运力线</th><th>规划人效<br>(单/人日)</th><th>规划人效来源</th>" +
      "<th>近7天实测全天人效<br><span class='chip'>宽表五线</span></th><th>规划 vs 7天<br>偏离</th>" +
      "<th>未来7天推单</th><th>未来7天<br>排班人次</th><th>本版七天<br>隐含人效</th><th>判定</th></tr></thead><tbody>";
    D.efficiencyCheck.forEach(function (r) {
      var cls = /超15/.test(r.verdict) ? "flag" : (/需关注/.test(r.verdict) ? "hi" : "ok");
      e += "<tr><td>" + esc(r.line) + "</td><td><b>" + f(r.planEff) + '</b></td><td style="text-align:left">' + esc(r.planSrc) +
        "</td><td>" + f(r.meas7d) + "</td><td class='" + devClass(r.dev) + "'>" + esc(r.dev) + "</td><td>" + fi(r.push7d) +
        "</td><td>" + fi(r.head7d) + "</td><td><b>" + f(r.impliedEff) + '</b></td><td><span class="' + cls + '">' +
        esc(r.verdict) + "</span></td></tr>";
    });
    e += "</tbody>";

    var p = '<thead><tr><th>参数</th><th>当前值</th><th style="text-align:left">说明 / 口径</th></tr></thead><tbody>';
    D.params.forEach(function (r) {
      p += "<tr><td>" + esc(r.k) + "</td><td>" + esc(r.v) + '</td><td style="text-align:left">' + esc(r.note) + "</td></tr>";
    });
    p += "</tbody>";

    var warn = "<thead><tr><th>日期</th><th>运力线</th><th>时段</th><th>取数粒度</th><th>样本天数</th><th>采用人效</th></tr></thead><tbody>" +
      '<tr><td colspan="6" style="text-align:left;color:#51647c;line-height:1.8">' + esc(D.texts.descs[10] || "") + "</td></tr></tbody>";

    var sc = "<thead><tr><th>日期</th><th>当日总推单</th>" +
      C.lines.map(function (l) { return "<th>" + esc(l) + " 目标</th><th>" + esc(l) + " 实际</th>"; }).join("") +
      "<th>占比偏差合计</th></tr></thead><tbody>";
    D.shareCheck.forEach(function (r) {
      sc += "<tr><td>" + esc(r.dateLabel) + "</td><td><b>" + fi(r.totalPush) + "</b></td>" +
        C.lines.map(function (l) {
          var x = r.lines[l] || {};
          return "<td>" + (x.target === null || x.target === undefined ? "—" : x.target + "%") + "</td><td>" +
            (x.actual === null || x.actual === undefined ? "—" : Number(x.actual).toFixed(2) + "%") + "</td>";
        }).join("") + "<td>" + esc(r.devPp) + "</td></tr>";
    });
    sc += "</tbody>";

    var sg = "<thead><tr><th>运力线</th><th>规划占比</th><th>近一周实际占比</th><th>差异</th><th>七天单量差</th><th>折算人数差</th><th>本版处理</th></tr></thead><tbody>";
    D.shareGap.forEach(function (r) {
      sg += "<tr><td>" + esc(r.line) + "</td><td>" + pct(r.planPct) + "</td><td>" + pct(r.actualPct) + "</td><td>" + esc(r.diff) +
        "</td><td>" + esc(r.pushGap) + "</td><td>" + esc(r.headGap) + '</td><td style="text-align:left">' + esc(r.action) + "</td></tr>";
    });
    sg += "</tbody>";

    var nf = "<thead><tr><th>日期</th><th>天气</th><th>时段</th><th>时段单量</th><th>折算 calc</th><th>历史在岗 hist</th><th>下发 h</th><th>上浮</th></tr></thead><tbody>";
    D.nightFallback.forEach(function (r) {
      nf += "<tr><td>" + esc(r.dateLabel) + "</td><td>" + wxPill(r.wx) + "</td><td>" + esc(r.slot) + "</td><td>" + fi(r.slotPush) +
        "</td><td>" + fi(r.calc) + "</td><td>" + f(r.hist) + "</td><td><b>" + fi(r.h) + "</b></td><td>" +
        (r.uplift ? '<span class="hi">+' + r.uplift + "</span>" : "0") + "</td></tr>";
    });
    nf += "</tbody>";

    var d = D.texts.descs;
    return '<div class="sec" id="s-param"><h2>七、人效口径表</h2>' +
      '<div class="tblwrap card"><table id="tblPar">' + e + "</table></div>" +
      '<h2 style="margin-top:22px">八、可调参数与固化口径</h2>' +
      '<div class="tblwrap card"><table>' + p + "</table></div>" +
      '<h2 style="margin-top:22px">九、低样本告警清单</h2>' +
      '<div class="tblwrap card"><table>' + warn + "</table></div>" +
      '<h2 style="margin-top:22px">十、单量占比校验与专送夜宵兜底明细</h2>' +
      '<div class="desc">' + esc(d[10] || "") + "</div>" +
      '<div class="tblwrap card"><table>' + sc + "</table></div>" +
      '<div class="desc">' + esc(d[11] || "") + "</div>" +
      '<div class="tblwrap card"><table>' + sg + "</table></div>" +
      '<div class="desc">' + esc(d[12] || "") + "</div>" +
      '<div class="desc">' + esc(d[13] || "") + "</div>" +
      '<div class="desc">' + esc(d[14] || "") + "</div>" +
      '<div class="tblwrap card"><table>' + nf + "</table></div></div>";
  }

  global.R = {
    esc: esc, f: f, fi: fi, pct: pct, devClass: devClass, devText: devText,
    header: header, kpis: kpis, tabs: tabs,
    secA: secA, secB: secB, renderBTable: renderBTable, bNote: bNote,
    secHeat: secHeat, secPool: secPool, secStruct: secStruct,
    renderHpTable: renderHpTable, hpNote: hpNote,
    secChk: secChk, secParam: secParam, TABS: TABS
  };
})(typeof window !== "undefined" ? window : globalThis);
