/**
 * MiniLikha — Profile Settings & Wishlist Page
 * Connected directly to Supabase `customer_management`, `product_management`,
 * `finished_goods`, and `orders`.
 */

import { supabase } from "../supabaseClient.js";

const STORAGE_KEYS = {
  session: "minilikha_customer_session",
  cart: "minilikha_cart",
  prefs: "minilikha_comm_prefs",
  orders: "minilikha_orders",
};

const params = new URLSearchParams(location.search);
let activeTab = ["details", "orders"].includes(params.get("tab"))
  ? params.get("tab")
  : "details";

let customer = null;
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
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(v || 0);
  } catch {
    return `₱${Number(v || 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
};

const formatDate = (iso) => {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString("en-PH", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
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

  if (customer?.customer_id) {
    // Refresh live customer record from Supabase customer_management
    try {
      const { data, error } = await supabase
        .from("customer_management")
        .select("*")
        .eq("customer_id", customer.customer_id)
        .maybeSingle();

      if (!error && data) {
        const localAvatar = getSavedAvatar(customer.customer_id);
        const resolvedAvatar = data.profile_picture || data.avatar_url || customer.profile_picture || localAvatar || "";
        customer = {
          ...customer,
          customer_id: data.customer_id,
          customer_name: data.customer_name,
          customer_number: data.customer_number,
          customer_email: data.customer_email,
          customer_address: data.customer_address,
          total_orders: data.total_orders,
          total_spent: data.total_spent,
          profile_picture: resolvedAvatar,
        };
        if (resolvedAvatar) saveLocalAvatar(customer.customer_id, resolvedAvatar);
        writeStorage(STORAGE_KEYS.session, customer);
      }
    } catch {
      // keep cached session if offline
    }

    // Load recent orders from Supabase `transactions` + `transaction_details`
    try {
      const { data: txns, error } = await supabase
        .from("transactions")
        .select("transaction_id, txn_code, order_status, total_amount, payment_method, created_at")
        .eq("customer_id", customer.customer_id)
        .order("created_at", { ascending: false })
        .limit(15);

      if (!error && Array.isArray(txns) && txns.length) {
        const txnIds = txns.map((t) => t.transaction_id);
        const [detailsRes, productsRes, finishedRes] = await Promise.all([
          supabase.from("transaction_details").select("*").in("transaction_id", txnIds),
          supabase.from("product_management").select("product_id, product_name, product_image"),
          supabase.from("finished_goods").select("product_id, variation_name, variation_image"),
        ]);

        const prodMap = new Map();
        for (const p of productsRes.data || []) prodMap.set(String(p.product_id), p);

        const imgMap = new Map();
        for (const fg of finishedRes.data || []) {
          if (fg.variation_image) {
            imgMap.set(`${fg.product_id}:${String(fg.variation_name || "").toLowerCase()}`, fg.variation_image);
            if (!imgMap.has(String(fg.product_id))) imgMap.set(String(fg.product_id), fg.variation_image);
          }
        }

        const detailsByTxn = new Map();
        for (const d of detailsRes.data || []) {
          const key = String(d.transaction_id);
          const list = detailsByTxn.get(key) || [];
          const prod = prodMap.get(String(d.product_id));
          const img =
            imgMap.get(`${d.product_id}:${String(d.variation_name || "").toLowerCase()}`) ||
            prod?.product_image ||
            imgMap.get(String(d.product_id)) ||
            "../assets/minilikha-logo.png";

          list.push({
            product_id: d.product_id,
            product_name: prod?.product_name || `Piece #${d.product_id}`,
            variant: d.variation_name || "Default",
            unit_price: Number(d.unit_price || 0),
            quantity: Number(d.quantity || 1),
            product_image: img,
          });
          detailsByTxn.set(key, list);
        }

        userOrders = txns.map((t) => {
          const items = detailsByTxn.get(String(t.transaction_id)) || [];
          const subtotal = items.reduce((s, i) => s + i.unit_price * i.quantity, 0);
          const discount = subtotal > 1000 ? Number((subtotal * 0.1).toFixed(2)) : 0;
          const total = Number(t.total_amount || 0);
          const shippingFee = Math.max(0, Number((total - (subtotal - discount)).toFixed(2)));

          return {
            transaction_id: t.transaction_id,
            order_number: t.txn_code || String(t.transaction_id),
            status: t.order_status || "Order Placed",
            payment_method: t.payment_method || "Cash on Delivery",
            created_at: t.created_at,
            items,
            subtotal,
            discount,
            shipping_fee: shippingFee,
            total,
          };
        });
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

