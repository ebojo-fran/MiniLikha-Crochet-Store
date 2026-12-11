/**
 * MiniLikha — Profile Settings & Wishlist Page
 * Connected directly to Supabase `customer_management`, `product_management`,
 * `finished_goods`, and `orders`.
 */

import { supabase } from "../supabaseClient.js";

const STORAGE_KEYS = {
  session: "minilikha_customer_session",
  cart: "minilikha_cart",
  wishlist: "minilikha_wishlist",
  orders: "minilikha_orders",
};

const params = new URLSearchParams(location.search);
let activeTab = ["details", "wishlist", "orders", "security"].includes(params.get("tab"))
  ? params.get("tab")
  : "details";

let customer = null;
let wishlistIds = [];
let productsMap = new Map();
let userOrders = [];

const $ = (sel) => document.querySelector(sel);

const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));

const safeUrl = (v) =>
  /^(https?:|\/|\.\.?\/|data:image\/)/i.test(String(v ?? "")) ? esc(v) : "";

const money = (v) => {
  try {
    return new Intl.NumberFormat("en-PH", {
      style: "currency",
      currency: "PHP",
      maximumFractionDigits: 0,
    }).format(v || 0);
  } catch {
    return `₱${Number(v || 0).toLocaleString("en-PH")}`;
  }
};

const formatDate = (iso) => {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString("en-PH", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return String(iso);
  }
};

function readStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore
  }
}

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
  }, 3200);
}

/* ----------------------------------------------------- Supabase Data Loaders */

async function loadProducts() {
  const [productsRes, finishedRes] = await Promise.all([
    supabase.from("product_management").select("*"),
    supabase.from("finished_goods").select("id,product_id,variation_name,variation_quantity,variation_image"),
  ]);

  const varImageMap = new Map();
  const varNameMap = new Map();
  for (const fg of finishedRes.data || []) {
    const pid = String(fg.product_id);
    if (fg.variation_image && !varImageMap.has(pid)) varImageMap.set(pid, fg.variation_image);
    if (fg.variation_name && !varNameMap.has(pid)) varNameMap.set(pid, fg.variation_name);
  }

  productsMap = new Map();
  for (const row of productsRes.data || []) {
    const pid = String(row.product_id ?? row.id);
    productsMap.set(pid, {
      id: pid,
      name: row.product_name || row.name || "Handmade Piece",
      category: row.product_category || row.category || "MiniLikha",
      price: Number(row.product_price ?? row.price ?? 0),
      salePrice: Number(row.sale_price ?? 0) || null,
      image: row.product_image || varImageMap.get(pid) || "../assets/logo.png",
      defaultVariant: varNameMap.get(pid) || "Default",
    });
  }
}

async function loadProfileData() {
  const storedSession = readStorage(STORAGE_KEYS.session, null);
  customer = storedSession?.customer_id ? storedSession : null;

  await loadProducts();
  wishlistIds = readStorage(STORAGE_KEYS.wishlist, []).map(String);

  if (customer?.customer_id) {
    // Refresh live customer record from Supabase customer_management
    try {
      const { data, error } = await supabase
        .from("customer_management")
        .select("customer_id, customer_name, customer_number, customer_email, customer_address")
        .eq("customer_id", customer.customer_id)
        .maybeSingle();

      if (!error && data) {
        customer = { ...customer, ...data };
        writeStorage(STORAGE_KEYS.session, customer);
      }
    } catch {
      // keep cached session if offline
    }

    // Load recent orders from Supabase `transactions` table
    try {
      const { data, error } = await supabase
        .from("transactions")
        .select("transaction_id, txn_code, order_status, total_amount, payment_method, created_at")
        .eq("customer_id", customer.customer_id)
        .order("created_at", { ascending: false })
        .limit(10);
      if (!error && Array.isArray(data)) {
        userOrders = data.map((t) => ({
          order_number: t.txn_code || String(t.transaction_id),
          status: t.order_status || "Order Placed",
          total: Number(t.total_amount || 0),
          payment_method: t.payment_method || "Cash on Delivery",
          created_at: t.created_at,
        }));
      } else {
        userOrders = readStorage(STORAGE_KEYS.orders, []).filter(
          (o) => String(o.customer_id || "") === String(customer.customer_id)
        );
      }
    } catch {
      userOrders = readStorage(STORAGE_KEYS.orders, []).filter(
        (o) => String(o.customer_id || "") === String(customer.customer_id)
      );
    }
  }

  updateHeaderCounts();
  render();
}

