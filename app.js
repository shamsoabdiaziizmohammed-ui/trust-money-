
// TRUST MONEY - Supabase browser client. Never put a service_role key in this file.
const SUPABASE_URL = "https://ksxcpadoleqvjudnzjis.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_88LFBbsAzDVYU3t_hhBC2g_sSt9qefR";
const PROOF_BUCKET = "payment-proofs";
const PLAN_VIDEO_URL = "";
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const $ = id => document.getElementById(id);
let mode = "login", currentUser = null, profile = null, isAdmin = false, methods = [], plans = [], myPlans = [];

const money = n => "$" + Number(n || 0).toFixed(2);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({
  "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
}[c]));
function msg(id, text, error=false) {
  const el = $(id); if (!el) return;
  el.textContent = text; el.className = error ? "error" : "ok";
}
function failMessage(err) { return err?.message || String(err || "Unknown error"); }

function setMode(m) {
  mode = m;
  $("loginTab").classList.toggle("active", m === "login");
  $("signupTab").classList.toggle("active", m === "signup");
  $("loginTab").classList.toggle("secondary", m !== "login");
  $("signupTab").classList.toggle("secondary", m !== "signup");
  $("nameWrap").classList.toggle("hidden", m !== "signup");
  $("confirmWrap").classList.toggle("hidden", m !== "signup");
  $("authSubmit").textContent = m === "login" ? "Login" : "Create account";
  msg("authMessage", "");
}
$("loginTab").onclick = () => setMode("login");
$("signupTab").onclick = () => setMode("signup");

$("authForm").onsubmit = async e => {
  e.preventDefault();
  msg("authMessage", "Please wait…");
  const email = $("email").value.trim().toLowerCase();
  const phone = $("phone").value.trim();
  const password = $("password").value;
  try {
    if (mode === "signup") {
      if (password !== $("confirmPassword").value) throw new Error("Passwords do not match.");
      const { data, error } = await db.auth.signUp({
        email, password,
        options: { data: { full_name: $("fullName").value.trim(), phone } }
      });
      if (error) throw error;
      if (data.session) await loadApp();
      else msg("authMessage", "Registration submitted. Confirm your email if email confirmation is enabled.");
    } else {
      const { error } = await db.auth.signInWithPassword({ email, password });
      if (error) throw error;
      await loadApp();
    }
  } catch (err) { msg("authMessage", failMessage(err), true); }
};

$("logoutBtn").onclick = async () => { await db.auth.signOut(); location.reload(); };
document.querySelectorAll(".nav button[data-page]").forEach(b => {
  b.onclick = () => showPage(b.dataset.page);
});

function showPage(page) {
  document.querySelectorAll(".page").forEach(x => x.classList.add("hidden"));
  $("page-" + page).classList.remove("hidden");
  document.querySelectorAll(".nav button").forEach(x => x.classList.toggle("active", x.dataset.page === page));
  if (page === "history") loadHistory();
  if (page === "plans") loadPlans();
  if (page === "admin" && isAdmin) loadAdmin().catch(e => msg("adminMessage", failMessage(e), true));
}

async function loadApp() {
  const { data: { user }, error: userError } = await db.auth.getUser();
  if (userError) throw userError;
  if (!user) return;
  currentUser = user;
  $("authView").classList.add("hidden");
  $("appView").classList.remove("hidden");
  $("headerUser").textContent = user.email || "";
  const { data: p, error } = await db.from("profiles").select("*").eq("id", user.id).single();
  if (error) throw error;
  profile = p;
  if (p.is_deleted) {
    await db.auth.signOut();
    throw new Error("This account is disabled. Contact support.");
  }
  $("welcome").textContent = "Welcome, " + (p.full_name || "User");
  const [wallet, admin] = await Promise.all([
    db.from("wallets").select("balance,reserved_balance").eq("user_id", user.id).single(),
    db.rpc("is_current_user_admin")
  ]);
  if (wallet.error) throw wallet.error;
  if (admin.error) throw admin.error;
  $("balance").textContent = money(wallet.data.balance);
  $("reserved").textContent = money(wallet.data.reserved_balance);
  isAdmin = !!admin.data;
  $("adminNav").classList.toggle("hidden", !isAdmin);
  await loadMethods();
  await loadPlans();
  showPage("dashboard");
}