function getSavedAvatar(customerId) {
  if (!customerId) return "";
  try {
    return localStorage.getItem(`minilikha_avatar_u_${customerId}`) || "";
  } catch {
    return "";
  }
}

function saveLocalAvatar(customerId, dataUrl) {
  if (!customerId) return;
  try {
    const key = `minilikha_avatar_u_${customerId}`;
    if (dataUrl) localStorage.setItem(key, dataUrl);
    else localStorage.removeItem(key);
  } catch {
    // ignore quota errors
  }
}

function getCustomerAvatar(cust) {
  if (!cust) return "";
  return cust.profile_picture || getSavedAvatar(cust.customer_id) || "";
}

function processAvatarFile(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith("image/")) {
      reject(new Error("Please choose a valid image file (JPG, PNG, or WebP)."));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      reject(new Error("Image is too large. Please choose a photo under 5 MB."));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the selected image."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Could not decode the selected image."));
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        let dataUrl = canvas.toDataURL("image/webp", 0.85);
        if (!dataUrl.startsWith("data:image/webp")) {
          dataUrl = canvas.toDataURL("image/jpeg", 0.85);
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

async function persistAvatar(dataUrl) {
  if (!customer?.customer_id) return;
  saveLocalAvatar(customer.customer_id, dataUrl);
  customer = { ...customer, profile_picture: dataUrl };
  writeStorage(STORAGE_KEYS.session, customer);

  // Also sync to Supabase `customer_management.profile_picture` if the column exists
  try {
    await supabase
      .from("customer_management")
      .update({ profile_picture: dataUrl || null })
      .eq("customer_id", customer.customer_id);
  } catch {
    // Graceful fallback if column is not yet added in Supabase
  }

  if (typeof window.syncHeaderAccountAvatar === "function") {
    window.syncHeaderAccountAvatar();
  }
  render();
}

async function handleAvatarUpload(file) {
  try {
    const dataUrl = await processAvatarFile(file);
    await persistAvatar(dataUrl);
    toast("Profile photo updated", "Your new profile picture is now visible across the store.");
  } catch (err) {
    toast("Could not upload photo", err?.message || "Please try another image.");
  }
}

async function handleAvatarRemove() {
  await persistAvatar("");
  toast("Profile photo removed", "Reverted back to your account initials.");
}

function getInitials(name, email) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return String(email || "ML").slice(0, 2).toUpperCase();
}