/* ----------------------------------------------------- Rendering */

function render() {
  const root = $("#profile-root");
  if (!customer && activeTab !== "wishlist") {
    $("#profile-greeting").textContent = "Your MiniLikha account";
    $("#profile-heading").textContent = "Sign in to manage your profile";
    root.innerHTML = `<div class="empty">
      <div class="empty-icon">♡</div>
      <h2>Log in to your MiniLikha account</h2>
      <p class="muted">Manage your delivery address, view your wishlist, and track every order.</p>
      <a class="btn" href="../login/login.html?next=profile/profile.html">Log in or create account</a>
    </div>`;
    return;
  }

  const firstName = (customer?.customer_name || customer?.customer_email || "Friend").split(" ")[0];
  $("#profile-greeting").textContent = customer ? `Hello, ${firstName}` : "Saved for later";
  $("#profile-heading").textContent =
    activeTab === "wishlist"
      ? "My wishlist"
      : activeTab === "orders"
      ? "My recent orders"
      : activeTab === "security"
      ? "Password & security"
      : "Profile settings";

  root.innerHTML = `<div class="profile-layout">
    <aside class="card profile-menu" aria-label="Account sections">
      <button type="button" class="${activeTab === "details" ? "active" : ""}" data-tab="details">Profile details</button>
      <button type="button" class="${activeTab === "wishlist" ? "active" : ""}" data-tab="wishlist">Wishlist <span>${wishlistIds.length}</span></button>
      <button type="button" class="${activeTab === "orders" ? "active" : ""}" data-tab="orders">My orders <span>${userOrders.length}</span></button>
      <button type="button" class="${activeTab === "security" ? "active" : ""}" data-tab="security">Password & security</button>
      <a href="../tracking/tracking.html">Track an order →</a>
      ${customer ? '<button type="button" class="logout-btn" data-logout>Log out</button>' : '<a href="../login/login.html?next=profile/profile.html" style="color:var(--rose)">Log in →</a>'}
    </aside>
    <section class="card profile-content" id="profile-panel"></section>
  </div>`;

  renderTabPanel();
  bindEvents();
}