async function loadMethods() {
  const { data, error } = await db.from("payment_methods")
    .select("name,instructions,is_active").eq("is_active", true).order("name");
  if (error) throw error;
  methods = data || [];
  const options = methods.map(m => `<option value="${esc(m.name)}">${esc(m.name)}</option>`).join("");
  $("depositMethod").innerHTML = options;
  $("planMethod").innerHTML = options;
  updateInstructions();
  updatePlanInstructions();
}
function updateInstructions() {
  const method = methods.find(x => x.name === $("depositMethod").value);
  $("depositInstructions").textContent = method ? method.instructions : "No payment methods are active. Contact the administrator.";
}
function updatePlanInstructions() {
  const method = methods.find(x => x.name === $("planMethod").value);
  $("planInstructions").textContent = method ? method.instructions : "No payment methods are active. Contact the administrator.";
}
$("depositMethod").onchange = updateInstructions;
$("planMethod").onchange = updatePlanInstructions;

$("depositSubmit").onclick = async () => {
  try {
    const amount = Number($("depositAmount").value);
    if (!(amount > 0)) throw new Error("Enter a valid amount.");
    if (!$("depositMethod").value) throw new Error("No payment method is available.");
    const { error } = await db.from("deposit_requests").insert({
      user_id: currentUser.id, amount, payment_method: $("depositMethod").value,
      payment_reference: $("depositReference").value.trim(), notes: $("depositNote").value.trim()
    });
    if (error) throw error;
    msg("depositMessage", "Deposit request submitted. It will be credited after verification.");
    $("depositAmount").value = ""; $("depositReference").value = ""; $("depositNote").value = "";
  } catch (e) { msg("depositMessage", failMessage(e), true); }
};

$("withdrawSubmit").onclick = async () => {
  try {
    const amount = Number($("withdrawAmount").value);
    if (!(amount > 0)) throw new Error("Enter a valid amount.");
    const { error } = await db.rpc("request_withdrawal", {
      p_amount: amount, p_method: $("withdrawMethod").value,
      p_account: $("withdrawAccount").value.trim(), p_holder: $("withdrawName").value.trim()
    });
    if (error) throw error;
    msg("withdrawMessage", "Withdrawal request submitted. The amount is reserved until reviewed.");
    await refreshWallet();
  } catch (e) { msg("withdrawMessage", failMessage(e), true); }
};

async function refreshWallet() {
  const { data, error } = await db.from("wallets").select("balance,reserved_balance")
    .eq("user_id", currentUser.id).single();
  if (error) throw error;
  $("balance").textContent = money(data.balance);
  $("reserved").textContent = money(data.reserved_balance);
}

async function loadHistory() {
  const { data, error } = await db.from("transactions")
    .select("created_at,kind,amount,status,reference")
    .eq("user_id", currentUser.id).order("created_at", { ascending: false }).limit(100);
  if (error) {
    $("historyRows").innerHTML = `<tr><td colspan="5">${esc(error.message)}</td></tr>`;
    return;
  }
  $("historyRows").innerHTML = (data || []).map(t => `<tr>
    <td>${new Date(t.created_at).toLocaleString()}</td><td>${esc(t.kind)}</td>
    <td>${money(t.amount)}</td><td><span class="pill ${esc(t.status)}">${esc(t.status)}</span></td>
    <td>${esc(t.reference || "—")}</td></tr>`).join("") ||
    '<tr><td colspan="5">No transactions yet.</td></tr>';
}

