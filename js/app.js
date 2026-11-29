/* =========================================================================
 * 骑手排班产能规划看板 · 复刻版
 * app.js —— 应用控制器：取数 → 渲染 → 绑定交互
 *
 * 取数入口只有一个：loadData()。
 * 目前从 data/dashboard-data.json 读取；接真实数据时只改这一个函数即可。
 * ========================================================================= */
(function (global) {
  "use strict";

  var STATE = { data: null, date: null, hpLine: null, hpGroup: null };

  /* ---------- 取数 ---------- */
  function loadData() {
    return fetch("data/dashboard-data.json", { cache: "no-store" })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status + " · data/dashboard-data.json");
        return r.json();
      });
  }

  /* ---------- 渲染全页 ---------- */
  function renderAll(D) {
    var app = document.getElementById("app");
    app.innerHTML =
      R.header(D) +
      R.kpis(D) +
      R.tabs("a") +
      R.secA(D) +
      R.secB(D) +
      R.secHeat(D) +
      R.secPool(D) +
      R.secStruct(D) +
      R.secChk(D) +
      R.secParam(D) +
      '<div class="foot">' + R.esc(D.meta.footer || "") + "</div>";
  }

  /* ---------- 图表 ---------- */
  function drawFigA(D) {
    var el = document.getElementById("c1wrap");
    if (!el || !global.Charts) return;
    var days = D.days.map(function (d) {
      return {
        date: d.date, mmdd: d.mmdd, wd: d.wd, type: d.type, wx: d.wx,
        kind: d.kind, push: d.push,
        actPush: d.kind === "past" ? d.actual.push : null,
        head: d.headcount,
        isT1: d.date === D.config.dates.nx,
        isToday: d.date === D.config.dates.rd
      };
    });
    try { Charts.figA(el, days, {}); }
    catch (e) { el.innerHTML = '<div class="err">图1渲染异常：' + R.esc(e.message) + "</div>"; }
  }

  function drawFigB(D, date) {
    var el = document.getElementById("c2wrap");
    if (!el || !global.Charts) return;
    var day = D.days.filter(function (d) { return d.date === date; })[0];
    if (!day) return;
    var rows = day.slots.map(function (s) {
      return { slot: s.slot, slot_push: s.slotPush, act_q: s.actQ, head: s.head };
    });
    var A = { push: day.push, peakSlot: day.peak.slot, isPast: day.kind === "past" };
    try { Charts.figB(el, D.config.slots, rows, A); }
    catch (e) { el.innerHTML = '<div class="err">图2渲染异常：' + R.esc(e.message) + "</div>"; }
  }

  function drawFigC(D) {
    var el = document.getElementById("c3wrap");
    if (!el || !global.Charts) return;
    // figC 期望「百分数」形式的规划占比（如 50 表示 50%），此处把 0.5 折算成 50
    var planPct = {};
    Object.keys(D.config.shareRatio).forEach(function (k) {
      planPct[k] = Math.round(D.config.shareRatio[k] * 100);
    });
    try { Charts.figC(el, D.orderStructure.lines, planPct); }
    catch (e) { el.innerHTML = '<div class="err">图3渲染异常：' + R.esc(e.message) + "</div>"; }
  }

  /* ---------- 板块二：切日期 ---------- */
  function updateB(date) {
    var D = STATE.data;
    STATE.date = date;
    var t = document.getElementById("tblB");
    if (t) t.innerHTML = R.renderBTable(D, date);
    var n = document.getElementById("bNote");
    if (n) n.innerHTML = R.bNote(D, date);
    drawFigB(D, date);
  }

  /* ---------- 板块五：切人效组 ---------- */
  function updateHp() {
    var D = STATE.data;
    var l = document.getElementById("selHp");
    var g = document.getElementById("selHp2");
    if (!l || !g) return;
    var line = l.value, group = g.value === "ALL" ? Object.keys(D.efficiency).filter(function (k) {
      return k.indexOf(line + "|") === 0;
    })[0].split("|")[1] : g.value;
    var t = document.getElementById("tblR6");
    if (t) t.innerHTML = R.renderHpTable(D, line, group);
    var n = document.getElementById("hpNote");
    if (n) n.innerHTML = R.hpNote(group);
  }

  /* ---------- CSV 导出（含 BOM，Excel 直接打开） ---------- */
  function exportCsv(tableId) {
    var t = document.getElementById(tableId);
    if (!t) return;
    var lines = [];
    for (var i = 0; i < t.rows.length; i++) {
      var cells = [];
      for (var j = 0; j < t.rows[i].cells.length; j++) {
        var txt = t.rows[i].cells[j].innerText.replace(/\s+/g, " ").trim();
        cells.push('"' + txt.replace(/"/g, '""') + '"');
      }
      lines.push(cells.join(","));
    }
    var D = STATE.data;
    var d0 = D.days[0].date.replace(/-/g, "");
    var d1 = D.days[D.days.length - 1].date.replace(/-/g, "");
    var blob = new Blob(["\ufeff" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = tableId + "_" + d0 + "~" + d1 + ".csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /* ---------- 事件 ---------- */
  function bind() {
    document.addEventListener("click", function (e) {
      var tab = e.target.closest("#tabs button");
      if (tab) {
        var id = tab.getAttribute("data-t");
        [].forEach.call(document.querySelectorAll("#tabs button"), function (b) {
          b.className = b === tab ? "on" : "";
        });
        [].forEach.call(document.querySelectorAll(".sec"), function (s) {
          s.className = "sec" + (s.id === "s-" + id ? " on" : "");
        });
        // 切到某板块时补画该板块的图（首屏不画，省一次布局）
        if (id === "chk") drawFigC(STATE.data);
        if (id === "b" && !document.getElementById("c2wrap").children.length) {
          updateB(STATE.date || STATE.data.config.dates.nx);
        }
        return;
      }
      var btn = e.target.closest("[data-export]");
      if (btn) { exportCsv(btn.getAttribute("data-export")); }
    });

    document.addEventListener("change", function (e) {
      if (e.target.id === "selDate") updateB(e.target.value);
      if (e.target.id === "selHp" || e.target.id === "selHp2") updateHp();
    });
  }

  /* ---------- 启动 ---------- */
  function boot() {
    loadData().then(function (D) {
      STATE.data = D;
      renderAll(D);
      bind();

      // 表A 图1 立刻画（首屏可见）
      drawFigA(D);

      // 表B 默认落 T+1
      var def = D.config.dates.nx || D.days[0].date;
      var sel = document.getElementById("selDate");
      if (sel) sel.value = def;
      updateB(def);

      // 人效矩阵默认第一组
      updateHp();

      // 图3 首屏不画，切到板块六再画（懒加载）
      document.documentElement.setAttribute("data-ready", "1");
    }).catch(function (err) {
      document.getElementById("app").innerHTML =
        '<div class="err">数据加载失败\n\n' + R.esc(err.message) +
        "\n\n请确认 data/dashboard-data.json 存在，或用本地静态服务打开本页（file:// 下 fetch 会被浏览器拦截）。\n" +
        "例如：python -m http.server 8080  然后访问 http://localhost:8080/</div>";
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else { boot(); }

  global.APP = { loadData: loadData, state: STATE, updateB: updateB, updateHp: updateHp, exportCsv: exportCsv };
})(window);