function renderTabPanel() {
  const panel = $("#profile-panel");
  if (!panel) return;

  if (activeTab === "details") {
    panel.innerHTML = `<h2>Contact &amp; delivery details</h2>
      <form id="profile-form" class="form-grid">
        <div class="field full">
          <label for="pf-name">Full name</label>
          <input id="pf-name" name="name" value="${esc(customer.customer_name || "")}" required />
        </div>
        <div class="field">
          <label for="pf-email">Email address</label>
          <input id="pf-email" name="email" type="email" value="${esc(customer.customer_email || "")}" required />
        </div>
        <div class="field">
          <label for="pf-phone">Phone number</label>
          <input id="pf-phone" name="phone" value="${esc(customer.customer_number || "")}" inputmode="tel" placeholder="09XX XXX XXXX" required />
        </div>
        <div class="field full">
          <label for="pf-address">Complete delivery address</label>
          <input id="pf-address" name="address" value="${esc(customer.customer_address || "")}" placeholder="Street, Barangay, City, Province, Postal Code" required />
        </div>
        <div class="full">
          <button class="btn" type="submit" id="save-profile-btn">Save changes</button>
          <p id="profile-status" class="success-text"></p>
        </div>
      </form>`;

    $("#profile-form").addEventListener("submit", handleSaveProfile);
    return;
  }

  if (activeTab === "wishlist") {
    const items = wishlistIds.map((id) => productsMap.get(String(id))).filter(Boolean);
    if (!items.length) {
      panel.innerHTML = `<h2>Saved pieces</h2>
        <div class="empty">
          <div class="empty-icon">♡</div>
          <h3>Your wishlist is empty</h3>
          <p class="muted">Tap the heart on any handmade piece in the catalog to save it here.</p>
          <a class="btn" href="../catalog/catalog.html">Browse catalog</a>
        </div>`;
      return;
    }

    panel.innerHTML = `<h2>Saved pieces (${items.length})</h2>
      <div class="wish-grid">
        ${items
          .map(
            (p) => `<article class="wish-card">
              <a href="../individual-product/individual-product.html?id=${encodeURIComponent(p.id)}">
                <img src="${safeUrl(p.image)}" alt="${esc(p.name)}" loading="lazy" />
              </a>
              <div class="wish-card-body">
                <span class="eyebrow">${esc(p.category)}</span>
                <h3><a href="../individual-product/individual-product.html?id=${encodeURIComponent(p.id)}">${esc(p.name)}</a></h3>
                <div class="wish-price">${money(p.salePrice || p.price)}</div>
                <div class="wish-actions">
                  <button class="btn" type="button" data-wish-add="${esc(p.id)}">Add to bag</button>
                  <button class="btn secondary" type="button" data-wish-remove="${esc(p.id)}">Remove</button>
                </div>
              </div>
            </article>`
          )
          .join("")}
      </div>`;
    return;
  }

  if (activeTab === "orders") {
    if (!userOrders.length) {
      panel.innerHTML = `<h2>My recent orders</h2>
        <div class="empty">
          <div class="empty-icon">📦</div>
          <h3>No orders yet</h3>
          <p class="muted">Your handmade MiniLikha orders will appear here once placed.</p>
          <a class="btn" href="../catalog/catalog.html">Shop handmade pieces</a>
        </div>`;
      return;
    }

    panel.innerHTML = `<h2>My recent orders</h2>
      ${userOrders
        .map(
          (o) => `<div class="order-mini">
            <div>
              <span class="eyebrow">${esc(o.order_number)}</span>
              <div><strong>${money(o.total)}</strong> · <span class="muted">${esc(o.payment_method)} · ${formatDate(o.created_at)}</span></div>
            </div>
            <div style="display:flex;align-items:center;gap:10px">
              <span class="badge ${o.status === "Delivered" ? "success" : ""}">${esc(o.status)}</span>
              <a class="btn secondary" style="min-height:36px;padding:0 14px;font-size:.84rem" href="../tracking/tracking.html?id=${encodeURIComponent(o.order_number)}">Track</a>
            </div>
          </div>`
        )
        .join("")}`;
    return;
  }

  if (activeTab === "security") {
    panel.innerHTML = `<h2>Change password</h2>
      <p class="muted" style="margin-bottom:18px">Update your account password stored in MiniLikha's customer database.</p>
      <form id="password-form" class="form-grid" style="max-width:520px">
        <div class="field full">
          <label for="new-pass">New password</label>
          <input id="new-pass" name="password" type="password" minlength="8" required placeholder="At least 8 characters" />
        </div>
        <div class="field full">
          <label for="confirm-pass">Confirm new password</label>
          <input id="confirm-pass" name="confirm" type="password" minlength="8" required placeholder="Re-enter new password" />
        </div>
        <div class="full">
          <p id="pass-error" class="error-text"></p>
          <button class="btn" type="submit" id="save-pass-btn">Update password</button>
        </div>
      </form>`;

    $("#password-form").addEventListener("submit", handleUpdatePassword);
  }
}

/* ----------------------------------------------------- Actions */

async function handleSaveProfile(event) {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(event.currentTarget));
  const btn = $("#save-profile-btn");
  btn.disabled = true;
  btn.textContent = "Saving...";

  try {
    const updates = {
      customer_name: String(values.name || "").trim(),
      customer_email: String(values.email || "").trim().toLowerCase(),
      customer_number: String(values.phone || "").trim(),
      customer_address: String(values.address || "").trim(),
    };

    const { data, error } = await supabase
      .from("customer_management")
      .update(updates)
      .eq("customer_id", customer.customer_id)
      .select("customer_id, customer_name, customer_number, customer_email, customer_address")
      .single();

    if (error) throw error;

    customer = { ...customer, ...data };
    writeStorage(STORAGE_KEYS.session, customer);

    toast("Profile saved", "Your contact and delivery details are up to date.");
    const status = $("#profile-status");
    if (status) status.textContent = "Changes saved to customer_management.";
  } catch (err) {
    toast("Could not save profile", err?.message || "Please try again.");
  } finally {
    btn.disabled = false;
    btn.textContent = "Save changes";
  }
}