async function loadPlans() {
  const [catalog, mine] = await Promise.all([
    db.from("plan_catalog").select("id,plan_name,entry_amount,extra_amount,waiting_hours,is_active")
      .eq("is_active", true).order("id"),
    db.from("user_plans").select("id,plan_id,entry_amount,extra_amount,started_at,eligible_at,extra_balance,payout_status,paid_at")
      .eq("user_id", currentUser.id).order("created_at", { ascending: false })
  ]);
  if (catalog.error) throw catalog.error;
  if (mine.error) throw mine.error;
  plans = catalog.data || [];
  myPlans = mine.data || [];
  $("planCards").innerHTML = plans.map(p => `<div class="plan-card">
    <h3>${esc(p.plan_name)}</h3><div class="plan-price">${money(p.entry_amount)}</div>
    <p>Entry amount</p><p>Potential extra amount: <b>${money(p.extra_amount)}</b><br>
    Waiting period: ${Number(p.waiting_hours)} hours</p>
    <button type="button" onclick="choosePlan(${Number(p.id)})">Choose this plan</button>
  </div>`).join("") || "<p>No active plans are available.</p>";
  $("planSelect").innerHTML = plans.map(p => `<option value="${Number(p.id)}">${esc(p.plan_name)} — ${money(p.entry_amount)}</option>`).join("");
  renderMyPlans();
  renderDashboardPlans();
}
function choosePlan(id) {
  $("planSelect").value = String(id);
  $("page-plans").scrollIntoView({ behavior: "smooth", block: "start" });
  $("planPhone").focus();
}
function planStatus(p) {
  if (p.payout_status === "paid") return "Paid";
  if (p.payout_status === "ready") return "Ready";
  return "Waiting";
}
function renderMyPlans() {
  $("myPlans").innerHTML = myPlans.map(p => {
    const catalog = plans.find(x => Number(x.id) === Number(p.plan_id));
    return `<div class="plan-card">
      <h3>${esc(catalog?.plan_name || "Plan")}</h3>
      <p>Entry: <b>${money(p.entry_amount)}</b><br>Extra amount: ${money(p.extra_amount)}<br>
      Eligible at: ${new Date(p.eligible_at).toLocaleString()}<br>Status: <span class="pill ${esc(p.payout_status)}">${esc(planStatus(p))}</span></p>
      <button type="button" class="secondary" onclick="openPlanVideo('${p.id}')">Open plan video</button>
      <div id="video-${p.id}" class="small muted"></div>
    </div>`;
  }).join("") || "<p>You do not have an active plan yet.</p>";
}
function renderDashboardPlans() {
  $("dashboardPlans").innerHTML = myPlans.slice(0, 3).map(p => {
    const catalog = plans.find(x => Number(x.id) === Number(p.plan_id));
    return `<div class="card"><b>${esc(catalog?.plan_name || "Plan")}</b><div class="stat">${money(p.extra_balance)}</div>
    <div class="muted">Extra balance · ${esc(planStatus(p))}</div></div>`;
  }).join("") || "<p>No active plans.</p>";
}

$("planForm").onsubmit = async e => {
  e.preventDefault();
  const button = $("planSubmit");
  button.disabled = true;
  try {
    const plan = plans.find(p => Number(p.id) === Number($("planSelect").value));
    if (!plan) throw new Error("Select an available plan.");
    if (!$("planMethod").value) throw new Error("Select a payment method.");
    const file = $("planProof").files[0];
    if (!file) throw new Error("Choose the payment screenshot.");
    if (!file.type.startsWith("image/")) throw new Error("Upload an image file.");
    if (file.size > 5 * 1024 * 1024) throw new Error("Screenshot must be 5 MB or smaller.");
    msg("planMessage", "Uploading proof…");
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
    const path = `${currentUser.id}/${crypto.randomUUID()}.${ext}`;
    const upload = await db.storage.from(PROOF_BUCKET).upload(path, file, {
      cacheControl: "3600", upsert: false, contentType: file.type
    });
    if (upload.error) throw upload.error;
    const { error } = await db.from("deposit_requests").insert({
      user_id: currentUser.id,
      amount: Number(plan.entry_amount),
      payment_method: $("planMethod").value,
      payment_reference: $("planReference").value.trim(),
      notes: `Plan payment request: ${plan.plan_name}`,
      plan_id: plan.id,
      payment_phone: $("planPhone").value.trim(),
      proof_path: path
    });
    if (error) {
      await db.storage.from(PROOF_BUCKET).remove([path]);
      throw error;
    }
    msg("planMessage", "Plan request submitted. It will start only after admin approval and reserve verification.");
    $("planPhone").value = ""; $("planReference").value = ""; $("planProof").value = "";
    await loadPlans();
  } catch (err) { msg("planMessage", failMessage(err), true); }
  finally { button.disabled = false; }
};

window.openPlanVideo = async id => {
  const target = $("video-" + id);
  try {
    const { data, error } = await db.from("plan_video_views").select("id").eq("user_plan_id", id).maybeSingle();
    if (error) throw error;
    if (data) { target.textContent = "This plan's one-time video view has already been used."; return; }
    if (!PLAN_VIDEO_URL) {
      target.textContent = "No video URL is configured yet. Add your approved video URL to PLAN_VIDEO_URL in app.js.";
      return;
    }
    target.innerHTML = `<video id="plan-video-player-${id}" controls playsinline style="width:100%;max-width:520px" src="${esc(PLAN_VIDEO_URL)}"></video><p id="plan-video-status-${id}">Watch the video to the end to use this plan's one-time view.</p>`;
    const player = $("plan-video-player-" + id);
    player.onended = async () => {
      player.onended = null;
      const { error: recordError } = await db.rpc("record_plan_video_view", { p_user_plan_id: id });
      if (recordError) {
        $("plan-video-status-" + id).textContent = failMessage(recordError);
        return;
      }
      $("plan-video-status-" + id).textContent = "Completed. This plan's one-time video view has been recorded.";
    };
  } catch (e) { target.textContent = failMessage(e); }
};

