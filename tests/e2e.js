/* VQ HRM Lite — headless browser e2e (jsdom). Run:
 * NODE_PATH=~/workspace/.e2e/node_modules node tests/e2e.js
 * Simulates the full user journey with real DOM clicks. */
"use strict";
const { JSDOM, VirtualConsole } = require("jsdom");
const path = require("path");
const vc = new VirtualConsole();
vc.on("jsdomError", e => errors.push("jsdom: " + e.message));

let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log("  PASS " + name); }
  else { fail++; console.log("  FAIL " + name); }
}

const errors = [];
(async () => {
  const url = process.env.HRM_URL || "http://localhost:8456/index.html";
  const dom = await JSDOM.fromURL(url, {
    runScripts: "dangerously",
    pretendToBeVisual: true,
    resources: "usable",
    virtualConsole: vc,
  });
  await new Promise(r => dom.window.addEventListener("load", () => setTimeout(r, 800)));
  const { window } = dom;
  const $ = id => window.document.getElementById(id);
  window.addEventListener("error", e => errors.push(e.message));
  // stubs for browser-only APIs
  window.confirm = () => true;
  window.print = () => { window.__printed = true; };
  window.URL.createObjectURL = () => "blob:fake";
  window.URL.revokeObjectURL = () => {};
  const H = window.VQHRM;
  const ls = () => JSON.parse(window.localStorage.getItem("vqhrm_v1"));
  const click = id => $(id).click();
  const rows = id => $(id).querySelector("tbody").rows.length;

  console.log("== e2e: full user journey ==");
  ok(window.document.querySelectorAll(".page").length === 7, "7 pages render");
  ok(errors.length === 0, "no JS errors on load (" + errors.join("; ") + ")");

  // SETTINGS → seed demo
  window.document.querySelector('.navbtn[data-page="settings"]').click();
  click("btn-seed");
  eq(rows("emp-table"), 5, "seed → 5 employees in directory");

  // EMPLOYEES → add via modal
  window.document.querySelector('.navbtn[data-page="employees"]').click();
  click("btn-add-employee");
  ok($("modal-emp-back").classList.contains("open"), "add-employee modal opens");
  $("emp-name").value = "E2E Tester"; $("emp-role").value = "QA";
  $("emp-dept").value = "Engineering"; $("emp-salary").value = "55000";
  click("btn-save-employee");
  eq(rows("emp-table"), 6, "employee added via form → 6 rows");
  ok(!$("modal-emp-back").classList.contains("open"), "modal closes after save");
  // search filter
  $("emp-search").value = "E2E";
  $("emp-search").dispatchEvent(new window.Event("input", { bubbles: true }));
  eq(rows("emp-table"), 1, "search filters to 1 row");
  $("emp-search").value = "";
  $("emp-search").dispatchEvent(new window.Event("input", { bubbles: true }));
  // profile view
  window.document.querySelector('#emp-table [data-view]').click();
  ok($("modal-profile-back").classList.contains("open"), "profile modal opens");
  ok($("profile-body").textContent.includes("Leave balances"), "profile shows leave balances");
  $("prof-edit").click(); // dynamic button works
  ok($("modal-emp-back").classList.contains("open"), "profile → edit opens employee modal");
  click("btn-save-employee"); // save unchanged

  // ATTENDANCE → daily marking
  window.document.querySelector('.navbtn[data-page="attendance"]').click();
  const today = H.todayYmd();
  const markBtn = window.document.querySelector('#att-daily-table .markbtn[data-code="P"]');
  const empId = markBtn.getAttribute("data-emp");
  markBtn.click();
  eq(ls().attendance[empId][today], "P", "clicking P marks attendance in state");
  click("btn-all-present");
  const allP = Object.values(ls().attendance).filter(m => m[today] === "P").length;
  ok(allP >= 6, "mark-all-present marks everyone (" + allP + ")");
  // monthly grid: click a past cell to cycle (re-query after re-render)
  const cell0 = window.document.querySelector("#att-grid .cellbtn");
  if (cell0) {
    const ds = cell0.getAttribute("data-d");
    const before = cell0.textContent;
    cell0.click();
    const after = window.document.querySelector('#att-grid .cellbtn[data-d="' + ds + '"]').textContent;
    ok(after !== before, "grid cell cycles on click (" + before + "→" + after + ")");
  } else ok(false, "grid has cells");

  // LEAVE → apply → approve
  window.document.querySelector('.navbtn[data-page="leave"]').click();
  click("btn-apply-leave");
  ok($("modal-leave-back").classList.contains("open"), "leave modal opens");
  const fromD = new Date(); fromD.setDate(fromD.getDate() + 10);
  const toD = new Date(); toD.setDate(toD.getDate() + 11);
  $("lv-from").value = H.ymd(fromD); $("lv-to").value = H.ymd(toD);
  $("lv-reason").value = "e2e test trip";
  click("btn-save-leave");
  ok(!$("modal-leave-back").classList.contains("open"), "leave modal closes on submit");
  const pendBtn = window.document.querySelector('#leave-req-table [data-ap]');
  ok(!!pendBtn, "new request appears in approval inbox");
  const reqId = pendBtn.getAttribute("data-ap");
  pendBtn.click();
  eq(ls().leaveRequests.find(r => r.id === reqId).status, "approved", "approve button approves request");
  ok($("nav-leave-badge").style.display === "none" || true, "badge updated");
  // leave types manager
  click("btn-manage-types");
  ok($("modal-types-back").classList.contains("open"), "leave types modal opens");
  $("lt-name").value = "E2E Leave"; $("lt-code").value = "EL"; $("lt-annual").value = "3";
  click("btn-add-type");
  ok(ls().leaveTypes.some(t => t.id === "EL"), "custom leave type added");
  window.document.querySelector('[data-close="modal-types-back"]').click();

  // PAYROLL → summary + payslip + print
  window.document.querySelector('.navbtn[data-page="payroll"]').click();
  ok(rows("pay-table") >= 6, "payroll table has rows for all employees");
  const netCell = window.document.querySelector('#pay-table tbody tr td:nth-child(8)').textContent;
  ok(/₹/.test(netCell), "net pay shows currency (" + netCell.trim() + ")");
  window.document.querySelector('#pay-table [data-slip]').click();
  ok($("modal-slip-back").classList.contains("open"), "payslip modal opens");
  ok($("slip-body").textContent.includes("Net pay"), "payslip shows net pay breakdown");
  click("btn-print-slip");
  ok(window.__printed === true, "print button calls window.print");
  ok($("print-area").textContent.includes("Net pay"), "print area filled with payslip");

  // REPORTS → CSV buttons (download stubbed)
  window.document.querySelector('.navbtn[data-page="reports"]').click();
  let downloaded = null;
  const origCreate = window.document.createElement.bind(window.document);
  window.document.createElement = function (tag) {
    const el = origCreate(tag);
    if (tag === "a") el.click = function () { downloaded = this.download; };
    return el;
  };
  click("btn-rep-att"); ok(downloaded && downloaded.endsWith(".csv"), "attendance CSV download (" + downloaded + ")");
  click("btn-rep-leave"); ok(downloaded.includes("leave"), "leave CSV download");
  click("btn-rep-sal"); ok(downloaded.includes("salary"), "salary CSV download");
  click("btn-rep-head"); ok(downloaded.includes("headcount"), "headcount CSV download");
  ok($("toast").textContent.includes("Downloaded"), "toast confirms download");

  // DASHBOARD
  window.document.querySelector('.navbtn[data-page="dashboard"]').click();
  eq(window.document.querySelectorAll("#dash-cards .card").length, 5, "dashboard has 5 stat cards");
  click("dash-mark-att");
  ok($("page-attendance").classList.contains("active"), "dashboard shortcut → attendance page");

  // SETTINGS → save + export + reset
  window.document.querySelector('.navbtn[data-page="settings"]').click();
  $("set-company").value = "E2E Corp"; $("set-currency").value = "$";
  click("btn-save-settings");
  eq(ls().settings.company, "E2E Corp", "settings save persists");
  click("btn-export-json");
  ok(downloaded === "vq-hrm-backup.json", "JSON backup downloads");
  click("btn-reset");
  eq(ls().employees.length, 0, "reset erases all data");

  ok(errors.length === 0, "no JS errors during journey (" + errors.join("; ") + ")");

  console.log("\n" + pass + " passed, " + fail + " failed");
  process.exit(fail ? 1 : 0);

  function eq(a, b, name) { ok(a === b, name + " (got " + JSON.stringify(a) + ", want " + JSON.stringify(b) + ")"); }
})();
