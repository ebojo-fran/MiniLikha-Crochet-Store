/**
 * MiniLikha — Order Tracking & Order History Page (connected to Supabase)
 */

import { supabase } from "../supabaseClient.js";

const STATUS_STEPS = [
  "Order Placed",
  "Confirmed",
  "Preparing",
  "Shipped",
  "Out for Delivery",
  "Delivered",
];

const STORAGE_KEYS = {
  session: "minilikha_customer_session",
  cart: "minilikha_cart",
  orders: "minilikha_orders",
};

let user = null;
let myOrders = [];
let trackedOrder = null;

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

/* ----------------------------------------------------- Supabase Queries */

async function enrichTransactions(txnRows) {
  if (!Array.isArray(txnRows) || !txnRows.length) return [];

  const txnIds = txnRows.map((t) => t.transaction_id);
  const custIds = Array.from(new Set(txnRows.map((t) => t.customer_id).filter(Boolean)));

  const [detailsRes, productsRes, finishedRes, customersRes] = await Promise.all([
    supabase.from("transaction_details").select("*").in("transaction_id", txnIds),
    supabase.from("product_management").select("product_id, product_name, product_image"),
    supabase.from("finished_goods").select("product_id, variation_name, variation_image"),
    custIds.length
      ? supabase
          .from("customer_management")
          .select("customer_id, customer_name, customer_email, customer_number")
          .in("customer_id", custIds)
      : Promise.resolve({ data: [] }),
  ]);

  const productMap = new Map();
  for (const p of productsRes.data || []) productMap.set(String(p.product_id), p);

  const varImageMap = new Map();
  for (const fg of finishedRes.data || []) {
    if (fg.variation_image) {
      varImageMap.set(`${fg.product_id}:${String(fg.variation_name || "").toLowerCase()}`, fg.variation_image);
      if (!varImageMap.has(String(fg.product_id))) varImageMap.set(String(fg.product_id), fg.variation_image);
    }
  }

  const custMap = new Map();
  for (const c of customersRes.data || []) custMap.set(String(c.customer_id), c);

  const detailsByTxn = new Map();
  for (const d of detailsRes.data || []) {
    const key = String(d.transaction_id);
    const list = detailsByTxn.get(key) || [];
    const prod = productMap.get(String(d.product_id));
    const varImg =
      varImageMap.get(`${d.product_id}:${String(d.variation_name || "").toLowerCase()}`) ||
      prod?.product_image ||
      varImageMap.get(String(d.product_id)) ||
      "../assets/logo.png";

    list.push({
      detail_id: d.detail_id,
      product_id: d.product_id,
      product_name: prod?.product_name || `Piece #${d.product_id}`,
      variant: d.variation_name || "Default",
      unit_price: Number(d.unit_price || 0),
      quantity: Number(d.quantity || 1),
      product_image: varImg,
    });
    detailsByTxn.set(key, list);
  }

  return txnRows.map((t) => {
    const cust = custMap.get(String(t.customer_id)) || {};
    const items = detailsByTxn.get(String(t.transaction_id)) || [];
    const itemsSubtotal = items.reduce((s, i) => s + i.unit_price * i.quantity, 0);
    const total = Number(t.total_amount || itemsSubtotal || 0);
    const shippingFee = Math.max(0, total - itemsSubtotal);

    return {
      id: t.transaction_id,
      transaction_id: t.transaction_id,
      order_number: t.txn_code || String(t.transaction_id),
      customer_id: t.customer_id,
      customer_name: cust.customer_name || user?.customer_name || "MiniLikha Customer",
      customer_email: cust.customer_email || user?.customer_email || "",
      phone: cust.customer_number || user?.customer_number || "—",
      shipping_address: t.delivery_address || "",
      payment_method: t.payment_method || "Cash on Delivery",
      payment_status: t.payment_method === "Cash on Delivery" ? "Pending" : "For verification",
      status: t.order_status || "Order Placed",
      subtotal: itemsSubtotal,
      shipping_fee: shippingFee,
      discount: 0,
      total,
      created_at: t.created_at,
      items,
      history: [{ status: t.order_status || "Order Placed", created_at: t.created_at }],
    };
  });
}