async function handleUpdatePassword(event) {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(event.currentTarget));
  const errEl = $("#pass-error");
  errEl.textContent = "";

  if (values.password !== values.confirm) {
    errEl.textContent = "Passwords do not match.";
    return;
  }

  const btn = $("#save-pass-btn");
  btn.disabled = true;
  btn.textContent = "Updating...";

  const { error } = await supabase
    .from("customer_management")
    .update({ customer_password: values.password })
    .eq("customer_id", customer.customer_id);

  btn.disabled = false;
  btn.textContent = "Update password";

  if (error) {
    errEl.textContent = error.message || "Could not update password.";
    return;
  }

  event.currentTarget.reset();
  toast("Password updated", "Your new password is now active.");
}

async function addWishlistItemToBag(productId) {
  const product = productsMap.get(String(productId));
  const variant = product?.defaultVariant || "Default";
  const cart = readStorage(STORAGE_KEYS.cart, []);
  const existing = cart.find((i) => String(i.productId) === String(productId) && (i.variant || "Default") === variant);
  if (existing) existing.qty = (Number(existing.qty) || 1) + 1;
  else cart.push({ productId: String(productId), variant, qty: 1 });
  writeStorage(STORAGE_KEYS.cart, cart);

  updateHeaderCounts();
  toast("Added to your bag", product?.name || "");
}

function removeWishlistItem(productId) {
  wishlistIds = wishlistIds.filter((id) => String(id) !== String(productId));
  writeStorage(STORAGE_KEYS.wishlist, wishlistIds);
  toast("Removed from wishlist");
  render();
}

function bindEvents() {
  $("#profile-root").onclick = async (e) => {
    const tabBtn = e.target.closest("[data-tab]");
    if (tabBtn) {
      activeTab = tabBtn.dataset.tab;
      history.replaceState({}, "", `?tab=${encodeURIComponent(activeTab)}`);
      render();
      return;
    }
    if (e.target.closest("[data-logout]")) {
      localStorage.removeItem(STORAGE_KEYS.session);
      toast("Signed out", "See you again soon!");
      setTimeout(() => location.replace("../home/home.html"), 500);
      return;
    }
    const addBtn = e.target.closest("[data-wish-add]");
    if (addBtn) return addWishlistItemToBag(addBtn.dataset.wishAdd);

    const remBtn = e.target.closest("[data-wish-remove]");
    if (remBtn) return removeWishlistItem(remBtn.dataset.wishRemove);
  };
}

/* ----------------------------------------------------- Shell Helpers & Init */

const ICONS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0 0-7.8Z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  bag: '<path d="M6 8h12l1 13H5L6 8Z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/>',
  home: '<path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M9 20v-6h6v6"/>',
  shop: '<path d="M3 9l2-5h14l2 5"/><path d="M5 13v8h14v-8"/><path d="M9 21v-6h6v6"/>',
};

document.querySelectorAll("[data-icon]").forEach((el) => {
  const svg = `<svg class="ui-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[el.dataset.icon] || ""}</svg>`;
  el.insertAdjacentHTML("afterbegin", svg);
});

function updateHeaderCounts() {
  const cart = readStorage(STORAGE_KEYS.cart, []);
  const count = cart.reduce((sum, i) => sum + (Number(i.qty) || 1), 0);
  const badge = $("#cart-count");
  if (badge) {
    badge.textContent = count;
    badge.hidden = !count;
  }
}

document.addEventListener("click", (e) => {
  if (e.target.closest("[data-open-cart]") && typeof window.openCart === "function") {
    window.openCart();
  }
});

loadProfileData();
