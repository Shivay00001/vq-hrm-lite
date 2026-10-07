/* VQ HRM Lite — self-test. Run: node tests/selftest.js
 * Part A: exercises core.js end-to-end with an in-memory storage stub.
 * Part B: static wiring check — every $("id") in app.js must exist in index.html,
 *         and every button in index.html must have a handler wired in app.js. */
"use strict";
const fs = require("fs");
const path = require("path");
const H = require("../core.js");

let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log("  PASS " + name); }
  else { fail++; console.log("  FAIL " + name); }
}
function eq(a, b, name) { ok(a === b, name + " (got " + JSON.stringify(a) + ", want " + JSON.stringify(b) + ")"); }

const mem = { _d: {}, getItem(k) { return this._d[k] || null; }, setItem(k, v) { this._d[k] = String(v); } };

console.log("== A. core logic ==");

// 1. blank state
let s = H.blankState();
ok(Array.isArray(s.employees) && s.employees.length === 0, "blank state has no employees");
eq(s.leaveTypes.length, 3, "3 default leave types (CL/SL/PL)");
eq(s.settings.currency, "₹", "default currency ₹");
H.save(mem, s);
eq(H.load(mem).settings.company, s.settings.company, "save/load round-trip");

// 2. add employee
let r = H.addEmployee(s, { name: "" });
ok(!!r.error, "add employee rejects empty name");
r = H.addEmployee(s, { name: "Test User", role: "Dev", dept: "Eng", salary: 26000, joinDate: "2026-01-05" });
ok(!r.error && r.employee.id === "E1", "add employee ok, id E1");
const E1 = r.employee.id;
let r2 = H.addEmployee(s, { name: "Second User", salary: 30000, joinDate: "2026-02-01" });
const E2 = r2.employee.id;
eq(H.activeEmployees(s).length, 2, "2 active employees");
r = H.updateEmployee(s, E1, { status: "inactive" });
eq(H.activeEmployees(s).length, 1, "inactive excluded from active list");
H.updateEmployee(s, E1, { status: "active" });

// 3. attendance
const today = H.todayYmd();
r = H.setAttendance(s, E1, today, "P");
ok(r.ok, "mark today present");
eq(H.getAttendance(s, E1, today), "P", "attendance read-back");
r = H.setAttendance(s, E1, today, "ZZ");
ok(!!r.error, "reject unknown code");
const tomorrow = H.ymd(new Date(Date.now() + 864e5));
r = H.setAttendance(s, E1, tomorrow, "P");
ok(!!r.error, "reject future date");
r = H.setAttendance(s, "NOPE", today, "P");
ok(!!r.error, "reject unknown employee");

// 4. leave: request → approve → balances + attendance stamping
// use fixed past dates for determinism: 2026-09-14..15 (Mon-Tue, no weekly off)
r = H.requestLeave(s, E1, "CL", "2026-09-14", "2026-09-14", "errand");
ok(!!r.request && r.request.days === 1, "request 1-day CL ok");
eq(r.request.status, "pending", "request starts pending");
r = H.requestLeave(s, E1, "CL", "2026-09-14", "2026-10-30", "too long");
ok(!!r.error, "over-quota request rejected");
const LR1 = H.pendingRequests(s)[0].id;
eq(H.leaveBalance(s, E1, "CL", 2026), 12, "balance untouched while pending");
r = H.decideLeave(s, LR1, true);
eq(r.request.status, "approved", "approve works");
eq(H.leaveBalance(s, E1, "CL", 2026), 11, "balance decremented after approval");
eq(H.getAttendance(s, E1, "2026-09-14"), "L", "approval stamps L into attendance");
r = H.decideLeave(s, LR1, false);
ok(!!r.error, "cannot re-decide a request");
r = H.requestLeave(s, E1, "CL", "2026-09-14", "2026-09-15", "overlap");
ok(!!r.error, "overlapping approved leave rejected");

// who's out
const out = H.whosOut(s, "2026-09-14");
eq(out.length, 1, "who's out finds the approved leave");

// pending + reject path
r = H.requestLeave(s, E2, "SL", "2026-09-21", "2026-09-21", "fever");
const LR2 = r.request.id;
r = H.decideLeave(s, LR2, false);
eq(r.request.status, "rejected", "reject works");
eq(H.leaveBalance(s, E2, "SL", 2026), 12, "rejected request keeps balance");