async function fetchOrderByNumber(orderNumber) {
  const raw = String(orderNumber || "").trim();
  if (!raw) return null;

  // 1. Try matching by txn_code first (e.g. ML-261209-4821)
  try {
    const { data: byCode, error: codeErr } = await supabase
      .from("transactions")
      .select("*")
      .ilike("txn_code", raw)
      .maybeSingle();

    if (!codeErr && byCode) {
      const [enriched] = await enrichTransactions([byCode]);
      return enriched || null;
    }
  } catch {
    // continue to numeric lookup
  }

  // 2. Try matching by numeric transaction_id
  const cleanNum = raw.replace(/^#|^TXN-/i, "");
  const numericId = Number(cleanNum);
  if (!Number.isNaN(numericId) && Number.isFinite(numericId)) {
    try {
      const { data: txn, error } = await supabase
        .from("transactions")
        .select("*")
        .eq("transaction_id", numericId)
        .maybeSingle();

      if (!error && txn) {
        const [enriched] = await enrichTransactions([txn]);
        return enriched || null;
      }
    } catch {
      // fallback below
    }
  }

  const local = readStorage(STORAGE_KEYS.orders, []);
  return (
    local.find(
      (o) =>
        String(o.order_number || "").toLowerCase() === raw.toLowerCase() ||
        String(o.transaction_id || "").toLowerCase() === cleanNum.toLowerCase()
    ) || null
  );
}

async function fetchMyOrders() {
  if (!user?.customer_id) return [];

  try {
    const { data: txns, error } = await supabase
      .from("transactions")
      .select("*")
      .eq("customer_id", user.customer_id)
      .order("created_at", { ascending: false });

    if (!error && Array.isArray(txns)) {
      return await enrichTransactions(txns);
    }
  } catch {
    // fallback below
  }

  return readStorage(STORAGE_KEYS.orders, []).filter(
    (o) => String(o.customer_id || "") === String(user.customer_id)
  );
}

/* ----------------------------------------------------- Rendering */

function badgeClass(status) {
  if (status === "Delivered") return "success";
  if (status === "Cancelled") return "sale";
  if (status === "Preparing" || status === "Out for Delivery") return "warning";
  return "";
}

function renderTrackedOrder(order, searchedNumber = "") {
  const root = $("#tracked-order-root");

  if (!order) {
    if (!searchedNumber) {
      root.innerHTML = "";
      return;
    }
    root.innerHTML = `<div class="empty" style="margin-bottom:28px">
      <div class="empty-icon">🔍</div>
      <h2>Order "${esc(searchedNumber)}" not found</h2>
      <p class="muted">Double-check your MiniLikha order number (e.g. ML-261209-4821) and try again.</p>
    </div>`;
    return;
  }

  const currentIdx = STATUS_STEPS.indexOf(order.status);
  const isCancelled = order.status === "Cancelled";
  const isOwner =
    user &&
    String(order.customer_email || "").toLowerCase() ===
      String(user.customer_email || "").toLowerCase();

  root.innerHTML = `
    <div class="tracked-header">
      <div>
        <span class="eyebrow">Order ${esc(order.order_number)}</span>
        <h2 class="section-title">${esc(order.status)}</h2>
        <p class="muted" style="margin:4px 0 0">Placed ${formatDate(order.created_at)}</p>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <span class="badge ${badgeClass(order.status)}">${esc(order.status)}</span>
        <span class="badge">${esc(order.payment_status || "Pending")}</span>
      </div>
    </div>

    <section class="card panel">
      ${
        isCancelled
          ? `<p class="muted" style="margin:0">This order was cancelled. Any reserved handmade stock has been returned to the shop.</p>`
          : `<div class="timeline">
              ${STATUS_STEPS.map((step, idx) => {
                const hist = (order.history || []).find((h) => h.status === step);
                const cls = idx < currentIdx ? "done" : idx === currentIdx ? "current" : "";
                return `<div class="timeline-step ${cls}">
                  <span class="timeline-dot">${idx < currentIdx ? "✓" : idx + 1}</span>
                  <div>
                    <strong>${esc(step)}</strong>
                    <small class="muted">${hist ? formatDate(hist.created_at) : "Waiting"}</small>
                  </div>
                </div>`;
              }).join("")}
            </div>`
      }
    </section>

    <div class="track-detail-grid">
      <section class="card panel" style="margin-bottom:0">
        <h2>Order summary</h2>
        ${(order.items || [])
          .map(
            (item) => `<article class="order-item-row">
              <img src="${safeUrl(item.product_image || "../assets/logo.png")}" alt="${esc(item.product_name)}" />
              <div>
                <h3>${esc(item.product_name)}</h3>
                <p class="muted" style="margin:0;font-size:.86rem">${esc(item.variant || "Default")} · Qty ${item.quantity}</p>
              </div>
              <strong>${money(Number(item.unit_price || 0) * Number(item.quantity || 1))}</strong>
            </article>`
          )
          .join("")}
      </section>

      <aside class="card panel" style="margin-bottom:0">
        <h2>Delivery &amp; payment</h2>
        <p><strong>Recipient:</strong> ${esc(order.customer_name)}</p>
        <p><strong>Address:</strong> ${esc(order.shipping_address)}</p>
        <p><strong>Phone:</strong> ${esc(order.phone)}</p>
        <p><strong>Payment:</strong> ${esc(order.payment_method)} (${esc(order.payment_status || "Pending")})</p>
        <p><strong>Courier:</strong> ${esc(order.courier || "To be assigned")}</p>
        <p><strong>Tracking no.:</strong> ${esc(order.tracking_number || "To be assigned")}</p>
        <p><strong>Estimated delivery:</strong> ${order.estimated_delivery ? formatDate(order.estimated_delivery) : "We'll update this soon"}</p>
        <div class="summary-row"><span>Subtotal</span><strong>${money(order.subtotal)}</strong></div>
        <div class="summary-row"><span>Shipping</span><strong>${money(order.shipping_fee)}</strong></div>
        ${Number(order.discount) ? `<div class="summary-row"><span>Discount</span><strong>−${money(order.discount)}</strong></div>` : ""}
        <div class="summary-row summary-total"><span>Total</span><strong>${money(order.total)}</strong></div>

        <div class="order-card-actions">
          ${
            isOwner && order.status === "Order Placed"
              ? `<button class="btn ghost" type="button" data-cancel-order="${esc(order.order_number)}">Cancel order</button>`
              : ""
          }
          <button class="btn secondary" type="button" data-reorder="${esc(order.order_number)}">Reorder items</button>
        </div>
      </aside>
    </div>`;
}

function renderMyOrders() {
  const root = $("#my-orders-root");

  if (!user) {
    root.innerHTML = `<div class="empty">
      <div class="empty-icon">📦</div>
      <h3>Log in to view your order history</h3>
      <p class="muted">You can still track any order above using its order number, or sign in to view all your MiniLikha orders.</p>
      <a class="btn" href="../login/login.html?next=tracking/tracking.html">Log in</a>
    </div>`;
    return;
  }

  if (!myOrders.length) {
    root.innerHTML = `<div class="empty">
      <div class="empty-icon">♡</div>
      <h3>No orders yet</h3>
      <p class="muted">Your future handmade treasures will appear here once you place an order.</p>
      <a class="btn" href="../catalog/catalog.html">Browse handmade pieces</a>
    </div>`;
    return;
  }

  root.innerHTML = myOrders
    .map(
      (o) => `<article class="card order-card">
        <div class="order-card-head">
          <div>
            <span class="eyebrow">${esc(o.order_number)}</span>
            <h3 style="margin:4px 0 0">${formatDate(o.created_at)}</h3>
          </div>
          <span class="badge ${badgeClass(o.status)}">${esc(o.status)}</span>
        </div>
        <div class="order-items-mini">
          ${(o.items || [])
            .map(
              (i) =>
                `<img src="${safeUrl(i.product_image || "../assets/logo.png")}" alt="${esc(i.product_name)}" title="${esc(i.product_name)}" />`
            )
            .join("")}
        </div>
        <div class="summary-row">
          <span class="muted">${(o.items || []).reduce((s, i) => s + Number(i.quantity || 1), 0)} items · ${esc(o.payment_method)}</span>
          <strong>${money(o.total)}</strong>
        </div>
        <div class="order-card-actions">
          <a class="btn secondary" href="tracking.html?id=${encodeURIComponent(o.order_number)}">Track &amp; details</a>
          ${o.status === "Order Placed" ? `<button class="btn ghost" type="button" data-cancel-order="${esc(o.order_number)}">Cancel order</button>` : ""}
          <button class="btn ghost" type="button" data-reorder="${esc(o.order_number)}">Reorder</button>
        </div>
      </article>`
    )
    .join("");
}

/* ----------------------------------------------------- Actions */

async function cancelOrder(orderNumber) {
  const target =
    (trackedOrder && trackedOrder.order_number === orderNumber ? trackedOrder : null) ||
    myOrders.find((o) => o.order_number === orderNumber);
  if (!target || target.status !== "Order Placed") return;
  if (!confirm(`Cancel order ${orderNumber}? Reserved stock will be returned to the shop.`)) return;

  try {
    if (target.transaction_id || target.id) {
      await supabase
        .from("transactions")
        .update({ order_status: "Cancelled" })
        .eq("transaction_id", target.transaction_id || target.id);
    }

    // Restore finished_goods stock in Supabase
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
    console.warn("Supabase cancel sync warning:", err?.message || err);
  }

  // Update local fallback mirror as well
  const local = readStorage(STORAGE_KEYS.orders, []);
  const localOrder = local.find((o) => o.order_number === orderNumber);
  if (localOrder) {
    localOrder.status = "Cancelled";
    writeStorage(STORAGE_KEYS.orders, local);
  }

  toast("Order cancelled", `${orderNumber} has been cancelled.`);
  await loadPage(orderNumber);
}

async function reorderItems(orderNumber) {
  const target =
    (trackedOrder && trackedOrder.order_number === orderNumber ? trackedOrder : null) ||
    myOrders.find((o) => o.order_number === orderNumber);
  if (!target?.items?.length) return;

  const cart = readStorage(STORAGE_KEYS.cart, []);
  for (const item of target.items) {
    const pid = String(item.product_id);
    const variant = item.variant || "Default";
    const qty = Number(item.quantity) || 1;
    const existing = cart.find((c) => String(c.productId) === pid && (c.variant || "Default") === variant);
    if (existing) existing.qty = (Number(existing.qty) || 1) + qty;
    else cart.push({ productId: pid, variant, qty });

    if (user) {
      await supabase
        .from("cart_items")
        .upsert(
          {
            user_id: user.id,
            product_id: Number(pid),
            variant,
            quantity: existing ? existing.qty : qty,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,product_id,variant" }
        )
        .then(() => {})
        .catch(() => {});
    }
  }

  writeStorage(STORAGE_KEYS.cart, cart);
  updateCartBadge();
  toast("Added to your bag", "Items from this order were added back to your bag.");
  if (typeof window.openCart === "function") window.openCart();
}

/* ----------------------------------------------------- Shell & Init */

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

function updateCartBadge() {
  const cart = readStorage(STORAGE_KEYS.cart, []);
  const count = cart.reduce((sum, i) => sum + (Number(i.qty) || 1), 0);
  const badge = $("#cart-count");
  if (badge) {
    badge.textContent = count;
    badge.hidden = !count;
  }
}

async function loadPage(explicitId = "") {
  const storedCustomer = readStorage(STORAGE_KEYS.session, null);
  user = storedCustomer?.customer_id ? storedCustomer : null;

  const loggedIn = Boolean(user);
  const acc = $("#account-link");
  const mob = $("#mobile-account");
  if (acc) {
    acc.href = loggedIn ? "../profile/profile.html" : "../login/login.html?next=tracking/tracking.html";
    acc.setAttribute("aria-label", loggedIn ? "My account" : "Log in");
  }
  if (mob) {
    mob.href = loggedIn ? "../profile/profile.html" : "../login/login.html?next=tracking/tracking.html";
    if (mob.lastChild) mob.lastChild.textContent = loggedIn ? "Profile" : "Login";
  }

  updateCartBadge();

  myOrders = await fetchMyOrders();
  renderMyOrders();

  const params = new URLSearchParams(location.search);
  const queryId = explicitId || params.get("id") || "";
  if (queryId) {
    $("#track-input").value = queryId;
    trackedOrder = await fetchOrderByNumber(queryId);
    renderTrackedOrder(trackedOrder, queryId);
  } else if (myOrders.length) {
    trackedOrder = myOrders[0];
    renderTrackedOrder(trackedOrder, "");
  } else {
    renderTrackedOrder(null, "");
  }
}

$("#track-search-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = $("#track-input").value.trim();
  if (!id) return;
  history.replaceState({}, "", `?id=${encodeURIComponent(id)}`);
  trackedOrder = await fetchOrderByNumber(id);
  renderTrackedOrder(trackedOrder, id);
});

document.addEventListener("click", (e) => {
  if (e.target.closest("[data-open-cart]") && typeof window.openCart === "function") {
    window.openCart();
    return;
  }
  const cancelBtn = e.target.closest("[data-cancel-order]");
  if (cancelBtn) return cancelOrder(cancelBtn.dataset.cancelOrder);

  const reorderBtn = e.target.closest("[data-reorder]");
  if (reorderBtn) return reorderItems(reorderBtn.dataset.reorder);
});

loadPage();