async function loadAdmin() {
  if (!isAdmin) return;
  const [d, w, u, payout, reserve] = await Promise.all([
    db.from("deposit_requests").select("id,user_id,amount,payment_method,payment_reference,payment_phone,proof_path,plan_id,status,created_at")
      .eq("status", "pending").order("created_at"),
    db.from("withdrawal_requests").select("id,user_id,amount,payment_method,destination_account,status")
      .eq("status", "pending").order("created_at"),
    db.from("profiles").select("id,phone,email,full_name,is_deleted,wallets(balance)").order("created_at", { ascending: false }).limit(200),
    db.from("user_plans").select("id,user_id,plan_id,extra_amount,extra_balance,payout_status,created_at").order("created_at", { ascending: false }).limit(200),
    db.from("plan_funding_reserve").select("available_amount,reserved_amount").eq("id", 1).single()
  ]);
  for (const r of [d, w, u, payout, reserve]) if (r.error) throw r.error;
  $("reserveAvailable").textContent = money(reserve.data.available_amount);
  $("reserveHeld").textContent = money(reserve.data.reserved_amount);

  const proofRows = await Promise.all((d.data || []).map(async x => {
    let proof = "—";
    if (x.proof_path) {
      const signed = await db.storage.from(PROOF_BUCKET).createSignedUrl(x.proof_path, 300);
      if (!signed.error) proof = `<a href="${esc(signed.data.signedUrl)}" target="_blank" rel="noopener">View screenshot</a>`;
      else proof = "Proof unavailable";
    }
    return `<tr><td>${esc(x.user_id.slice(0, 8))}</td><td>${money(x.amount)}</td>
      <td>${esc(x.payment_method)}${x.plan_id ? "<br><b>Plan request</b>" : "<br>Standard deposit"}</td>
      <td>${esc(x.payment_reference || "—")}<br>${esc(x.payment_phone || "")}</td><td>${proof}</td>
      <td><button onclick="review('deposit_requests','${x.id}','approve')">Approve</button>
      <button class="danger" onclick="review('deposit_requests','${x.id}','reject')">Reject</button></td></tr>`;
  }));
  $("adminDeposits").innerHTML = proofRows.join("") || '<tr><td colspan="6">No pending deposits.</td></tr>';

  $("adminWithdrawals").innerHTML = (w.data || []).map(x => `<tr>
    <td>${esc(x.user_id.slice(0, 8))}</td><td>${money(x.amount)}</td><td>${esc(x.payment_method)}</td>
    <td>${esc(x.destination_account)}</td><td><button onclick="review('withdrawal_requests','${x.id}','approve')">Approve</button>
    <button class="danger" onclick="review('withdrawal_requests','${x.id}','reject')">Reject</button></td></tr>`).join("") ||
    '<tr><td colspan="5">No pending withdrawals.</td></tr>';

  $("adminUsers").innerHTML = (u.data || []).map(x => `<tr>
    <td>${esc(x.email || "")}<br>${esc(x.phone || "")}</td><td>${esc(x.full_name || "")}</td>
    <td>${money(x.wallets?.[0]?.balance)}</td><td>${x.is_deleted ? "Disabled" : "Active"}</td>
    <td>${x.is_deleted ? `<button onclick="userAction('${x.id}','restore')">Restore</button>` :
      `<button class="danger" onclick="userAction('${x.id}','disable')">Disable</button>`}</td></tr>`).join("");

  const names = new Map((u.data || []).map(x => [x.id, x.email || x.phone || x.id.slice(0, 8)]));
  $("adminPlanPayouts").innerHTML = (payout.data || []).map(x => {
    const plan = plans.find(p => Number(p.id) === Number(x.plan_id));
    const action = x.payout_status === "ready"
      ? `<button onclick="markPlanPaid('${x.id}')">Mark as Paid</button>` : "—";
    return `<tr><td>${esc(names.get(x.user_id) || x.user_id.slice(0, 8))}</td>
      <td>${esc(plan?.plan_name || ("Plan #" + x.plan_id))}</td><td>${money(x.extra_amount)}</td>
      <td><span class="pill ${esc(x.payout_status)}">${esc(x.payout_status)}</span></td><td>${action}</td></tr>`;
  }).join("") || '<tr><td colspan="5">No plan records.</td></tr>';
}