// 5. payroll — September 2026: 30 days, Sundays 6/13/20/27 → 26 working days
// E1: all P except A on 2026-09-02, H on 2026-09-03 (plus L on 09-14 from leave)
for (let d = 1; d <= 30; d++) {
  const ds = "2026-09-" + String(d).padStart(2, "0");
  if (H.parseYmd(ds).getDay() === 0) continue;             // weekly off
  if (ds === "2026-09-14") continue;                       // L from approved leave
  const code = ds === "2026-09-02" ? "A" : ds === "2026-09-03" ? "H" : "P";
  H.setAttendance(s, E1, ds, code);
}
const pm = H.payrollMonth(s, 2026, 8);
const row = pm.rows.find(x => x.empId === E1);
eq(row.workingDays, 26, "sept working days = 26");
eq(row.present, 23, "present count (26 - A - H - L = 23)");
eq(row.absent, 1, "absent count");
eq(row.half, 1, "half count");
eq(row.paidLeave, 1, "paid leave count");
eq(row.lopDays, 1.5, "LOP days = 1 + 0.5");
eq(row.dailyRate, 1000, "daily rate = 26000/26");
eq(row.deduction, 1500, "deduction = 1000 * 1.5");
eq(row.net, 24500, "net pay = 26000 - 1500");

// E2 has no attendance marks → all past working days count absent
const row2 = pm.rows.find(x => x.empId === E2);
eq(row2.absent, 26, "unmarked past days count as absent");
eq(row2.net, 0, "fully absent → net 0");

// payslip
const slip = H.payslip(s, E1, 2026, 8);
ok(!slip.error && slip.row.net === 24500, "payslip builds with correct net");
eq(slip.period, "September 2026", "payslip period label");

// 6. CSVs
const csvA = H.csvAttendanceSummary(s, 2026, 8);
ok(csvA.includes("Employee ID") && csvA.includes(E1), "attendance CSV has header + employee");
const csvL = H.csvLeaveBalances(s, 2026);
ok(csvL.includes("CL used / 12"), "leave CSV header");
const csvS = H.csvSalaryRegister(s, 2026, 8);
ok(csvS.includes("Net pay") && csvS.includes("24500"), "salary register CSV has net pay");
// quoting
ok(H.toCsv(["a"], [['x,"y']]).includes('"x,""y"'), "CSV quotes commas/quotes");

// 7. custom leave type
s.leaveTypes.push({ id: "ML", name: "Marriage Leave", code: "ML", annual: 5, paid: true, note: "" });
r = H.requestLeave(s, E1, "ML", "2026-09-28", "2026-09-28", "wedding");
ok(!!r.request && r.request.days === 1, "custom leave type usable");

// 8. remove employee cleans up
H.removeEmployee(s, E2);
ok(!H.getEmployee(s, E2) && !s.attendance[E2], "remove employee cleans attendance");

// 9. seed demo
const s2 = H.blankState();
H.seedDemo(s2);
eq(s2.employees.length, 5, "seed adds 5 employees");
ok(H.pendingRequests(s2).length >= 1, "seed includes a pending request");
ok(s2.leaveRequests.some(x => x.status === "approved"), "seed includes an approved request");

console.log("\n== B. wiring check ==");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const appjs = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
const idsInHtml = new Set([...html.matchAll(/id="([^"]+)"/g)].map(m => m[1]));
const used = new Set([...appjs.matchAll(/\$\("([^"]+)"\)/g)].map(m => m[1]));
const dynamic = new Set(["prof-edit", "prof-del"]); // injected by openProfile innerHTML
let missing = [...used].filter(id => !idsInHtml.has(id) && !dynamic.has(id));
ok(missing.length === 0, "all $(" + [...used].length + ") ids exist in HTML" + (missing.length ? " MISSING: " + missing.join(",") : ""));
// every button/input/select with an id in HTML should be referenced in app.js
const ctrls = [...html.matchAll(/<(button|input|select|textarea)[^>]*id="([^"]+)"/g)].map(m => m[2]);
let unwired = ctrls.filter(id => !appjs.includes('"' + id + '"'));
ok(unwired.length === 0, "all " + ctrls.length + " controls wired in app.js" + (unwired.length ? " UNWIRED: " + unwired.join(",") : ""));
// every nav data-page has a section
const pages = [...html.matchAll(/data-page="([^"]+)"/g)].map(m => m[1]);
ok(pages.every(p => html.includes('id="page-' + p + '"')), "every nav page has a section");
ok(["core.js", "app.js", "styles.css"].every(f => html.includes(f)), "HTML references core.js/app.js/styles.css");

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
