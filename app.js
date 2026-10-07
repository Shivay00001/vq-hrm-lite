/* VQ HRM Lite — UI layer. Pure DOM + VQHRM core. */
(function () {
  "use strict";
  var H = window.VQHRM;
  var store = {
    getItem: function (k) { return localStorage.getItem(k); },
    setItem: function (k, v) { localStorage.setItem(k, v); }
  };
  var state = H.load(store);
  function persist() { H.save(store, state); }

  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s === undefined || s === null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  };
  var money = function (n) {
    return state.settings.currency + " " + Number(n || 0).toLocaleString("en-IN");
  };
  var toastEl = null, toastT = null;
  function toast(msg) {
    toastEl = toastEl || $("toast");
    toastEl.textContent = msg; toastEl.classList.add("show");
    clearTimeout(toastT); toastT = setTimeout(function () { toastEl.classList.remove("show"); }, 2600);
  }
  function openModal(id) { $(id).classList.add("open"); }
  function closeModal(id) { $(id).classList.remove("open"); }
  document.addEventListener("click", function (e) {
    var c = e.target.getAttribute && e.target.getAttribute("data-close");
    if (c) closeModal(c);
    if (e.target.classList && e.target.classList.contains("modal-back")) e.target.classList.remove("open");
  });

  // ------------------------------------------------------------ navigation
  document.querySelectorAll(".navbtn").forEach(function (b) {
    b.addEventListener("click", function () {
      document.querySelectorAll(".navbtn").forEach(function (x) { x.classList.remove("active"); });
      b.classList.add("active");
      document.querySelectorAll(".page").forEach(function (p) { p.classList.remove("active"); });
      $("page-" + b.getAttribute("data-page")).classList.add("active");
      renderAll();
    });
  });
  function goto(page) {
    document.querySelector('.navbtn[data-page="' + page + '"]').click();
  }

  // -------------------------------------------------------------- dashboard
  function renderDashboard() {
    var today = H.todayYmd();
    var emps = H.activeEmployees(state);
    var att = state.attendance;
    var present = 0, marked = 0;
    emps.forEach(function (e) {
      var c = (att[e.id] && att[e.id][today]) || "";
      if (c) { marked++; if (c === "P" || c === "H" || c === "L") present++; }
    });
    var pending = H.pendingRequests(state).length;
    var out = H.whosOut(state, today);
    $("dash-cards").innerHTML =
      card(emps.length, "Active employees") +
      card(marked + " / " + emps.length, "Attendance marked today") +
      card(emps.length ? Math.round(present / emps.length * 100) + "%" : "—", "Present today") +
      card(pending, "Leave approvals pending") +
      card(out.length, "Out today");
    function card(num, lbl) {
      return '<div class="card stat"><div class="num">' + num + '</div><div class="lbl">' + lbl + "</div></div>";
    }
    $("dash-whosout").innerHTML = out.length
      ? out.map(function (o) {
          return '<div>🌴 <b>' + esc(o.employee ? o.employee.name : "?") + "</b> — " +
            esc(leaveTypeName(o.request.typeId)) + " till " + H.prettyDate(o.request.to) + "</div>";
        }).join("")
      : '<span class="hint">Nobody on leave today. Full house!</span>';
    var pr = H.pendingRequests(state);
    $("dash-pending").innerHTML = pr.length
      ? pr.slice(0, 5).map(function (r) {
          var e = H.getEmployee(state, r.empId);
          return '<div>⏳ <b>' + esc(e ? e.name : "?") + "</b> — " + esc(leaveTypeName(r.typeId)) +
            ", " + H.prettyDate(r.from) + " → " + H.prettyDate(r.to) + "</div>";
        }).join("") + (pr.length > 5 ? '<div class="hint">+' + (pr.length - 5) + " more in Leave tab</div>" : "")
      : '<span class="hint">Inbox zero. Nothing waiting.</span>';
    var badge = $("nav-leave-badge");
    badge.style.display = pending ? "" : "none";
    badge.textContent = pending;
    $("dash-mark-att").onclick = function () { goto("attendance"); };
    $("dash-apply-leave").onclick = function () { openLeaveModal(); };
  }

  function leaveTypeName(id) {
    var t = H.leaveTypeById(state, id);
    return t ? t.name : id;
  }

  // -------------------------------------------------------------- employees
  function deptOptions() {
    var depts = {};
    state.employees.forEach(function (e) { if (e.dept) depts[e.dept] = 1; });
    return Object.keys(depts).sort();
  }

  function renderEmployees() {
    var q = ($("emp-search").value || "").toLowerCase();
    var df = $("emp-filter-dept").value, sf = $("emp-filter-status").value;
    var rows = state.employees.filter(function (e) {
      if (sf === "active" && e.status === "inactive") return false;
      if (sf === "inactive" && e.status !== "inactive") return false;
      if (df && e.dept !== df) return false;
      if (q && (e.name + " " + e.role + " " + e.dept).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var tb = $("emp-table").querySelector("tbody");
    tb.innerHTML = rows.map(function (e) {
      return "<tr><td><b>" + esc(e.name) + "</b><br><span class='hint'>" + esc(e.id) + "</span></td>" +
        "<td>" + esc(e.role || "—") + "</td><td>" + esc(e.dept || "—") + "</td>" +
        "<td>" + esc(e.phone || "—") + "</td><td>" + money(e.salary) + "</td>" +
        "<td>" + (e.status === "inactive" ? '<span class="pill wo">Inactive</span>' : '<span class="pill approved">Active</span>') + "</td>" +
        "<td><button class='btn small' data-view='" + e.id + "'>View</button> " +
        "<button class='btn small' data-edit='" + e.id + "'>Edit</button></td></tr>";
    }).join("") || "<tr><td colspan='7' class='hint'>No employees yet — add your first one above.</td></tr>";
    tb.querySelectorAll("[data-view]").forEach(function (b) {
      b.onclick = function () { openProfile(b.getAttribute("data-view")); };
    });
    tb.querySelectorAll("[data-edit]").forEach(function (b) {
      b.onclick = function () { openEmployeeModal(b.getAttribute("data-edit")); };
    });
    var dsel = $("emp-filter-dept");
    var cur = dsel.value;
    dsel.innerHTML = '<option value="">All departments</option>' +
      deptOptions().map(function (d) { return '<option value="' + esc(d) + '">' + esc(d) + "</option>"; }).join("");
    dsel.value = cur;
    var dl = $("dept-list");
    if (dl) dl.innerHTML = deptOptions().map(function (d) { return "<option>" + esc(d) + "</option>"; }).join("");
  }
  $("emp-search").addEventListener("input", renderEmployees);
  $("emp-filter-dept").addEventListener("change", renderEmployees);
  $("emp-filter-status").addEventListener("change", renderEmployees);
  $("btn-add-employee").addEventListener("click", function () { openEmployeeModal(null); });

  function openEmployeeModal(id) {
    var e = id ? H.getEmployee(state, id) : null;
    $("emp-modal-title").textContent = e ? "Edit employee" : "Add employee";
    $("emp-id").value = e ? e.id : "";
    $("emp-name").value = e ? e.name : "";
    $("emp-role").value = e ? e.role : "";
    $("emp-dept").value = e ? e.dept : "";
    $("emp-email").value = e ? e.email : "";
    $("emp-phone").value = e ? e.phone : "";
    $("emp-join").value = e ? e.joinDate : H.todayYmd();
    $("emp-salary").value = e ? e.salary : "";
    $("emp-status").value = e ? e.status : "active";
    $("emp-notes").value = e ? e.notes : "";
    openModal("modal-emp-back");
  }
  $("btn-save-employee").addEventListener("click", function () {
    var id = $("emp-id").value;
    var d = {
      name: $("emp-name").value, role: $("emp-role").value, dept: $("emp-dept").value,
      email: $("emp-email").value, phone: $("emp-phone").value, joinDate: $("emp-join").value,
      salary: $("emp-salary").value, status: $("emp-status").value, notes: $("emp-notes").value
    };
    var r = id ? H.updateEmployee(state, id, d) : H.addEmployee(state, d);
    if (r.error) { toast("⚠️ " + r.error); return; }
    persist(); closeModal("modal-emp-back"); renderAll();
    toast(id ? "Employee updated." : "Employee added — welcome aboard! 🎉");
  });

  function openProfile(id) {
    var e = H.getEmployee(state, id);
    if (!e) return;
    var year = new Date().getFullYear();
    var bals = state.leaveTypes.map(function (t) {
      var used = H.leaveDaysInYear(state, id, t.id, year);
      return "<tr><td>" + esc(t.name) + "</td><td>" + used + "</td><td>" + (t.annual - used) + "</td></tr>";
    }).join("");
    var reqs = state.leaveRequests.filter(function (r) { return r.empId === id; })
      .slice(-5).reverse().map(function (r) {
        return "<div>• " + esc(leaveTypeName(r.typeId)) + " " + H.prettyDate(r.from) + " → " +
          H.prettyDate(r.to) + " — <span class='pill " + r.status + "'>" + r.status + "</span></div>";
      }).join("") || '<span class="hint">No leave history.</span>';
    $("profile-body").innerHTML =
      "<h2 style='margin:0'>" + esc(e.name) + "</h2>" +
      "<p class='hint'>" + esc(e.id) + " · " + esc(e.role || "—") + " · " + esc(e.dept || "—") + "</p>" +
      "<table><tbody>" +
      "<tr><td><b>Email</b></td><td>" + esc(e.email || "—") + "</td></tr>" +
      "<tr><td><b>Phone</b></td><td>" + esc(e.phone || "—") + "</td></tr>" +
      "<tr><td><b>Joined</b></td><td>" + H.prettyDate(e.joinDate) + "</td></tr>" +
      "<tr><td><b>Monthly salary</b></td><td>" + money(e.salary) + "</td></tr>" +
      "<tr><td><b>Status</b></td><td>" + e.status + "</td></tr>" +
      (e.notes ? "<tr><td><b>Notes</b></td><td>" + esc(e.notes) + "</td></tr>" : "") +
      "</tbody></table>" +
      "<h3>Leave balances (" + year + ")</h3><table><thead><tr><th>Type</th><th>Used</th><th>Left</th></tr></thead><tbody>" + bals + "</tbody></table>" +
      "<h3>Recent leave</h3>" + reqs +
      "<div class='row' style='margin-top:14px'><button class='btn' id='prof-edit'>Edit</button>" +
      "<button class='btn red' id='prof-del'>Remove</button></div>";
    openModal("modal-profile-back");
    $("prof-edit").onclick = function () { closeModal("modal-profile-back"); openEmployeeModal(id); };
    $("prof-del").onclick = function () {
      if (confirm("Remove " + e.name + "? Attendance and leave history go too.")) {
        H.removeEmployee(state, id); persist(); closeModal("modal-profile-back"); renderAll();
        toast("Employee removed.");
      }
    };
  }

  // -------------------------------------------------------------- attendance
  var CYCLE = ["P", "H", "A", ""];
  function renderAttendance() {
    var dateStr = $("att-date").value || H.todayYmd();
    $("att-date-label").textContent = "— " + H.prettyDate(dateStr);
    var emps = H.activeEmployees(state);
    var tb = $("att-daily-table").querySelector("tbody");
    tb.innerHTML = emps.map(function (e) {
      var c = H.effectiveCode(state, e.id, dateStr);
      var btns = ["P", "A", "H", "L", "HO"].map(function (k) {
        return "<button class='markbtn " + (c === k ? "on-" + k : "") + "' data-emp='" + e.id +
          "' data-code='" + k + "'>" + k + "</button>";
      }).join(" ");
      var cur = c ? "<span class='pill p-" + c + "'>" + H.ATT[c] + "</span>" : "<span class='hint'>unmarked</span>";
      return "<tr><td><b>" + esc(e.name) + "</b></td><td>" + btns + "</td><td>" + cur + "</td></tr>";
    }).join("") || "<tr><td colspan='3' class='hint'>No active employees.</td></tr>";
    tb.querySelectorAll(".markbtn").forEach(function (b) {
      b.onclick = function () {
        var empId = b.getAttribute("data-emp"), code = b.getAttribute("data-code");
        // clicking the active mark again clears it
        if (H.getAttendance(state, empId, dateStr) === code) {
          state.attendance[empId] = state.attendance[empId] || {};
          delete state.attendance[empId][dateStr];
          persist(); renderAll(); toast("Mark cleared.");
        } else {
          var r = H.setAttendance(state, empId, dateStr, code);
          if (r.error) { toast("⚠️ " + r.error); return; }
          persist(); renderAll();
        }
      };
    });
    renderAttGrid();
  }
  $("att-date").addEventListener("change", renderAttendance);
  $("att-month").addEventListener("change", renderAttGrid);
  $("att-emp").addEventListener("change", renderAttGrid);
  $("btn-all-present").addEventListener("click", function () {
    var dateStr = $("att-date").value || H.todayYmd();
    var n = 0;
    H.activeEmployees(state).forEach(function (e) {
      if (H.effectiveCode(state, e.id, dateStr) === "WO") return;
      var r = H.setAttendance(state, e.id, dateStr, "P");
      if (!r.error) n++;
    });
    persist(); renderAll(); toast(n + " marked present for " + H.prettyDate(dateStr) + ".");
  });

  function monthOptions(sel, val) {
    var now = new Date(), opts = [];
    for (var i = 0; i < 13; i++) {
      var d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      opts.push({ v: d.getFullYear() + "-" + d.getMonth(), t: H.monthLabel(d.getFullYear(), d.getMonth()) });
    }
    sel.innerHTML = opts.map(function (o) { return "<option value='" + o.v + "'>" + o.t + "</option>"; }).join("");
    sel.value = val || opts[0].v;
  }
  function selYearMonth(sel) {
    var p = sel.value.split("-"); return { y: +p[0], m: +p[1] };
  }

  function renderAttGrid() {
    var ym = selYearMonth($("att-month"));
    var empId = $("att-emp").value;
    var emps = H.activeEmployees(state);
    if (!empId && emps.length) { empId = emps[0].id; }
    var esel = $("att-emp");
    esel.innerHTML = emps.map(function (e) { return "<option value='" + e.id + "'>" + esc(e.name) + "</option>"; }).join("");
    esel.value = empId || "";
    var thead = $("att-grid").querySelector("thead"), tbody = $("att-grid").querySelector("tbody");
    var dim = H.daysInMonth(ym.y, ym.m), today = H.todayYmd();
    var h = "<tr><th>Day</th>";
    for (var d = 1; d <= dim; d++) {
      var ds = ym.y + "-" + H.pad(ym.m + 1) + "-" + H.pad(d);
      var dow = H.parseYmd(ds).getDay();
      h += "<th" + (dow === state.settings.weeklyOffDay ? " style='color:#94a3b8'" : "") + ">" + d + "</th>";
    }
    thead.innerHTML = h + "</tr>";
    if (!empId) { tbody.innerHTML = "<tr><td class='hint'>Add an employee first.</td></tr>"; return; }
    var cells = "";
    for (var d2 = 1; d2 <= dim; d2++) {
      var ds2 = ym.y + "-" + H.pad(ym.m + 1) + "-" + H.pad(d2);
      var c = H.effectiveCode(state, empId, ds2);
      var future = H.parseYmd(ds2) > H.parseYmd(today);
      cells += "<td class='cell'>" + (future
        ? "<span class='hint'>·</span>"
        : "<button class='cellbtn c-" + (c || "X") + "' data-d='" + ds2 + "'>" + (c || "–") + "</button>") + "</td>";
    }
    var emp = H.getEmployee(state, empId);
    tbody.innerHTML = "<tr><td><b>" + esc(emp ? emp.name : "") + "</b></td>" + cells + "</tr>";
    tbody.querySelectorAll(".cellbtn").forEach(function (b) {
      b.onclick = function () {
        var ds = b.getAttribute("data-d");
        var cur = H.getAttendance(state, empId, ds);
        var next = CYCLE[(CYCLE.indexOf(cur) + 1) % CYCLE.length];
        if (next === "") { delete state.attendance[empId][ds]; }
        else H.setAttendance(state, empId, ds, next);
        persist(); renderAttendance();
      };
    });
  }

  // ------------------------------------------------------------------ leave
  var calCursor = new Date();
  function renderLeave() {
    // balances for selected employee
    var esel = $("leave-emp-bal");
    var emps = H.activeEmployees(state);
    esel.innerHTML = emps.map(function (e) { return "<option value='" + e.id + "'>" + esc(e.name) + "</option>"; }).join("");
    if (!esel.value && emps.length) esel.value = emps[0].id;
    var empId = esel.value, year = calCursor.getFullYear();
    var tb = $("leave-bal-table").querySelector("tbody");
    tb.innerHTML = state.leaveTypes.map(function (t) {
      var used = empId ? H.leaveDaysInYear(state, empId, t.id, year) : 0;
      var bal = t.annual - used;
      return "<tr><td><b>" + esc(t.name) + "</b> <span class='hint'>" + esc(t.code) + "</span></td>" +
        "<td>" + t.annual + "</td><td>" + used + "</td>" +
        "<td><b style='color:" + (bal <= 0 ? "#dc2626" : "#166534") + "'>" + bal + "</b></td></tr>";
    }).join("");
    // request table
    var rt = $("leave-req-table").querySelector("tbody");
    var reqs = state.leaveRequests.slice().reverse();
    rt.innerHTML = reqs.map(function (r) {
      var e = H.getEmployee(state, r.empId);
      var act = r.status === "pending"
        ? "<button class='btn small green' data-ap='" + r.id + "'>Approve</button> <button class='btn small red' data-rj='" + r.id + "'>Reject</button>"
        : "<span class='hint'>" + (r.decidedAt ? H.prettyDate(r.decidedAt.slice(0, 10)) : "") + "</span>";
      return "<tr><td><b>" + esc(e ? e.name : "?") + "</b></td><td>" + esc(leaveTypeName(r.typeId)) + "</td>" +
        "<td>" + H.prettyDate(r.from) + "</td><td>" + H.prettyDate(r.to) + "</td><td>" + r.days + "</td>" +
        "<td>" + esc(r.reason || "—") + "</td>" +
        "<td><span class='pill " + r.status + "'>" + r.status + "</span></td><td>" + act + "</td></tr>";
    }).join("") || "<tr><td colspan='8' class='hint'>No leave requests yet.</td></tr>";
    rt.querySelectorAll("[data-ap]").forEach(function (b) {
      b.onclick = function () { decide(b.getAttribute("data-ap"), true); };
    });
    rt.querySelectorAll("[data-rj]").forEach(function (b) {
      b.onclick = function () { decide(b.getAttribute("data-rj"), false); };
    });
    function decide(id, ok) {
      var r = H.decideLeave(state, id, ok);
      if (r.error) { toast("⚠️ " + r.error); return; }
      persist(); renderAll();
      toast(ok ? "Approved — attendance updated with paid leave. ✅" : "Rejected.");
    }
    renderLeaveCal();
  }
  $("leave-emp-bal").addEventListener("change", renderLeave);
  $("cal-prev").addEventListener("click", function () { calCursor = new Date(calCursor.getFullYear(), calCursor.getMonth() - 1, 1); renderLeave(); });
  $("cal-next").addEventListener("click", function () { calCursor = new Date(calCursor.getFullYear(), calCursor.getMonth() + 1, 1); renderLeave(); });
  $("btn-apply-leave").addEventListener("click", openLeaveModal);
  $("dash-apply-leave") && 0;

  function renderLeaveCal() {
    var y = calCursor.getFullYear(), m = calCursor.getMonth();
    $("cal-label").textContent = H.monthLabel(y, m);
    var dim = H.daysInMonth(y, m);
    var first = new Date(y, m, 1).getDay();
    var html = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(function (d) { return "<div class='dow'>" + d + "</div>"; }).join("");
    for (var i = 0; i < first; i++) html += "<div class='day other'></div>";
    for (var d = 1; d <= dim; d++) {
      var ds = y + "-" + H.pad(m + 1) + "-" + H.pad(d);
      var out = H.whosOut(state, ds);
      html += "<div class='day" + (out.length ? " out" : "") + "'><div class='dt'>" + d + "</div>" +
        out.map(function (o) { return "<span class='who'>" + esc(o.employee ? o.employee.name.split(" ")[0] : "?") + "</span>"; }).join("") + "</div>";
    }
    $("leave-cal").innerHTML = html;
  }

  function openLeaveModal() {
    var emps = H.activeEmployees(state);
    if (!emps.length) { toast("⚠️ Add an employee first."); return; }
    $("lv-emp").innerHTML = emps.map(function (e) { return "<option value='" + e.id + "'>" + esc(e.name) + "</option>"; }).join("");
    refreshLeaveTypeOptions();
    var t = H.todayYmd();
    $("lv-from").value = t; $("lv-to").value = t; $("lv-reason").value = "";
    updateLeaveHint();
    openModal("modal-leave-back");
  }
  function refreshLeaveTypeOptions() {
    $("lv-type").innerHTML = state.leaveTypes.map(function (t) {
      return "<option value='" + t.id + "'>" + esc(t.name) + " (" + t.code + ")</option>";
    }).join("");
    var t = H.leaveTypeById(state, $("lv-type").value);
    $("lv-type-hint").textContent = t ? t.note + " " + t.annual + " days/year." : "";
  }
  function updateLeaveHint() {
    var empId = $("lv-emp").value, typeId = $("lv-type").value;
    var from = $("lv-from").value, to = $("lv-to").value;
    if (!empId || !typeId || !from || !to) { $("lv-days-hint").textContent = ""; return; }
    var days = H.eachDate(from, to).filter(function (d) { return !H.isWeeklyOff(state, d); }).length;
    var bal = H.leaveBalance(state, empId, typeId, Number(from.slice(0, 4)));
    $("lv-days-hint").textContent = days + " working day(s) selected · balance available: " + bal;
  }
  ["lv-emp", "lv-type", "lv-from", "lv-to"].forEach(function (id) {
    $(id).addEventListener("change", function () { refreshLeaveTypeOptions(); updateLeaveHint(); });
  });
  $("btn-save-leave").addEventListener("click", function () {
    var r = H.requestLeave(state, $("lv-emp").value, $("lv-type").value,
      $("lv-from").value, $("lv-to").value, $("lv-reason").value);
    if (r.error) { toast("⚠️ " + r.error); return; }
    persist(); closeModal("modal-leave-back"); renderAll();
    toast("Leave request submitted — it's in the approval inbox. 📨");
  });

  $("btn-manage-types").addEventListener("click", function () {
    renderTypesList(); openModal("modal-types-back");
  });
  function renderTypesList() {
    $("types-list").innerHTML = state.leaveTypes.map(function (t, i) {
      return "<div class='row' style='margin-bottom:8px'><b>" + esc(t.name) + "</b> <span class='hint'>" + esc(t.code) +
        " · " + t.annual + "/yr</span><span class='spacer'></span>" +
        (state.leaveTypes.length > 1 ? "<button class='btn small red' data-deltype='" + t.id + "'>Remove</button>" : "") + "</div>";
    }).join("");
    $("types-list").querySelectorAll("[data-deltype]").forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute("data-deltype");
        if (state.leaveRequests.some(function (r) { return r.typeId === id; })) {
          toast("⚠️ Can't remove — requests already use this type."); return;
        }
        state.leaveTypes = state.leaveTypes.filter(function (t) { return t.id !== id; });
        persist(); renderTypesList(); renderAll(); toast("Leave type removed.");
      };
    });
  }
  $("btn-add-type").addEventListener("click", function () {
    var name = $("lt-name").value.trim(), code = ($("lt-code").value.trim() || name.slice(0, 2)).toUpperCase();
    var annual = Math.max(0, Number($("lt-annual").value) || 0);
    if (!name) { toast("⚠️ Give the leave type a name."); return; }
    if (state.leaveTypes.some(function (t) { return t.id === code; })) { toast("⚠️ Code already exists."); return; }
    state.leaveTypes.push({ id: code, name: name, code: code, annual: annual, paid: true, note: "" });
    $("lt-name").value = ""; $("lt-code").value = ""; $("lt-annual").value = "12";
    persist(); renderTypesList(); renderAll(); toast("Leave type added.");
  });

  // ----------------------------------------------------------------- payroll
  function renderPayroll() {
    var ym = selYearMonth($("pay-month"));
    var pm = H.payrollMonth(state, ym.y, ym.m);
    var tb = $("pay-table").querySelector("tbody");
    var totNet = 0;
    tb.innerHTML = pm.rows.map(function (r) {
      totNet += r.net;
      return "<tr><td><b>" + esc(r.name) + "</b><br><span class='hint'>" + esc(r.dept || "—") + "</span></td>" +
        "<td>" + r.workingDays + "</td><td>" + r.present + "</td><td>" + r.half + "</td>" +
        "<td>" + r.paidLeave + "</td><td>" + r.absent + "</td><td>" + r.lopDays + "</td>" +
        "<td><b>" + money(r.net) + "</b></td>" +
        "<td><button class='btn small' data-slip='" + r.empId + "'>Payslip</button></td></tr>";
    }).join("") || "<tr><td colspan='9' class='hint'>No active employees.</td></tr>";
    if (pm.rows.length) {
      tb.innerHTML += "<tr><td><b>Total</b></td><td colspan='6'></td><td><b>" + money(totNet) + "</b></td><td></td></tr>";
    }
    tb.querySelectorAll("[data-slip]").forEach(function (b) {
      b.onclick = function () { openPayslip(b.getAttribute("data-slip"), ym.y, ym.m); };
    });
  }
  $("pay-month").addEventListener("change", renderPayroll);
  $("btn-salary-csv").addEventListener("click", function () {
    var ym = selYearMonth($("pay-month"));
    downloadCsv("salary-register-" + ym.y + "-" + H.pad(ym.m + 1) + ".csv", H.csvSalaryRegister(state, ym.y, ym.m));
  });

  var currentSlip = null;
  function openPayslip(empId, y, m) {
    var s = H.payslip(state, empId, y, m);
    if (s.error) { toast("⚠️ " + s.error); return; }
    currentSlip = s;
    var e = s.employee, r = s.row;
    $("slip-body").innerHTML =
      "<div class='payslip'><h2>" + esc(s.company) + "</h2>" +
      "<p class='hint'>Payslip for " + esc(s.period) + "</p>" +
      "<table style='width:100%'><tbody>" +
      "<tr><td><b>Employee</b></td><td>" + esc(e.name) + " (" + esc(e.id) + ")</td>" +
      "<td><b>Department</b></td><td>" + esc(e.dept || "—") + "</td></tr>" +
      "<tr><td><b>Designation</b></td><td>" + esc(e.role || "—") + "</td>" +
      "<td><b>Join date</b></td><td>" + H.prettyDate(e.joinDate) + "</td></tr>" +
      "</tbody></table><br>" +
      "<table style='width:100%'><thead><tr><th>Earnings</th><th>Amount</th><th>Attendance</th><th>Days</th></tr></thead><tbody>" +
      "<tr><td>Monthly salary</td><td>" + money(r.salary) + "</td><td>Present</td><td>" + r.present + "</td></tr>" +
      "<tr><td>Daily rate</td><td>" + money(r.dailyRate) + "</td><td>Half days</td><td>" + r.half + "</td></tr>" +
      "<tr><td>LOP deduction</td><td>− " + money(r.deduction) + "</td><td>Paid leave</td><td>" + r.paidLeave + "</td></tr>" +
      "<tr><td><b>Net pay</b></td><td><b>" + money(r.net) + "</b></td><td>Absent (LOP)</td><td>" + r.absent + "</td></tr>" +
      "</tbody></table>" +
      "<p class='hint'>Working days this month: " + r.workingDays + " · Payable days: " + r.payableDays +
      " · LOP days: " + r.lopDays + ". Generated by VQ HRM Lite.</p></div>";
    openModal("modal-slip-back");
  }
  $("btn-print-slip").addEventListener("click", function () {
    if (!currentSlip) return;
    $("print-area").innerHTML = $("slip-body").innerHTML;
    window.print();
  });

  // ----------------------------------------------------------------- reports
  function downloadCsv(filename, text) {
    var blob = new Blob([text], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    toast("Downloaded " + filename);
  }
  $("btn-rep-att").addEventListener("click", function () {
    var ym = selYearMonth($("rep-att-month"));
    downloadCsv("attendance-" + ym.y + "-" + H.pad(ym.m + 1) + ".csv", H.csvAttendanceSummary(state, ym.y, ym.m));
  });
  $("btn-rep-leave").addEventListener("click", function () {
    var y = +$("rep-leave-year").value;
    downloadCsv("leave-balances-" + y + ".csv", H.csvLeaveBalances(state, y));
  });
  $("btn-rep-sal").addEventListener("click", function () {
    var ym = selYearMonth($("rep-sal-month"));
    downloadCsv("salary-register-" + ym.y + "-" + H.pad(ym.m + 1) + ".csv", H.csvSalaryRegister(state, ym.y, ym.m));
  });
  $("btn-rep-head").addEventListener("click", function () {
    downloadCsv("headcount.csv", H.toCsv(
      ["Employee ID", "Name", "Email", "Phone", "Role", "Department", "Join date", "Monthly salary", "Status"],
      state.employees.map(function (e) {
        return [e.id, e.name, e.email, e.phone, e.role, e.dept, e.joinDate, e.salary, e.status];
      })
    ));
  });

  // ---------------------------------------------------------------- settings
  function renderSettings() {
    $("set-company").value = state.settings.company;
    $("set-currency").value = state.settings.currency;
    $("set-weeklyoff").value = String(state.settings.weeklyOffDay);
  }
  $("btn-save-settings").addEventListener("click", function () {
    state.settings.company = $("set-company").value.trim() || "My Company";
    state.settings.currency = $("set-currency").value.trim() || "₹";
    state.settings.weeklyOffDay = +$("set-weeklyoff").value;
    persist(); renderAll(); toast("Settings saved.");
  });
  $("btn-export-json").addEventListener("click", function () {
    var blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "vq-hrm-backup.json";
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    toast("Backup downloaded.");
  });
  $("btn-import-json").addEventListener("click", function () { $("import-file").click(); });
  $("import-file").addEventListener("change", function (e) {
    var f = e.target.files[0];
    if (!f) return;
    var rd = new FileReader();
    rd.onload = function () {
      try {
        var s = JSON.parse(rd.result);
        if (!s || !Array.isArray(s.employees)) throw new Error("bad file");
        state = s; persist(); renderAll(); toast("Backup imported. ✅");
      } catch (err) { toast("⚠️ That file isn't a valid backup."); }
    };
    rd.readAsText(f);
    e.target.value = "";
  });
  $("btn-seed").addEventListener("click", function () {
    if (state.employees.length && !confirm("Demo data will be added on top of your current data. Continue?")) return;
    H.seedDemo(state); persist(); renderAll(); toast("Demo data loaded — explore away! 🎉");
  });
  $("btn-reset").addEventListener("click", function () {
    if (confirm("Erase EVERYTHING? This cannot be undone. Export a backup first!")) {
      state = H.blankState(); persist(); renderAll(); toast("All data erased.");
    }
  });

  // ------------------------------------------------------------------- init
  function renderAll() {
    renderDashboard(); renderEmployees(); renderAttendance(); renderLeave(); renderPayroll(); renderSettings();
  }
  function init() {
    $("att-date").value = H.todayYmd();
    monthOptions($("att-month")); monthOptions($("pay-month"));
    monthOptions($("rep-att-month")); monthOptions($("rep-sal-month"));
    var ys = $("rep-leave-year"), nowY = new Date().getFullYear();
    ys.innerHTML = [nowY - 1, nowY, nowY + 1].map(function (y) {
      return "<option value='" + y + "'" + (y === nowY ? " selected" : "") + ">" + y + "</option>";
    }).join("");
    renderAll();
  }
  init();
})();