window.review = async (table, id, decision) => {
  if (!confirm(`${decision} this request?`)) return;
  const fn = table === "deposit_requests" ? "review_deposit" : "review_withdrawal";
  const { error } = await db.rpc(fn, { p_request_id: id, p_decision: decision });
  if (error) { msg("adminMessage", error.message, true); return; }
  msg("adminMessage", decision === "approve" ? "Request approved." : "Request rejected.");
  await loadAdmin(); await refreshWallet();
  if (table === "deposit_requests") await loadPlans();
};
window.userAction = async (id, action) => {
  if (!confirm(`${action} this user account?`)) return;
  const { error } = await db.rpc("set_user_deleted", { p_user_id: id, p_deleted: action === "disable" });
  if (error) { msg("adminMessage", error.message, true); return; }
  await loadAdmin();
};
window.markPlanPaid = async id => {
  if (!confirm("Confirm that the offline plan payment has actually been made? This only updates the plan status; it does not debit the wallet.")) return;
  const { error } = await db.rpc("admin_mark_plan_paid", { p_plan_record: id });
  if (error) { msg("adminMessage", error.message, true); return; }
  msg("adminMessage", "Plan marked as paid.");
  await loadAdmin();
};

$("addReserve").onclick = async () => {
  try {
    const amount = Number($("reserveAmount").value);
    if (!(amount > 0)) throw new Error("Enter the amount of real funds added to the reserve.");
    if (!confirm(`Confirm that ${money(amount)} has actually been added to the plan reserve?`)) return;
    const { error } = await db.rpc("admin_add_plan_funds", { p_amount: amount });
    if (error) throw error;
    $("reserveAmount").value = "";
    msg("adminMessage", "Reserve funds recorded.");
    await loadAdmin();
  } catch (e) { msg("adminMessage", failMessage(e), true); }
};

$("addMethod").onclick = async () => {
  const name = $("newMethod").value.trim(), instructions = $("newInstructions").value.trim();
  if (!name || !instructions) { msg("adminMessage", "Enter method name and instructions.", true); return; }
  const { error } = await db.from("payment_methods").upsert({
    name, instructions, is_active: true, updated_at: new Date().toISOString()
  }, { onConflict: "name" });
  if (error) { msg("adminMessage", error.message, true); return; }
  msg("adminMessage", "Payment method saved.");
  $("newMethod").value = ""; $("newInstructions").value = "";
  await loadMethods();
};

$("adjustBalance").onclick = async () => {
  try {
    const uid = $("balanceUserId").value.trim(), amount = Number($("balanceAdjustment").value), reason = $("balanceReason").value.trim();
    if (!uid || !amount || !reason) throw new Error("Enter user UUID, non-zero amount and reason.");
    const { error } = await db.rpc("admin_adjust_balance", { p_user_id: uid, p_amount: amount, p_reason: reason });
    if (error) throw error;
    msg("adminMessage", "Balance adjustment completed."); await loadAdmin();
  } catch (e) { msg("adminMessage", failMessage(e), true); }
};
$("resetBalance").onclick = async () => {
  try {
    const uid = $("balanceUserId").value.trim();
    if (!uid) throw new Error("Enter user UUID.");
    if (!confirm("Reset this user's available balance to $0?")) return;
    const { error } = await db.rpc("admin_reset_balance", { p_user_id: uid });
    if (error) throw error;
    msg("adminMessage", "Balance reset completed."); await loadAdmin();
  } catch (e) { msg("adminMessage", failMessage(e), true); }
};
$("grantAdmin").onclick = async () => {
  try {
    const uid = $("adminUserId").value.trim();
    if (!uid) throw new Error("Enter user UUID.");
    const { error } = await db.rpc("set_admin_permission", { p_user_id: uid, p_enabled: true });
    if (error) throw error;
    msg("adminMessage", "Admin access granted.");
  } catch (e) { msg("adminMessage", failMessage(e), true); }
};
$("removeAdmin").onclick = async () => {
  try {
    const uid = $("adminUserId").value.trim();
    if (!uid) throw new Error("Enter user UUID.");
    if (!confirm("Remove this user's admin access?")) return;
    const { error } = await db.rpc("set_admin_permission", { p_user_id: uid, p_enabled: false });
    if (error) throw error;
    msg("adminMessage", "Admin access removed.");
  } catch (e) { msg("adminMessage", failMessage(e), true); }
};

db.auth.getSession().then(async ({ data, error }) => {
  if (error) { msg("authMessage", error.message, true); return; }
  if (data.session) {
    try { await loadApp(); }
    catch (e) { msg("authMessage", failMessage(e), true); }
  }
});
