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

function parseShippingMeta(addressText) {
  const raw = String(addressText || "");
  const courierMatch = raw.match(/\|\s*Courier:\s*([^|(]+?)(?:\s*\(([^)]+)\))?(?=\s*\||$)/i);
  const trackingMatch = raw.match(/\|\s*Tracking:\s*([A-Z0-9-]+)/i);
  const isPickup = /^Store Pickup/i.test(raw);

  const courier = isPickup
    ? "Store Pickup"
    : courierMatch?.[1]?.trim() || "";
  const eta = isPickup
    ? (raw.match(/\(([^)]+)\)/)?.[1] || "Ready in 1–2 days")
    : courierMatch?.[2]?.trim() || "";
  const trackingNumber = trackingMatch?.[1]?.trim() || "";

  let trackingUrl = "";
  const cLower = courier.toLowerCase();
  if (trackingNumber) {
    const tn = encodeURIComponent(trackingNumber);
    if (cLower.includes("spx")) trackingUrl = `https://spx.ph/track?tracking_number=${tn}`;
    else if (cLower.includes("j&t") || cLower.includes("jnt")) trackingUrl = `https://www.jtexpress.ph/trajectoryQuery?waybillNo=${tn}`;
    else if (cLower.includes("lbc")) trackingUrl = `https://www.lbcexpress.com/track/?tracking_no=${tn}`;
  }

  const cleanAddress = raw
    .replace(/\s*\|\s*Courier:[^|]*/i, "")
    .replace(/\s*\|\s*Tracking:[^|]*/i, "")
    .trim();

  return { courier, eta, trackingNumber, trackingUrl, cleanAddress };
}

  return txnRows.map((t) => {
    const cust = custMap.get(String(t.customer_id)) || {};
    const items = detailsByTxn.get(String(t.transaction_id)) || [];
    const itemsSubtotal = items.reduce((s, i) => s + i.unit_price * i.quantity, 0);
    const total = Number(t.total_amount || itemsSubtotal || 0);
    const shippingFee = Math.max(0, total - itemsSubtotal);
    const shipMeta = parseShippingMeta(t.delivery_address);

    return {
      id: t.transaction_id,
      transaction_id: t.transaction_id,
      order_number: t.txn_code || String(t.transaction_id),
      customer_id: t.customer_id,
      customer_name: cust.customer_name || user?.customer_name || "MiniLikha Customer",
      customer_email: cust.customer_email || user?.customer_email || "",
      phone: cust.customer_number || user?.customer_number || "—",
      shipping_address: shipMeta.cleanAddress || t.delivery_address || "",
      courier: shipMeta.courier,
      eta: shipMeta.eta,
      tracking_number: shipMeta.trackingNumber,
      tracking_url: shipMeta.trackingUrl,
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

function buildLogisticsEvents(order) {
  const baseDate = order.created_at ? new Date(order.created_at) : new Date();
  const addHours = (hrs) => new Date(baseDate.getTime() + hrs * 3600_000).toISOString();
  const courier = order.courier || "MiniLikha Courier";
  const isPickup = courier === "Store Pickup";
  const destShort = String(order.shipping_address || "your delivery address")
    .split(",")
    .slice(1, 4)
    .map((s) => s.trim())
    .filter(Boolean)
    .join(", ") || "Bacolod City";

  const statusIdx = STATUS_STEPS.indexOf(order.status);
  const events = [];

  // 0. Order Placed
  events.push({
    title: `[MiniLikha Studio, Bacolod City] Order placed and received. Preparing order record.`,
    time: addHours(0),
  });

  if (order.status === "Cancelled") {
    events.push({
      title: `[MiniLikha Studio, Bacolod City] Order cancelled. Reserved handmade stock has been returned to the shop.`,
      time: addHours(0.2),
    });
    return events.reverse();
  }

  // 1. Confirmed
  if (statusIdx >= 1) {
    events.push({
      title: `[MiniLikha Studio, Bacolod City] Order confirmed by MiniLikha studio. Yarn & materials allocated.`,
      time: addHours(2),
    });
  }

  // 2. Preparing
  if (statusIdx >= 2) {
    events.push({
      title: `[MiniLikha Studio, Bacolod City] Handmade piece is being crafted, quality-checked, and packed with care.`,
      time: addHours(12),
    });
  }

  // 3. Shipped / In transit
  if (statusIdx >= 3) {
    if (isPickup) {
      events.push({
        title: `[MiniLikha Studio, Bacolod City] Order is packed and ready for store pickup.`,
        time: addHours(24),
      });
    } else {
      events.push({
        title: `[Bacolod City] Parcel handed over to ${courier} and dispatched from Bacolod origin hub.`,
        time: addHours(24),
      });
      events.push({
        title: `[${courier} Hub] In transit to ${destShort}.`,
        time: addHours(36),
      });
    }
  }

  // 4. Out for Delivery
  if (statusIdx >= 4) {
    events.push({
      title: isPickup
        ? `[MiniLikha Studio, Bacolod City] Awaiting customer pickup. Present Order No. ${order.order_number}.`
        : `[${destShort}] Out for delivery via ${courier}. Rider will contact ${order.phone || "your number"} upon arrival.`,
      time: addHours(54),
    });
  }

  // 5. Delivered
  if (statusIdx >= 5) {
    events.push({
      title: isPickup
        ? `[MiniLikha Studio, Bacolod City] Order picked up by ${order.customer_name}. Thank you for choosing handmade!`
        : `[${destShort}] Delivered and received by ${order.customer_name}. Thank you for choosing handmade!`,
      time: addHours(60),
    });
  }

  return events.reverse(); // Newest event at the top (just like reference)
}

function getStatusBannerText(order) {
  const courier = order.courier || "MiniLikha";
  const eta = order.eta || "2–5 business days";
  if (order.status === "Cancelled") {
    return `This order has been cancelled. If you believe this was a mistake or need assistance, please <a href="../about/about.html#contact">contact customer service</a>.`;
  }
  if (order.status === "Delivered") {
    return `Your handmade MiniLikha order has been delivered! If you have any feedback or concerns with your parcel, please <a href="../about/about.html#contact">contact customer service</a>.`;
  }
  if (courier === "Store Pickup") {
    return `Your order is scheduled for <strong>Store Pickup</strong> at our Bacolod City studio (${esc(eta)}). We will notify you as soon as it is ready. Questions? <a href="../about/about.html#contact">Contact customer service</a>.`;
  }
  if (order.status === "Shipped" || order.status === "Out for Delivery") {
    return `Your package has left our Bacolod studio via <strong>${esc(courier)}</strong> and is on its way to your delivery address. It is expected to arrive within <strong>${esc(eta)}</strong>. If you have any questions, please <a href="../about/about.html#contact">contact customer service</a>.`;
  }
  return `We have received your order and our Bacolod studio is preparing your handmade piece(s). Once handed over to <strong>${esc(courier)}</strong>, estimated delivery is <strong>${esc(eta)}</strong>. Need help? <a href="../about/about.html#contact">Contact customer service</a>.`;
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
      <p class="muted">Double-check your MiniLikha order number (e.g. ML-261212-4821) and try again.</p>
    </div>`;
    return;
  }

  const isCancelled = order.status === "Cancelled";
  const isOwner =
    user &&
    String(order.customer_email || "").toLowerCase() ===
      String(user.customer_email || "").toLowerCase();

  const displayStatus = order.status === "Shipped" ? "In transit" : order.status;
  const statusTitleCls = isCancelled
    ? "is-cancelled"
    : order.status === "Order Placed"
    ? "is-pending"
    : "";

  const firstImg = order.items?.[0]?.product_image || "../assets/logo.png";
  const shortDestination =
    String(order.shipping_address || "")
      .split(",")
      .slice(1, 4)
      .map((s) => s.trim())
      .filter(Boolean)
      .join(", ") || order.shipping_address || "Bacolod City";

  const feedEvents = buildLogisticsEvents(order);

  root.innerHTML = `
    <section class="card logistics-card">
      <div class="logistics-top">
        <h2 class="logistics-status-title ${statusTitleCls}">${esc(displayStatus)}</h2>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <span class="badge ${badgeClass(order.status)}">${esc(order.status)}</span>
          <span class="badge">${esc(order.payment_status || "Pending")}</span>
        </div>
      </div>

      <!-- Row 1: Courier & Waybill / Reference -->
      <div class="logistics-meta-row">
        <div class="logistics-meta-left">
          <img class="logistics-thumb" src="${safeUrl(firstImg)}" alt="Order preview" />
          <div>
            <span class="logistics-courier-name">${esc(order.courier || "MiniLikha Logistics")}</span>${
              order.tracking_number ? `: <strong>${esc(order.tracking_number)}</strong>` : ""
            }
          </div>
        </div>
        ${
          order.tracking_number
            ? `<button type="button" class="logistics-copy-btn" data-copy-tracking="${esc(order.tracking_number)}">Copy</button>`
            : ""
        }
      </div>

      <!-- Row 2: Order No. & Destination with View More -->
      <div class="logistics-meta-row">
        <div class="logistics-meta-left">
          <span class="logistics-truck-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 17h4V5H2v12h3"/><path d="M14 9h4l4 4v4h-3"/><circle cx="7.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/></svg>
          </span>
          <div>
            <div><strong>Order No.:</strong> ${esc(order.order_number)}</div>
            <div class="muted" style="font-size:.86rem">
              To: ${esc(shortDestination)}
              <button type="button" class="logistics-view-more" data-toggle-addr>View More ⌄</button>
            </div>
          </div>
        </div>
        <button type="button" class="logistics-copy-btn" data-copy-tracking="${esc(order.order_number)}">Copy</button>
      </div>

      <!-- Expandable Full Address Details -->
      <div class="logistics-address-details" id="logistics-addr-details" hidden>
        <div><strong>Recipient:</strong> ${esc(order.customer_name)}</div>
        <div><strong>Phone:</strong> ${esc(order.phone)}</div>
        <div><strong>Full Address:</strong> ${esc(order.shipping_address)}</div>
        <div><strong>Payment:</strong> ${esc(order.payment_method)} (${esc(order.payment_status || "Pending")})</div>
      </div>

      <!-- Status Notice Banner -->
      <div class="logistics-banner">${getStatusBannerText(order)}</div>

      <!-- Vertical Live Activity Timeline -->
      <div class="logistics-feed">
        ${feedEvents
          .map(
            (ev, idx) => `<div class="feed-item ${idx === 0 ? "latest" : ""} ${isCancelled ? "is-cancelled" : ""}">
              <span class="feed-dot" aria-hidden="true"></span>
              <div>
                <p class="feed-title">${esc(ev.title)}</p>
                <div class="feed-time">${formatDate(ev.time)}</div>
                ${
                  idx === 0 && !isCancelled && order.status !== "Delivered"
                    ? `<div class="feed-support-tip">No updates? <a href="../about/about.html#contact">Contact logistics support.</a></div>`
                    : ""
                }
              </div>
            </div>`
          )
          .join("")}
      </div>
    </section>`;
}

function renderMyOrders() {
  const root = $("#my-orders-root");
  if (!root) return;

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

function getInitials(name, email) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return String(email || "ML").slice(0, 2).toUpperCase();
}

function renderAccountSidebar() {
  const shell = $("#tracking-shell");
  const sidebar = $("#tracking-sidebar");
  if (!shell || !sidebar) return;

  if (!user) {
    sidebar.hidden = true;
    shell.classList.remove("has-sidebar");
    return;
  }

  const initials = getInitials(user.customer_name, user.customer_email);
  let rawAvatar = user.profile_picture || "";
  if (!rawAvatar) {
    try {
      rawAvatar = localStorage.getItem(`minilikha_avatar_u_${user.customer_id}`) || "";
    } catch {
      rawAvatar = "";
    }
  }
  const avatarSrc = safeUrl(rawAvatar);
  const totalOrdersCount = Math.max(Number(user.total_orders) || 0, myOrders.length);
  const totalSpentAmt =
    Number(user.total_spent) ||
    myOrders.reduce((sum, o) => sum + Number(o.total || 0), 0);

  sidebar.hidden = false;
  shell.classList.add("has-sidebar");
  sidebar.className = "card profile-sidebar";
  sidebar.innerHTML = `
    <div class="profile-user-head">
      <span class="profile-avatar">
        ${avatarSrc ? `<img src="${avatarSrc}" alt="${esc(user.customer_name || "Profile photo")}" />` : esc(initials)}
      </span>
      <div class="profile-user-meta">
        <strong>${esc(user.customer_name || "MiniLikha Member")}</strong>
        <small>${esc(user.customer_email || "")}</small>
      </div>
    </div>

    <nav class="profile-menu" aria-label="Account navigation">
      <a href="../profile/profile.html">
        <span class="profile-menu-left">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>
          Account settings
        </span>
      </a>
      <a href="../profile/profile.html?tab=orders" class="active">
        <span class="profile-menu-left">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/></svg>
          Orders
        </span>
        <span>${myOrders.length}</span>
      </a>
    </nav>

    <div class="profile-stats-box">
      <span class="eyebrow">MiniLikha Activity</span>
      <div class="profile-stats-num">${totalOrdersCount} ${totalOrdersCount === 1 ? "order" : "orders"}</div>
      <small>Total spent: ${money(totalSpentAmt)}</small>
    </div>

    <button type="button" class="profile-signout" data-logout>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
      Sign out
    </button>`;
}

async function loadPage(explicitId = "") {
  const storedCustomer = readStorage(STORAGE_KEYS.session, null);
  user = storedCustomer?.customer_id ? storedCustomer : null;

  if (user?.customer_id) {
    try {
      const { data } = await supabase
        .from("customer_management")
        .select("*")
        .eq("customer_id", user.customer_id)
        .maybeSingle();
      if (data) {
        let localAvatar = "";
        try {
          localAvatar = localStorage.getItem(`minilikha_avatar_u_${user.customer_id}`) || "";
        } catch {}
        user = {
          ...user,
          ...data,
          profile_picture: data.profile_picture || data.avatar_url || user.profile_picture || localAvatar || "",
        };
        writeStorage(STORAGE_KEYS.session, user);
      }
    } catch {
      // keep cached session
    }
  }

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
  renderAccountSidebar();
  renderMyOrders();

  const params = new URLSearchParams(location.search);
  const queryId = explicitId || params.get("id") || "";
  if (queryId) {
    const trackInput = $("#track-input");
    if (trackInput) trackInput.value = queryId;
    trackedOrder = await fetchOrderByNumber(queryId);
    renderTrackedOrder(trackedOrder, queryId);
  } else if (myOrders.length) {
    trackedOrder = myOrders[0];
    renderTrackedOrder(trackedOrder, "");
  } else {
    renderTrackedOrder(null, "");
  }
}

$("#track-search-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = $("#track-input")?.value.trim();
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
  if (e.target.closest("[data-logout]")) {
    if (user?.customer_id) {
      try {
        const currentBag = localStorage.getItem(STORAGE_KEYS.cart) || "[]";
        localStorage.setItem(`minilikha_cart_u_${user.customer_id}`, currentBag);
      } catch {}
    }
    supabase.auth.signOut().catch(() => {});
    localStorage.removeItem(STORAGE_KEYS.session);
    localStorage.setItem(STORAGE_KEYS.cart, "[]");
    localStorage.removeItem("minilikha_checkout_items");
    toast("Signed out", "See you again soon!");
    setTimeout(() => location.replace("../index.html"), 500);
    return;
  }

  const cancelBtn = e.target.closest("[data-cancel-order]");
  if (cancelBtn) return cancelOrder(cancelBtn.dataset.cancelOrder);

  const reorderBtn = e.target.closest("[data-reorder]");
  if (reorderBtn) return reorderItems(reorderBtn.dataset.reorder);

  const copyBtn = e.target.closest("[data-copy-tracking]");
  if (copyBtn) {
    const code = copyBtn.dataset.copyTracking;
    navigator.clipboard?.writeText(code).catch(() => {});
    toast("Copied!", `${code} copied to clipboard.`);
    return;
  }

  const toggleAddr = e.target.closest("[data-toggle-addr]");
  if (toggleAddr) {
    const box = $("#logistics-addr-details");
    if (box) {
      box.hidden = !box.hidden;
      toggleAddr.textContent = box.hidden ? "View More ⌄" : "View Less ⌃";
    }
  }
});

loadPage();
