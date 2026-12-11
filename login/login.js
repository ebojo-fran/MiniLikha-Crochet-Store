/**
 * MiniLikha — Login / Create New Account page
 * Connected directly to Supabase `customer_management` table:
 *   customer_id, customer_name, customer_number, customer_email,
 *   customer_password, customer_address
 */

import { supabase } from "../supabaseClient.js";

const SESSION_KEY = "minilikha_customer_session";

const params = new URLSearchParams(location.search);
const nextParam = params.get("next") || "";
const nextUrl =
  /^[a-z0-9_-]+\/[a-z0-9_-]+\.html([?#][^:]*)?$/i.test(nextParam) &&
  !nextParam.startsWith("login/")
    ? `../${nextParam}`
    : "../profile/profile.html";

let mode = params.get("mode") === "signup" ? "signup" : "login";

const $ = (selector) => document.querySelector(selector);

const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));

const ICONS = {
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  shield: '<path d="M12 3 4 7v5c0 5 3.5 8 8 9 4.5-1 8-4 8-9V7l-8-4Z"/><path d="m9 12 2 2 4-4"/>',
  arrowRight: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
};

const icon = (name, size = 18) =>
  `<svg class="ui-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;

function toast(title, text = "") {
  const wrap = $("#toasts");
  if (!wrap) return;
  const item = document.createElement("div");
  item.className = "toast";
  item.innerHTML = `<strong>${esc(title)}</strong>${text ? `<span>${esc(text)}</span>` : ""}`;
  wrap.append(item);
  setTimeout(() => {
    item.style.opacity = "0";
    setTimeout(() => item.remove(), 250);
  }, 3400);
}

function getCustomerSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveCustomerSession(row) {
  const sessionObj = {
    customer_id: row.customer_id,
    customer_name: row.customer_name || "",
    customer_number: row.customer_number || "",
    customer_email: row.customer_email || "",
    customer_address: row.customer_address || "",
    loggedInAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(sessionObj));
  } catch {
    // ignore storage errors
  }
  return sessionObj;
}

function formatAddress(values) {
  const base = [
    String(values.street || "").trim(),
    String(values.barangay || "").trim(),
    String(values.city || "").trim(),
    String(values.province || "").trim(),
    String(values.postal || "").trim(),
  ]
    .filter(Boolean)
    .join(", ");
  const notes = String(values.notes || "").trim();
  return notes ? `${base} (Landmark/Notes: ${notes})` : base;
}

/* ------------------------------------------------------------------- templates */

const loginFields = `
  <div class="field auth-field">
    <label for="email">Email address</label>
    <div class="auth-input-wrap">
      ${icon("mail", 17)}
      <input id="email" name="email" type="email" required autocomplete="email" placeholder="Enter your email address" />
    </div>
  </div>
  <div class="field auth-field">
    <label for="password">Password</label>
    <div class="auth-input-wrap">
      ${icon("lock", 17)}
      <input id="password" name="password" type="password" required autocomplete="current-password" placeholder="Enter your password" />
      <button class="auth-password-toggle" type="button" data-show-password aria-label="Show password">${icon("eye", 18)}</button>
    </div>
  </div>
  <div class="auth-recovery">
    <label><input type="checkbox" name="remember" checked /> Remember me</label>
    <button type="button" data-forgot>Forgot password?</button>
  </div>`;

const signupFields = `
  <div class="form-grid">
    <div class="field full">
      <label for="signup-name">Full name</label>
      <input id="signup-name" name="name" required autocomplete="name" placeholder="Juan Dela Cruz" />
    </div>
    <div class="field">
      <label for="signup-phone">Phone number</label>
      <input id="signup-phone" name="phone" required inputmode="tel" placeholder="09XX XXX XXXX" />
    </div>
    <div class="field">
      <label for="signup-email">Email</label>
      <input id="signup-email" name="email" required type="email" autocomplete="email" placeholder="you@example.com" />
    </div>
    <div class="field">
      <label for="signup-password">Password</label>
      <input id="signup-password" name="password" required type="password" minlength="8" autocomplete="new-password" placeholder="At least 8 characters" />
    </div>
    <div class="field">
      <label for="signup-confirm">Confirm password</label>
      <input id="signup-confirm" name="confirm" required type="password" autocomplete="new-password" placeholder="Re-enter password" />
    </div>
    <div class="field full">
      <label for="signup-street">Street address</label>
      <input id="signup-street" name="street" required placeholder="House/Unit, Street" />
    </div>
    <div class="field">
      <label for="signup-barangay">Barangay</label>
      <input id="signup-barangay" name="barangay" required />
    </div>
    <div class="field">
      <label for="signup-city">City</label>
      <input id="signup-city" name="city" value="Bacolod City" required />
    </div>
    <div class="field">
      <label for="signup-province">Province</label>
      <input id="signup-province" name="province" value="Negros Occidental" required />
    </div>
    <div class="field">
      <label for="signup-postal">Postal code</label>
      <input id="signup-postal" name="postal" value="6100" required inputmode="numeric" />
    </div>
    <div class="field full">
      <label for="signup-notes">Landmark or notes</label>
      <input id="signup-notes" name="notes" placeholder="Optional delivery landmark" />
    </div>
    <div class="field full">
      <label class="checkbox-label">
        <input name="terms" type="checkbox" required />
        I agree to the Terms and Privacy Policy.
      </label>
    </div>
  </div>`;

function formHtml() {
  return `${mode === "signup" ? signupFields : loginFields}
    <p id="auth-error" class="error-text" role="alert"></p>
    <div id="auth-notice"></div>
    <button class="btn auth-submit" type="submit" id="auth-submit-btn">
      ${mode === "signup" ? "Create my account" : `Sign in securely ${icon("arrowRight", 18)}`}
    </button>
    <p class="auth-protected">${icon("shield", 15)} Connected to MiniLikha Customer Database</p>`;
}

function render() {
  $("#app").innerHTML = `<main class="login-page">
    <section class="auth-dialog" aria-label="Log in to MiniLikha">
      <aside class="auth-story">
        <a href="../home/home.html">
          <img class="auth-story-logo" src="../assets/minilikha-logo.png" onerror="this.onerror=null;this.src='../assets/logo.png';" alt="MiniLikha" />
        </a>
        <span class="auth-brand-tag">Handmade in Bacolod</span>
        <div>
          <h2>Thoughtful pieces for the moments you keep.</h2>
          <p>Sign in to discover handmade gifts, save your favorites, and follow every order from our hands to yours.</p>
        </div>
        <img class="auth-story-image" src="../assets/login-studio.png" alt="MiniLikha handmade studio collection" />
        <p class="auth-assurance">${icon("shield", 17)} Secure sign-in · Saved orders · Live tracking</p>
      </aside>
      <div class="auth-region">
        <a class="back-link login-back" href="../home/home.html">← Back to store</a>
        <div class="auth-welcome">
          <span class="auth-lock">${icon("lock", 24)}</span>
          <h2 id="welcome-title"></h2>
          <p id="welcome-subtitle"></p>
        </div>
        <div class="tabs" role="tablist">
          <button class="tab" type="button" data-auth-tab="login" role="tab">Log in</button>
          <button class="tab" type="button" data-auth-tab="signup" role="tab">Create account</button>
        </div>
        <form id="auth-form" class="auth-form"></form>
      </div>
    </section>
  </main>`;

  setMode(mode);
  $("#app").addEventListener("click", onClick);
  $("#auth-form").addEventListener("submit", onSubmit);
}

function setMode(next) {
  mode = next;
  document.querySelectorAll("[data-auth-tab]").forEach((t) => {
    const on = t.dataset.authTab === mode;
    t.classList.toggle("active", on);
    t.setAttribute("aria-selected", String(on));
  });
  $("#welcome-title").textContent = mode === "signup" ? "Create your account" : "Welcome back";
  $("#welcome-subtitle").textContent =
    mode === "signup"
      ? "Join MiniLikha and keep everything you love in one place."
      : "Sign in to continue your MiniLikha journey.";
  $("#auth-form").innerHTML = formHtml();
}

const formEl = () => $("#auth-form");
const showError = (text) => {
  const el = $("#auth-error");
  if (el) el.textContent = text;
};
const showNotice = (text) => {
  const el = $("#auth-notice");
  if (el) el.innerHTML = text ? `<div class="notice success">${esc(text)}</div>` : "";
};

function setSubmitting(busy, label) {
  const btn = $("#auth-submit-btn");
  if (!btn) return;
  btn.disabled = busy;
  if (label) btn.textContent = label;
}

function finish(title, text) {
  toast(title, text);
  setTimeout(() => location.replace(nextUrl), 650);
}

/* ---------------------------------------------------------------------- events */

function onClick(event) {
  const tab = event.target.closest("[data-auth-tab]");
  if (tab) return setMode(tab.dataset.authTab);

  if (event.target.closest("[data-forgot]")) return renderForgotFlow();

  if (event.target.closest("[data-show-password]")) {
    const password = formEl()?.querySelector('input[name="password"]');
    if (password) password.type = password.type === "password" ? "text" : "password";
  }
}

async function onSubmit(event) {
  event.preventDefault();
  showError("");
  showNotice("");

  const values = Object.fromEntries(new FormData(formEl()));
  const email = String(values.email || "").trim().toLowerCase();
  const password = String(values.password || "");

  if (mode === "login") {
    setSubmitting(true, "Signing in...");
    try {
      const { data: customer, error } = await supabase
        .from("customer_management")
        .select("customer_id, customer_name, customer_number, customer_email, customer_password, customer_address")
        .ilike("customer_email", email)
        .maybeSingle();

      if (error) {
        showError(error.message || "Could not connect to customer database.");
        return;
      }

      if (!customer || customer.customer_password !== password) {
        showError("We couldn't match that email and password.");
        return;
      }

      saveCustomerSession(customer);
      finish(`Welcome back, ${customer.customer_name || "Friend"}`, "You're signed in and ready to shop.");
    } catch (err) {
      showError(err?.message || "Unable to sign in right now.");
    } finally {
      setSubmitting(false);
      const btn = $("#auth-submit-btn");
      if (btn && !btn.disabled) btn.innerHTML = `Sign in securely ${icon("arrowRight", 18)}`;
    }
  } else {
    if (password !== String(values.confirm || "")) {
      return showError("Passwords do not match.");
    }

    setSubmitting(true, "Creating account...");
    try {
      // Check if email already exists in customer_management
      const { data: existing, error: checkErr } = await supabase
        .from("customer_management")
        .select("customer_id")
        .ilike("customer_email", email)
        .maybeSingle();

      if (checkErr) {
        showError(checkErr.message || "Could not check existing accounts.");
        return;
      }

      if (existing) {
        showError("An account with this email already exists. Please log in instead.");
        return;
      }

      const fullAddress = formatAddress(values);
      const newCustomerPayload = {
        customer_name: String(values.name || "").trim(),
        customer_number: String(values.phone || "").trim(),
        customer_email: email,
        customer_password: password,
        customer_address: fullAddress,
        total_orders: 0,
        total_spent: 0,
      };

      const defaultForColumn = (colName, attemptType = "default") => {
        const c = String(colName || "").toLowerCase();
        if (attemptType === "date") return new Date().toISOString().slice(0, 10);
        if (attemptType === "timestamp") return new Date().toISOString();
        if (attemptType === "empty") return "";
        if (attemptType === "zero") return 0;
        if (/total|count|qty|quantity|spent|amount|price|balance|points|orders/.test(c)) return 0;
        if (/date|time|at$|last_order/.test(c)) return new Date().toISOString().slice(0, 10);
        if (/status/.test(c)) return "Active";
        if (/is_|has_|active|verified|blocked/.test(c)) return false;
        return "";
      };

      let created = null;
      let insertErr = null;
      const payload = { ...newCustomerPayload };

      for (let attempt = 0; attempt < 8; attempt++) {
        const res = await supabase
          .from("customer_management")
          .insert(payload)
          .select("customer_id, customer_name, customer_number, customer_email, customer_address")
          .single();

        if (!res.error) {
          created = res.data;
          insertErr = null;
          break;
        }

        insertErr = res.error;
        const msg = String(insertErr.message || "");

        // If another column has a NOT NULL constraint, populate a safe default and retry
        const notNullMatch = msg.match(/null value in column "([^"]+)"/i);
        if (notNullMatch) {
          const col = notNullMatch[1];
          payload[col] = defaultForColumn(col);
          continue;
        }

        // If a default type didn't match column type (e.g. text vs timestamp vs integer), adjust and retry
        const typeMatch = msg.match(/invalid input syntax for type (\w+).*?column "([^"]+)"/i);
        if (typeMatch) {
          const [, pgType, col] = typeMatch;
          if (/int|numeric|real|double|float/i.test(pgType)) payload[col] = 0;
          else if (/timestamp/i.test(pgType)) payload[col] = new Date().toISOString();
          else if (/date/i.test(pgType)) payload[col] = new Date().toISOString().slice(0, 10);
          else if (/bool/i.test(pgType)) payload[col] = false;
          else payload[col] = "";
          continue;
        }

        break;
      }

      if (insertErr || !created) {
        showError(insertErr?.message || "Could not save your account to customer_management.");
        return;
      }

      saveCustomerSession(created);
      finish("Welcome to MiniLikha", "Your account has been created and saved.");
    } catch (err) {
      showError(err?.message || "Unable to create account right now.");
    } finally {
      setSubmitting(false);
      const btn = $("#auth-submit-btn");
      if (btn && !btn.disabled) btn.textContent = "Create my account";
    }
  }
}

function renderForgotFlow() {
  formEl().innerHTML = `
    <div class="field">
      <label for="reset-email">Email address</label>
      <input id="reset-email" name="email" type="email" required placeholder="you@example.com" />
    </div>
    <div class="field">
      <label for="reset-password">New password</label>
      <input id="reset-password" name="newPassword" type="password" minlength="8" required placeholder="At least 8 characters" />
    </div>
    <p id="auth-error" class="error-text" role="alert"></p>
    <div id="auth-notice"></div>
    <button class="btn auth-submit" type="button" data-reset>Update password</button>
    <button class="btn ghost" type="button" data-auth-tab="login">Back to log in</button>`;

  formEl().querySelector("[data-reset]").onclick = async (e) => {
    showError("");
    showNotice("");
    const email = $("#reset-email").value.trim().toLowerCase();
    const newPassword = $("#reset-password").value;
    if (!email || newPassword.length < 8) {
      return showError("Enter your email and a new password (at least 8 characters).");
    }

    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = "Updating...";

    try {
      const { data: existing, error: findErr } = await supabase
        .from("customer_management")
        .select("customer_id")
        .ilike("customer_email", email)
        .maybeSingle();

      if (findErr || !existing) {
        showError("No account found with that email address.");
        return;
      }

      const { error: updateErr } = await supabase
        .from("customer_management")
        .update({ customer_password: newPassword })
        .eq("customer_id", existing.customer_id);

      if (updateErr) {
        showError(updateErr.message || "Could not update password.");
        return;
      }

      toast("Password updated", "You can now log in with your new password.");
      setMode("login");
    } finally {
      btn.disabled = false;
      btn.textContent = "Update password";
    }
  };
}

/* ----------------------------------------------------------------------- init */

function init() {
  if (getCustomerSession()?.customer_id) {
    location.replace(nextUrl);
    return;
  }
  render();
}

init();