function splitName(fullName) {
  const parts = String(fullName || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return { first: "", last: "" };
  if (parts.length === 1) return { first: parts[0], last: "" };
  return { first: parts[0], last: parts.slice(1).join(" ") };
}

function parseAddressFields(addr) {
  const raw = String(addr || "").replace(/\s*\(Landmark\/Notes:.*?\)\s*$/i, "");
  const parts = raw.split(",").map((s) => s.trim()).filter(Boolean);
  const postalMatch = raw.match(/\b(\d{4})\b/);
  return {
    street: parts[0] || "",
    city: parts.find((p) => /city|bacolod|talisay|silay|bago|iloilo|cebu|manila|davao|makati|taguig|pasig/i.test(p)) || parts[2] || "Bacolod City",
    province: parts.find((p) => /negros|iloilo|cebu|cavite|laguna|bulacan|pampanga|rizal|batangas|bohol|aklan|capiz|metro manila/i.test(p)) || parts[3] || "Negros Occidental",
    postal: postalMatch ? postalMatch[1] : "6100",
  };
}

function render() {
  const root = $("#profile-root");
  if (!customer) {
    $("#profile-greeting").textContent = "Your MiniLikha";
    $("#profile-heading").textContent = "Profile settings";
    root.innerHTML = `<div class="empty">
      <div class="empty-icon">♡</div>
      <h2>Log in to your MiniLikha account</h2>
      <p class="muted">Manage your personal details, saved delivery address, and track every handmade order.</p>
      <a class="btn" href="../login/login.html?next=profile/profile.html">Log in or create account</a>
    </div>`;
    return;
  }

  $("#profile-greeting").textContent = "Your MiniLikha";
  $("#profile-heading").textContent = activeTab === "orders" ? "My orders" : "Profile settings";

  // Update page header subtitle & saved status
  const headEl = document.querySelector(".page-head");
  if (headEl && !$("#profile-saved-pill")) {
    const leftDiv = headEl.querySelector("div");
    if (leftDiv && !leftDiv.querySelector(".page-head-sub")) {
      leftDiv.insertAdjacentHTML(
        "beforeend",
        `<p class="page-head-sub">Keep your details, delivery preferences, and account security up to date.</p>`
      );
    }
    headEl.insertAdjacentHTML(
      "beforeend",
      `<span class="save-indicator" id="profile-saved-pill"><span class="save-indicator-dot"></span> All changes saved</span>`
    );
  }

  const initials = getInitials(customer.customer_name, customer.customer_email);
  const avatarSrc = safeUrl(getCustomerAvatar(customer));
  const totalOrdersCount = Math.max(Number(customer.total_orders) || 0, userOrders.length);
  const totalSpentAmt = Number(customer.total_spent) || userOrders.reduce((s, o) => s + Number(o.total || 0), 0);

  root.innerHTML = `<div class="profile-layout">
    <input id="avatar-file-input" type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden />
    <!-- Left Sidebar Card -->
    <aside class="card profile-sidebar" aria-label="Account navigation">
      <div class="profile-user-head">
        <button type="button" class="profile-avatar-trigger" data-upload-avatar title="Change profile photo" aria-label="Change profile photo">
          <span class="profile-avatar">
            ${avatarSrc ? `<img src="${avatarSrc}" alt="${esc(customer.customer_name || "Profile photo")}" />` : esc(initials)}
          </span>
          <span class="profile-avatar-overlay" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
          </span>
        </button>
        <div class="profile-user-meta">
          <strong>${esc(customer.customer_name || "MiniLikha Member")}</strong>
          <small>${esc(customer.customer_email || "")}</small>
        </div>
      </div>

      <nav class="profile-menu">
        <button type="button" class="${activeTab === "details" ? "active" : ""}" data-tab="details">
          <span class="profile-menu-left">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>
            Account settings
          </span>
        </button>
        <button type="button" class="${activeTab === "orders" ? "active" : ""}" data-tab="orders">
          <span class="profile-menu-left">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/></svg>
            Orders
          </span>
          <span>${userOrders.length}</span>
        </button>
      </nav>

      <div class="profile-stats-box">
        <span class="eyebrow">MiniLikha Activity</span>
        <div class="profile-stats-num">${totalOrdersCount} ${totalOrdersCount === 1 ? "order" : "orders"}</div>
        <small>Total spent: ${money(totalSpentAmt)}</small>
      </div>

      <button type="button" class="profile-signout" data-logout>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
        Sign out
      </button>
    </aside>

    <!-- Right Content Area -->
    <div class="profile-main" id="profile-panel"></div>
  </div>`;

  renderTabPanel();
  bindEvents();
}

function renderTabPanel() {
  const panel = $("#profile-panel");
  if (!panel) return;

  if (activeTab === "orders") {
    if (!userOrders.length) {
      panel.innerHTML = `<div class="bento-card">
        <div class="empty">
          <div class="empty-icon">📦</div>
          <h3>No orders yet</h3>
          <p class="muted">Your handmade MiniLikha orders will appear here once placed.</p>
          <a class="btn" href="../catalog/catalog.html">Shop handmade pieces</a>
        </div>
      </div>`;
      return;
    }

    panel.innerHTML = userOrders
      .map((o) => {
        const totalQty = (o.items || []).reduce((s, i) => s + Number(i.quantity || 1), 0);
        const badgeCls =
          o.status === "Delivered" ? "success" : o.status === "Cancelled" ? "sale" : "";
        const subtotal = Number(o.subtotal ?? 0);
        const discount = o.discount !== undefined ? Number(o.discount) : (subtotal > 1000 ? Number((subtotal * 0.1).toFixed(2)) : 0);
        const shipping =
          o.shipping_fee !== undefined
            ? Number(o.shipping_fee)
            : Math.max(0, Number((Number(o.total || 0) - (subtotal - discount)).toFixed(2)));

        return `<article class="order-card">
          <div class="order-card-head">
            <div>
              <span class="eyebrow">${esc(o.order_number)}</span>
              <h3>${formatDate(o.created_at)}</h3>
            </div>
            <span class="badge ${badgeCls}">${esc(o.status)}</span>
          </div>

          <div class="order-items-list">
            ${(o.items || [])
              .map(
                (i) => `<div class="order-item-line">
                  <img src="${safeUrl(i.product_image || "../assets/minilikha-logo.png")}" alt="${esc(i.product_name)}" />
                  <div>
                    <strong>${esc(i.product_name)}</strong>
                    <small>${esc(i.variant || "Default")} · Qty ${i.quantity}</small>
                  </div>
                  <strong>${money(Number(i.unit_price || 0) * Number(i.quantity || 1))}</strong>
                </div>`
              )
              .join("")}
          </div>

          <div class="order-breakdown">
            <div class="order-breakdown-row">
              <span>Subtotal</span>
              <strong>${money(subtotal)}</strong>
            </div>
            ${
              discount > 0
                ? `<div class="order-breakdown-row" style="color:var(--success)">
                    <span>10% Discount</span>
                    <strong style="color:var(--success)">−${money(discount)}</strong>
                  </div>`
                : ""
            }
            <div class="order-breakdown-row">
              <span>Shipping fee</span>
              <strong>${shipping === 0 ? "FREE" : money(shipping)}</strong>
            </div>
            <div class="order-breakdown-row order-breakdown-total">
              <span>Total</span>
              <strong>${money(o.total)}</strong>
            </div>
          </div>

          <div class="order-card-actions">
            <a class="btn secondary" href="../tracking/tracking.html?id=${encodeURIComponent(o.order_number)}">Track &amp; details</a>
            ${o.status === "Order Placed" ? `<button class="btn ghost" type="button" data-cancel-order="${esc(o.order_number)}">Cancel order</button>` : ""}
            <button class="btn ghost" type="button" data-reorder="${esc(o.order_number)}">Reorder</button>
          </div>
        </article>`;
      })
      .join("");
    return;
  }

  // Account Settings Bento Layout (matching reference photo layout)
  const latestOrder = userOrders[0] || null;
  const { first, last } = splitName(customer.customer_name);
  const addr = parseAddressFields(customer.customer_address);
  const initials = getInitials(customer.customer_name, customer.customer_email);
  const avatarSrc = safeUrl(getCustomerAvatar(customer));
  const prefs = readStorage(STORAGE_KEYS.prefs, {
    orderUpdates: true,
    studioNotes: true,
    smsReminders: false,
  });

  panel.innerHTML = `
    ${
      latestOrder
        ? `<div class="recent-order-strip">
            <div class="recent-order-left">
              <span class="recent-order-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/></svg>
              </span>
              <div>
                <span class="eyebrow" style="font-size:.7rem">Recent order · ${esc(latestOrder.order_number)}</span>
                <strong>${esc(latestOrder.status)} · ${money(latestOrder.total)}</strong>
              </div>
            </div>
            <a class="track-pill-btn" href="../tracking/tracking.html?id=${encodeURIComponent(latestOrder.order_number)}">● Track order</a>
          </div>`
        : ""
    }

    <form id="profile-form" class="profile-main">
      <!-- Row 1: Personal Information + Contact Details -->
      <div class="profile-cards-row">
        <section class="bento-card">
          <div class="bento-card-head">
            <h2>Personal information</h2>
            <p>How your photo and name appear across your account.</p>
          </div>
          <div class="avatar-upload-row">
            <span class="avatar-preview">
              ${avatarSrc ? `<img src="${avatarSrc}" alt="${esc(customer.customer_name || "Profile photo")}" />` : esc(initials)}
            </span>
            <div class="avatar-upload-meta">
              <div class="avatar-upload-actions">
                <button type="button" class="btn secondary" data-upload-avatar>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                  ${avatarSrc ? "Change photo" : "Upload photo"}
                </button>
                ${avatarSrc ? `<button type="button" class="btn ghost" data-remove-avatar>Remove</button>` : ""}
              </div>
              <small class="avatar-upload-hint">JPG, PNG, or WebP · Max 5 MB</small>
            </div>
          </div>
          <div class="form-grid">
            <div class="field">
              <label for="pf-first">First name</label>
              <input id="pf-first" name="firstName" value="${esc(first)}" required />
            </div>
            <div class="field">
              <label for="pf-last">Last name</label>
              <input id="pf-last" name="lastName" value="${esc(last)}" />
            </div>
            <div class="field full">
              <label for="pf-name">Full display name</label>
              <input id="pf-name" name="name" value="${esc(customer.customer_name || "")}" required />
            </div>
          </div>
        </section>

        <section class="bento-card">
          <div class="bento-card-head">
            <h2>Contact details</h2>
            <p>Used for order updates and delivery questions.</p>
          </div>
          <div class="form-grid">
            <div class="field full">
              <label for="pf-email">Email address</label>
              <div class="input-with-icon">
                <input id="pf-email" name="email" type="email" value="${esc(customer.customer_email || "")}" required />
                <span class="input-icon-right" aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>
                </span>
              </div>
            </div>
            <div class="field full">
              <label for="pf-phone">Phone number</label>
              <div class="input-with-icon">
                <input id="pf-phone" name="phone" value="${esc(customer.customer_number || "")}" inputmode="tel" placeholder="09XX XXX XXXX" required />
                <span class="input-icon-right" aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M22 16.92v3a2 2 0 0 1-2.18 2A19.86 19.86 0 0 1 3.08 5.18 2 2 0 0 1 5.06 3h3a2 2 0 0 1 2 1.72c.12.9.34 1.78.64 2.62a2 2 0 0 1-.45 2.11L9 10.7a16 16 0 0 0 4.3 4.3l1.25-1.25a2 2 0 0 1 2.11-.45c.84.3 1.72.52 2.62.64A2 2 0 0 1 22 16.92Z"/></svg>
                </span>
              </div>
            </div>
          </div>
        </section>
      </div>

      <!-- Row 2: Saved Delivery Address -->
      <section class="bento-card">
        <div class="bento-card-head">
          <h2>Saved delivery address</h2>
          <p>Your default address for handmade orders.</p>
        </div>
        <div class="addr-badge-row">
          <span class="addr-pin" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10Z"/><circle cx="12" cy="11" r="2"/></svg>
          </span>
          <div>
            <strong style="display:block;font-size:.9rem">Home · Default delivery</strong>
            <small class="muted">${esc(customer.customer_name || "")}</small>
          </div>
        </div>
        <div class="form-grid" style="margin-bottom:12px">
          <div class="field full">
            <label for="pf-address">Complete delivery address</label>
            <input id="pf-address" name="address" value="${esc(customer.customer_address || "")}" placeholder="Street, Barangay, City, Province, Postal Code" required />
          </div>
        </div>
        <div class="addr-row-3">
          <div class="field">
            <label for="pf-city">City</label>
            <input id="pf-city" name="city" value="${esc(addr.city)}" />
          </div>
          <div class="field">
            <label for="pf-province">Province</label>
            <input id="pf-province" name="province" value="${esc(addr.province)}" />
          </div>
          <div class="field">
            <label for="pf-postal">Postal code</label>
            <input id="pf-postal" name="postal" value="${esc(addr.postal)}" inputmode="numeric" />
          </div>
        </div>
      </section>

      <!-- Row 3: Communication Preferences + Password & Security -->
      <div class="profile-cards-row">
        <section class="bento-card">
          <div class="bento-card-head">
            <h2>Communication preferences</h2>
            <p>Choose the updates you would like to receive.</p>
          </div>
          <div class="pref-list">
            <div class="pref-row">
              <div>
                <strong>Order updates</strong>
                <small>Making, shipping, and pickup updates.</small>
              </div>
              <label class="switch">
                <input type="checkbox" name="prefOrderUpdates" ${prefs.orderUpdates ? "checked" : ""} />
                <span class="switch-slider"></span>
              </label>
            </div>
            <div class="pref-row">
              <div>
                <strong>Studio notes</strong>
                <small>New handmade drops and seasonal pieces.</small>
              </div>
              <label class="switch">
                <input type="checkbox" name="prefStudioNotes" ${prefs.studioNotes ? "checked" : ""} />
                <span class="switch-slider"></span>
              </label>
            </div>
            <div class="pref-row">
              <div>
                <strong>SMS reminders</strong>
                <small>Pickup and delivery reminders sent to your phone.</small>
              </div>
              <label class="switch">
                <input type="checkbox" name="prefSmsReminders" ${prefs.smsReminders ? "checked" : ""} />
                <span class="switch-slider"></span>
              </label>
            </div>
          </div>
        </section>

        <section class="bento-card">
          <div class="bento-card-head">
            <h2>Password &amp; security</h2>
            <p>Protect your account with a strong password.</p>
          </div>
          <div class="form-grid">
            <div class="field full">
              <label for="new-pass">New password</label>
              <div class="input-with-icon">
                <input id="new-pass" type="password" minlength="8" placeholder="At least 8 characters" autocomplete="new-password" />
                <button type="button" class="input-icon-right" data-toggle-pass="new-pass" aria-label="Show password">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
                </button>
              </div>
            </div>
            <div class="field full">
              <label for="confirm-pass">Confirm new password</label>
              <div class="input-with-icon">
                <input id="confirm-pass" type="password" minlength="8" placeholder="Re-enter new password" autocomplete="new-password" />
                <button type="button" class="input-icon-right" data-toggle-pass="confirm-pass" aria-label="Show confirm password">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
                </button>
              </div>
            </div>
            <div class="full">
              <p id="pass-error" class="error-text" style="margin:0 0 8px"></p>
              <button class="btn secondary" type="button" id="save-pass-btn" style="min-height:40px;font-size:.86rem">Update password</button>
            </div>
          </div>
        </section>
      </div>

      <!-- Bottom Action Bar -->
      <div class="profile-action-bar">
        <span class="muted" style="font-size:.84rem" id="profile-status">Changes apply to future orders and account messages.</span>
        <div class="profile-action-buttons">
          <button class="btn secondary" type="button" id="cancel-profile-btn">Cancel</button>
          <button class="btn" type="submit" id="save-profile-btn">✓ Save changes</button>
        </div>
      </div>
    </form>`;

  // Keep First + Last name synced with Display Name
  const firstInput = $("#pf-first");
  const lastInput = $("#pf-last");
  const nameInput = $("#pf-name");
  const syncDisplay = () => {
    nameInput.value = [firstInput.value.trim(), lastInput.value.trim()].filter(Boolean).join(" ");
  };
  firstInput.addEventListener("input", syncDisplay);
  lastInput.addEventListener("input", syncDisplay);

  $("#profile-form").addEventListener("submit", handleSaveProfile);
  $("#cancel-profile-btn").addEventListener("click", () => renderTabPanel());
  $("#save-pass-btn").addEventListener("click", handleUpdatePassword);
  panel.querySelectorAll("[data-toggle-pass]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = document.getElementById(btn.dataset.togglePass);
      if (target) target.type = target.type === "password" ? "text" : "password";
    });
  });
}

