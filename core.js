/* VQ HRM Lite — core business logic (framework-free, works in browser and node).
 * All state lives in one plain object, persisted by the caller via the
 * storage abstraction (localStorage wrapper in browser, stub in tests). */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else root.VQHRM = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var LS_KEY = "vqhrm_v1";

  // ------------------------------------------------------------------ schema
  function defaultLeaveTypes() {
    return [
      { id: "CL", name: "Casual Leave", code: "CL", annual: 12, paid: true,
        note: "Short personal breaks, errands, family events." },
      { id: "SL", name: "Sick Leave", code: "SL", annual: 12, paid: true,
        note: "Illness or medical appointments." },
      { id: "PL", name: "Privileged / Earned Leave", code: "PL", annual: 15, paid: true,
        note: "Planned vacations — apply in advance so the team can cover." }
    ];
  }

  function defaultSettings() {
    return {
      company: "VisionQuantech Pvt Ltd",
      currency: "₹",
      weeklyOffDay: 0,          // 0 = Sunday
      payrollLabel: "monthly"
    };
  }

  function blankState() {
    return {
      seq: 1,
      employees: [],            // {id,name,email,phone,role,dept,joinDate,salary,status,notes,documents[],custom}
      attendance: {},           // empId -> { "YYYY-MM-DD": "P"|"A"|"H"|"L"|"WO"|"HO" }
      leaveTypes: defaultLeaveTypes(),
      leaveRequests: [],        // {id,empId,typeId,from,to,days,reason,status,createdAt,decidedAt}
      settings: defaultSettings()
    };
  }

  // ---------------------------------------------------------------- storage
  function load(storage) {
    var raw = null;
    try { raw = storage.getItem(LS_KEY); } catch (e) { /* private mode */ }
    if (!raw) return blankState();
    try {
      var s = JSON.parse(raw);
      if (!s || !Array.isArray(s.employees)) return blankState();
      s.attendance = s.attendance || {};
      s.leaveTypes = s.leaveTypes || defaultLeaveTypes();
      s.leaveRequests = s.leaveRequests || [];
      s.settings = Object.assign(defaultSettings(), s.settings || {});
      s.seq = s.seq || 1;
      return s;
    } catch (e) { return blankState(); }
  }

  function save(storage, state) {
    try { storage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) { /* quota */ }
  }

  // ------------------------------------------------------------------ dates
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function ymd(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function parseYmd(s) { var p = s.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function todayYmd() { return ymd(new Date()); }
  function daysInMonth(y, m) { return new Date(y, m + 1, 0).getDate(); } // m 0-based
  function eachDate(fromYmd, toYmd) {
    var out = [], d = parseYmd(fromYmd), end = parseYmd(toYmd);
    while (d <= end) { out.push(ymd(d)); d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); }
    return out;
  }
  function monthLabel(y, m) {
    return new Date(y, m, 1).toLocaleString("en", { month: "long", year: "numeric" });
  }
  function isWeeklyOff(state, dateStr) {
    return parseYmd(dateStr).getDay() === state.settings.weeklyOffDay;
  }
  function prettyDate(s) {
    return parseYmd(s).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  }

  // --------------------------------------------------------------- employees
  function nextId(state, prefix) { return prefix + (state.seq++); }

  function addEmployee(state, d) {
    if (!d || !String(d.name || "").trim()) return { error: "Name is required." };
    var e = {
      id: nextId(state, "E"),
      name: String(d.name).trim(),
      email: String(d.email || "").trim(),
      phone: String(d.phone || "").trim(),
      role: String(d.role || "").trim(),
      dept: String(d.dept || "").trim(),
      joinDate: d.joinDate || todayYmd(),
      salary: Math.max(0, Number(d.salary) || 0),
      status: d.status === "inactive" ? "inactive" : "active",
      notes: String(d.notes || "").trim(),
      documents: [],
      custom: d.custom || {}
    };
    state.employees.push(e);
    return { employee: e };
  }

  function getEmployee(state, id) {
    for (var i = 0; i < state.employees.length; i++)
      if (state.employees[i].id === id) return state.employees[i];
    return null;
  }

  function updateEmployee(state, id, d) {
    var e = getEmployee(state, id);
    if (!e) return { error: "Employee not found." };
    ["name", "email", "phone", "role", "dept", "joinDate", "status", "notes"].forEach(function (k) {
      if (d[k] !== undefined) e[k] = d[k];
    });
    if (d.salary !== undefined) e.salary = Math.max(0, Number(d.salary) || 0);
    if (!String(e.name).trim()) return { error: "Name is required." };
    return { employee: e };
  }

  function removeEmployee(state, id) {
    state.employees = state.employees.filter(function (e) { return e.id !== id; });
    delete state.attendance[id];
    state.leaveRequests = state.leaveRequests.filter(function (r) { return r.empId !== id; });
    return { ok: true };
  }

  function activeEmployees(state) {
    return state.employees.filter(function (e) { return e.status !== "inactive"; });
  }

  // -------------------------------------------------------------- attendance
  var ATT = { P: "Present", A: "Absent", H: "Half day", L: "Leave (paid)", WO: "Weekly off", HO: "Holiday" };

  function setAttendance(state, empId, dateStr, code) {
    if (!getEmployee(state, empId)) return { error: "Employee not found." };
    if (!ATT[code]) return { error: "Unknown attendance code." };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return { error: "Bad date." };
    if (parseYmd(dateStr) > parseYmd(todayYmd())) return { error: "Cannot mark a future date." };
    state.attendance[empId] = state.attendance[empId] || {};
    state.attendance[empId][dateStr] = code;
    return { ok: true };
  }

  function getAttendance(state, empId, dateStr) {
    var m = state.attendance[empId];
    return (m && m[dateStr]) || "";
  }

  // Effective code used by payroll/grids: unmarked weekly-off days show as WO.
  function effectiveCode(state, empId, dateStr) {
    var c = getAttendance(state, empId, dateStr);
    if (c) return c;
    return isWeeklyOff(state, dateStr) ? "WO" : "";
  }

  // ------------------------------------------------------------------ leave
  function leaveTypeById(state, id) {
    for (var i = 0; i < state.leaveTypes.length; i++)
      if (state.leaveTypes[i].id === id) return state.leaveTypes[i];
    return null;
  }

  function leaveDaysInYear(state, empId, typeId, year) {
    var total = 0;
    state.leaveRequests.forEach(function (r) {
      if (r.empId === empId && r.typeId === typeId && r.status === "approved" &&
          String(r.from).slice(0, 4) === String(year))
        total += r.days;
    });
    return total;
  }

  function leaveBalance(state, empId, typeId, year) {
    var t = leaveTypeById(state, typeId);
    if (!t) return 0;
    return t.annual - leaveDaysInYear(state, empId, typeId, year);
  }

  function overlapsApprovedLeave(state, empId, from, to, ignoreId) {
    return state.leaveRequests.some(function (r) {
      return r.empId === empId && r.status === "approved" && r.id !== ignoreId &&
             r.from <= to && to >= r.from && r.from <= to && from <= r.to;
    });
  }

  function requestLeave(state, empId, typeId, from, to, reason) {
    var emp = getEmployee(state, empId);
    if (!emp) return { error: "Employee not found." };
    var t = leaveTypeById(state, typeId);
    if (!t) return { error: "Leave type not found." };
    if (!from || !to) return { error: "From and To dates are required." };
    if (from > to) return { error: "From date cannot be after To date." };
    if (to < todayYmd() && from < todayYmd()) {
      // allow back-dated sick leave, it's common; no block
    }
    var days = eachDate(from, to).filter(function (d) { return !isWeeklyOff(state, d); }).length;
    if (days <= 0) return { error: "The selected range has no working days (only weekly offs)." };
    var bal = leaveBalance(state, empId, typeId, Number(String(from).slice(0, 4)));
    if (days > bal) return { error: "Only " + bal + " " + t.code + " day(s) left; requested " + days + "." };
    if (overlapsApprovedLeave(state, empId, from, to))
      return { error: "Overlaps an already-approved leave." };
    var r = {
      id: nextId(state, "LR"),
      empId: empId, typeId: typeId,
      from: from, to: to, days: days,
      reason: String(reason || "").trim(),
      status: "pending",
      createdAt: new Date().toISOString()
    };
    state.leaveRequests.push(r);
    return { request: r };
  }

  // Approving stamps L (paid) onto each working day in attendance.
  function decideLeave(state, reqId, approve) {
    var r = null;
    for (var i = 0; i < state.leaveRequests.length; i++)
      if (state.leaveRequests[i].id === reqId) r = state.leaveRequests[i];
    if (!r) return { error: "Request not found." };
    if (r.status !== "pending") return { error: "Request already " + r.status + "." };
    r.status = approve ? "approved" : "rejected";
    r.decidedAt = new Date().toISOString();
    if (approve) {
      eachDate(r.from, r.to).forEach(function (d) {
        if (isWeeklyOff(state, d)) return;
        state.attendance[r.empId] = state.attendance[r.empId] || {};
        state.attendance[r.empId][d] = "L";
      });
    }
    return { request: r };
  }

  function pendingRequests(state) {
    return state.leaveRequests.filter(function (r) { return r.status === "pending"; });
  }

  // employees on approved leave on a given date
  function whosOut(state, dateStr) {
    return state.leaveRequests.filter(function (r) {
      return r.status === "approved" && r.from <= dateStr && dateStr <= r.to;
    }).map(function (r) {
      return { request: r, employee: getEmployee(state, r.empId) };
    });
  }

  // ----------------------------------------------------------------- payroll
  // Attendance-derived: unmarked past working days count as Absent.
  function payrollMonth(state, year, month) { // month 0-based
    var dim = daysInMonth(year, month);
    var rows = [];
    activeEmployees(state).forEach(function (e) {
      var present = 0, half = 0, paidLeave = 0, absent = 0, wo = 0, holiday = 0;
      var working = 0;
      for (var d = 1; d <= dim; d++) {
        var ds = year + "-" + pad(month + 1) + "-" + pad(d);
        var code = effectiveCode(state, e.id, ds);
        var future = parseYmd(ds) > parseYmd(todayYmd());
        if (code === "WO") { wo++; continue; }
        if (code === "HO") { holiday++; continue; }
        if (future) continue; // future days don't affect payroll
        working++;
        if (code === "P") present++;
        else if (code === "H") half++;
        else if (code === "L") paidLeave++;
        else absent++; // unmarked past working day = absent
      }
      var payable = present + half * 0.5 + paidLeave;
      var lopDays = absent + half * 0.5;
      var salary = Number(e.salary) || 0;
      var daily = working > 0 ? salary / working : 0;
      var deduction = Math.round(daily * lopDays);
      var net = Math.max(0, salary - deduction);
      rows.push({
        empId: e.id, name: e.name, dept: e.dept, role: e.role, salary: salary,
        workingDays: working, present: present, half: half, paidLeave: paidLeave,
        absent: absent, weeklyOffs: wo, holidays: holiday,
        payableDays: Math.round(payable * 10) / 10,
        lopDays: Math.round(lopDays * 10) / 10,
        dailyRate: Math.round(daily * 100) / 100,
        deduction: deduction, net: net
      });
    });
    return { year: year, month: month, label: monthLabel(year, month), rows: rows };
  }

  function payslip(state, empId, year, month) {
    var pm = payrollMonth(state, year, month);
    var row = null;
    pm.rows.forEach(function (r) { if (r.empId === empId) row = r; });
    if (!row) return { error: "No payroll row for employee." };
    return {
      company: state.settings.company,
      currency: state.settings.currency,
      period: pm.label,
      employee: getEmployee(state, empId),
      row: row
    };
  }

  // -------------------------------------------------------------------- csv
  function csvEsc(v) {
    v = String(v === undefined || v === null ? "" : v);
    return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }
  function toCsv(headers, rows) {
    var lines = [headers.map(csvEsc).join(",")];
    rows.forEach(function (r) { lines.push(r.map(csvEsc).join(",")); });
    return lines.join("\r\n");
  }

  function csvAttendanceSummary(state, year, month) {
    var pm = payrollMonth(state, year, month);
    return toCsv(
      ["Employee ID", "Name", "Department", "Working days", "Present", "Half days",
       "Paid leave", "Absent", "Payable days"],
      pm.rows.map(function (r) {
        return [r.empId, r.name, r.dept, r.workingDays, r.present, r.half,
                r.paidLeave, r.absent, r.payableDays];
      })
    );
  }

  function csvLeaveBalances(state, year) {
    var headers = ["Employee ID", "Name", "Department"].concat(
      state.leaveTypes.map(function (t) { return t.code + " used / " + t.annual; }));
    var rows = activeEmployees(state).map(function (e) {
      return [e.id, e.name, e.dept].concat(state.leaveTypes.map(function (t) {
        var used = leaveDaysInYear(state, e.id, t.id, year);
        return used + " / " + t.annual + " (bal " + (t.annual - used) + ")";
      }));
    });
    return toCsv(headers, rows);
  }

  function csvSalaryRegister(state, year, month) {
    var pm = payrollMonth(state, year, month);
    return toCsv(
      ["Employee ID", "Name", "Department", "Monthly salary", "Working days",
       "Payable days", "LOP days", "Daily rate", "Deduction", "Net pay"],
      pm.rows.map(function (r) {
        return [r.empId, r.name, r.dept, r.salary, r.workingDays, r.payableDays,
                r.lopDays, r.dailyRate, r.deduction, r.net];
      })
    );
  }

  // ------------------------------------------------------------------ seed
  function seedDemo(state) {
    var names = [
      ["Aarav Sharma", "Frontend Developer", "Engineering", 65000],
      ["Priya Nair", "HR Executive", "People", 45000],
      ["Rohan Mehta", "SEO Specialist", "Marketing", 40000],
      ["Sneha Iyer", "Backend Developer", "Engineering", 70000],
      ["Karan Patel", "Sales Executive", "Sales", 50000]
    ];
    var ids = names.map(function (n, i) {
      var r = addEmployee(state, {
        name: n[0], role: n[1], dept: n[2], salary: n[3],
        email: n[0].split(" ")[0].toLowerCase() + "@example.com",
        phone: "+91 98" + (10000000 + i * 1111111),
        joinDate: ymd(new Date(new Date().getFullYear(), 0, 6 + i))
      });
      return r.employee.id;
    });
    // last 10 days of attendance: mostly present, a couple of absents/half days
    var today = new Date();
    for (var back = 1; back <= 10; back++) {
      var d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - back);
      var ds = ymd(d);
      if (d.getDay() === state.settings.weeklyOffDay) continue;
      ids.forEach(function (id, i) {
        var code = "P";
        if ((back + i) % 9 === 0) code = "A";
        else if ((back + i) % 7 === 0) code = "H";
        setAttendance(state, id, ds, code);
      });
    }
    // one approved leave (stamps L), one pending request
    var lr = requestLeave(state, ids[1], "PL",
      ymd(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 3)),
      ymd(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 4)),
      "Family trip");
    if (lr.request) decideLeave(state, lr.request.id, true);
    requestLeave(state, ids[3], "CL",
      ymd(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 6)),
      ymd(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 6)),
      "Doctor appointment");
    return { employees: ids.length };
  }

  // ------------------------------------------------------------------ api
  return {
    LS_KEY: LS_KEY, ATT: ATT,
    blankState: blankState, load: load, save: save,
    pad: pad, ymd: ymd, parseYmd: parseYmd, todayYmd: todayYmd,
    daysInMonth: daysInMonth, eachDate: eachDate, monthLabel: monthLabel,
    isWeeklyOff: isWeeklyOff, prettyDate: prettyDate,
    addEmployee: addEmployee, getEmployee: getEmployee,
    updateEmployee: updateEmployee, removeEmployee: removeEmployee,
    activeEmployees: activeEmployees,
    setAttendance: setAttendance, getAttendance: getAttendance, effectiveCode: effectiveCode,
    leaveTypeById: leaveTypeById, leaveBalance: leaveBalance,
    leaveDaysInYear: leaveDaysInYear, requestLeave: requestLeave,
    decideLeave: decideLeave, pendingRequests: pendingRequests, whosOut: whosOut,
    payrollMonth: payrollMonth, payslip: payslip,
    toCsv: toCsv, csvAttendanceSummary: csvAttendanceSummary,
    csvLeaveBalances: csvLeaveBalances, csvSalaryRegister: csvSalaryRegister,
    seedDemo: seedDemo
  };
});