/* ----------------------------------------------------- Actions */

async function handleSaveProfile(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const values = Object.fromEntries(new FormData(form));
  const btn = $("#save-profile-btn");
  btn.disabled = true;
  btn.textContent = "Saving...";

  try {
    const fullName = String(values.name || `${values.firstName || ""} ${values.lastName || ""}`).trim();
    const updates = {
      customer_name: fullName,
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

    writeStorage(STORAGE_KEYS.prefs, {
      orderUpdates: Boolean(form.querySelector('[name="prefOrderUpdates"]')?.checked),
      studioNotes: Boolean(form.querySelector('[name="prefStudioNotes"]')?.checked),
      smsReminders: Boolean(form.querySelector('[name="prefSmsReminders"]')?.checked),
    });

    toast("Profile saved", "Your contact and delivery details are up to date.");
    const status = $("#profile-status");
    if (status) status.textContent = "All changes saved to your account.";
    render();
  } catch (err) {
    toast("Could not save profile", err?.message || "Please try again.");
  } finally {
    btn.disabled = false;
    btn.textContent = "✓ Save changes";
  }
}

async function handleUpdatePassword() {
  const newPass = $("#new-pass")?.value || "";
  const confirmPass = $("#confirm-pass")?.value || "";
  const errEl = $("#pass-error");
  errEl.textContent = "";

  const rules = [
    [newPass.length >= 8, "Min 8 characters"],
    [/[A-Z]/.test(newPass), "1 uppercase letter (A–Z)"],
    [/[a-z]/.test(newPass), "1 lowercase letter (a–z)"],
    [/[0-9]/.test(newPass), "1 number (0–9)"],
    [/[!@#$%^&*._-]/.test(newPass), "1 special character (!@#$%^&*._-)"],
  ];
  const unmet = rules.filter(([ok]) => !ok).map(([, label]) => label);
  if (unmet.length) {
    errEl.textContent = `Password must include: ${unmet.join(", ")}.`;
    return;
  }
  if (newPass !== confirmPass) {
    errEl.textContent = "Passwords do not match.";
    return;
  }

  const btn = $("#save-pass-btn");
  btn.disabled = true;
  btn.textContent = "Updating...";

  const { error: authErr } = await supabase.auth.updateUser({ password: newPass });
  if (authErr) {
    console.warn("Supabase Auth password update warning:", authErr.message);
  }

  const { error } = await supabase
    .from("customer_management")
    .update({ customer_password: newPass })
    .eq("customer_id", customer.customer_id);

  btn.disabled = false;
  btn.textContent = "Update password";

  if (error) {
    errEl.textContent = error.message || "Could not update password.";
    return;
  }

  $("#new-pass").value = "";
  $("#confirm-pass").value = "";
  toast("Password updated", "Your new password is now active.");
}

async function cancelCustomerOrder(orderNumber) {
  const target = userOrders.find((o) => o.order_number === orderNumber);
  if (!target || target.status !== "Order Placed") return;
  if (!confirm(`Cancel order ${orderNumber}? Reserved stock will be returned to the shop.`)) return;

  try {
    if (target.transaction_id) {
      await supabase
        .from("transactions")
        .update({ order_status: "Cancelled" })
        .eq("transaction_id", target.transaction_id);
    }
    for (const item of target.items || []) {
      const { data: rows } = await supabase
        .from("finished_goods")
        .select("id, variation_name, variation_quantity")
        .eq("product_id", Number(item.product_id));
      if (rows?.length) {
        const match =
          rows.find(
            (fg) =>
              String(fg.variation_name || "").toLowerCase() ===
              String(item.variant || "").toLowerCase()
          ) || rows[0];
        await supabase
          .from("finished_goods")
          .update({ variation_quantity: (Number(match.variation_quantity) || 0) + Number(item.quantity || 1) })
          .eq("id", match.id);
      }
    }
  } catch (err) {
    console.warn("Cancel sync warning:", err?.message || err);
  }

  toast("Order cancelled", `${orderNumber} has been cancelled.`);
  await loadProfileData();
}

function reorderCustomerOrder(orderNumber) {
  const target = userOrders.find((o) => o.order_number === orderNumber);
  if (!target?.items?.length) return;

  const cart = readStorage(STORAGE_KEYS.cart, []);
  for (const item of target.items) {
    const pid = String(item.product_id);
    const variant = item.variant || "Default";
    const qty = Number(item.quantity) || 1;
    const existing = cart.find((c) => String(c.productId) === pid && (c.variant || "Default") === variant);
    if (existing) existing.qty = (Number(existing.qty) || 1) + qty;
    else cart.push({ productId: pid, variant, qty, selected: true });
  }
  writeStorage(STORAGE_KEYS.cart, cart);
  updateHeaderCounts();
  toast("Added to your bag", "Items from this order were added back to your bag.");
  if (typeof window.openCart === "function") window.openCart();
}

function bindEvents() {
  const fileInput = $("#avatar-file-input");
  if (fileInput) {
    fileInput.onchange = async () => {
      const file = fileInput.files?.[0];
      fileInput.value = "";
      if (file) await handleAvatarUpload(file);
    };
  }

  $("#profile-root").onclick = async (e) => {
    if (e.target.closest("[data-upload-avatar]")) {
      $("#avatar-file-input")?.click();
      return;
    }
    if (e.target.closest("[data-remove-avatar]")) {
      return handleAvatarRemove();
    }

    const tabBtn = e.target.closest("[data-tab]");
    if (tabBtn) {
      activeTab = tabBtn.dataset.tab;
      history.replaceState({}, "", `?tab=${encodeURIComponent(activeTab)}`);
      render();
      return;
    }
    const cancelBtn = e.target.closest("[data-cancel-order]");
    if (cancelBtn) return cancelCustomerOrder(cancelBtn.dataset.cancelOrder);

    const reorderBtn = e.target.closest("[data-reorder]");
    if (reorderBtn) return reorderCustomerOrder(reorderBtn.dataset.reorder);

    if (e.target.closest("[data-logout]")) {
      if (customer?.customer_id) {
        try {
          const currentBag = localStorage.getItem(STORAGE_KEYS.cart) || "[]";
          localStorage.setItem(`minilikha_cart_u_${customer.customer_id}`, currentBag);
        } catch {}
      }
      await supabase.auth.signOut().catch(() => {});
      localStorage.removeItem(STORAGE_KEYS.session);
      localStorage.setItem(STORAGE_KEYS.cart, "[]");
      localStorage.removeItem("minilikha_checkout_items");
      toast("Signed out", "See you again soon!");
      setTimeout(() => location.replace("../index.html"), 500);
    }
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
