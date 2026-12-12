/**
 * MiniLikha — Checkout Page (connected to Supabase)
 */

import { supabase } from "../supabaseClient.js";

const STORAGE_KEYS = {
  session: "minilikha_customer_session",
  cart: "minilikha_cart",
  promo: "minilikha_promo",
  orders: "minilikha_orders",
};

const DEFAULT_SHIPPING = 85;

let user = null;
let profile = null;
let shippingFee = DEFAULT_SHIPPING;
let activePromo = null;
let cartItems = [];
let finishedGoodsRows = [];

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
  }, 3400);
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read payment proof image."));
    reader.readAsDataURL(file);
  });
}

/* ----------------------------------------------------- Supabase Data Loaders */

async function loadCheckoutData() {
  const storedCustomer = readStorage(STORAGE_KEYS.session, null);
  user = storedCustomer?.customer_id ? storedCustomer : null;

  updateAccountLinks();

  if (!user) {
    renderLoginRequired();
    return;
  }

  // Load live customer profile from customer_management
  try {
    const { data } = await supabase
      .from("customer_management")
      .select("customer_id, customer_name, customer_number, customer_email, customer_address")
      .eq("customer_id", user.customer_id)
      .maybeSingle();
    if (data) {
      user = { ...user, ...data };
      writeStorage(STORAGE_KEYS.session, user);
    }
    profile = user;
  } catch {
    profile = user;
  }

  // Load store shipping fee
  try {
    const { data } = await supabase
      .from("store_settings")
      .select("shipping_fee")
      .eq("id", 1)
      .maybeSingle();
    if (data?.shipping_fee !== undefined && data?.shipping_fee !== null) {
      shippingFee = Number(data.shipping_fee);
    }
  } catch {
    shippingFee = DEFAULT_SHIPPING;
  }

  // Load live catalog + finished_goods stock
  const [productsRes, finishedRes] = await Promise.all([
    supabase.from("product_management").select("*"),
    supabase.from("finished_goods").select("id,product_id,variation_name,variation_quantity,variation_image"),
  ]);

  finishedGoodsRows = finishedRes.data || [];

  const stockMap = new Map();
  const varImageMap = new Map();
  for (const fg of finishedGoodsRows) {
    const pid = String(fg.product_id);
    stockMap.set(pid, (stockMap.get(pid) || 0) + (Number(fg.variation_quantity) || 0));
    if (fg.variation_image && !varImageMap.has(pid)) varImageMap.set(pid, fg.variation_image);
  }

  const productMap = new Map();
  for (const row of productsRes.data || []) {
    const pid = String(row.product_id ?? row.id);
    productMap.set(pid, {
      id: pid,
      name: row.product_name || row.name || "Handmade Piece",
      price: Number(row.product_price ?? row.price ?? 0),
      salePrice: Number(row.sale_price ?? 0) || null,
      image: row.product_image || varImageMap.get(pid) || "../assets/logo.png",
      customizable: Boolean(row.customizable),
      stock: stockMap.has(pid) ? stockMap.get(pid) : Number(row.stock ?? 99),
    });
  }

  // Load cart from localStorage
  const rawCart = readStorage(STORAGE_KEYS.cart, []);

  cartItems = (Array.isArray(rawCart) ? rawCart : [])
    .map((item) => {
      const product = productMap.get(String(item.productId));
      if (!product) return null;
      return {
        productId: String(item.productId),
        variant: item.variant || "Default",
        qty: Math.max(1, Number(item.qty) || 1),
        product,
      };
    })
    .filter(Boolean);

  activePromo = readStorage(STORAGE_KEYS.promo, null);
  updateCartCount();

  if (!cartItems.length) {
    renderEmptyBag();
    return;
  }

  renderCheckoutForm();
}

function calcTotals() {
  const subtotal = cartItems.reduce(
    (sum, item) => sum + (item.product.salePrice || item.product.price) * item.qty,
    0
  );
  let discount = 0;
  if (activePromo && subtotal > 0) {
    discount =
      activePromo.discount_type === "percent"
        ? Math.round((subtotal * Number(activePromo.discount_value || 0)) / 100)
        : Math.min(subtotal, Number(activePromo.discount_value || 0));
  }
  const shipping = subtotal > 0 ? shippingFee : 0;
  const total = Math.max(0, subtotal - discount + shipping);
  return { subtotal, discount, shipping, total };
}

/* ----------------------------------------------------- Rendering */

function renderLoginRequired() {
  $("#checkout-root").innerHTML = `<div class="empty">
    <div class="empty-icon">🔒</div>
    <h2>Please log in to continue</h2>
    <p class="muted">Your bag is safe. Sign in to save your delivery details and place your order.</p>
    <a class="btn" href="../login/login.html?next=checkout/checkout.html">Log in to checkout</a>
  </div>`;
}

function renderEmptyBag() {
  $("#checkout-root").innerHTML = `<div class="empty">
    <div class="empty-icon">♡</div>
    <h2>Your bag is empty</h2>
    <p class="muted">Add something lovely from the catalog before checking out.</p>
    <a class="btn" href="../catalog/catalog.html">Browse handmade pieces</a>
  </div>`;
}

function renderCheckoutForm() {
  const addrParts = String(profile?.customer_address || "").split(",").map((s) => s.trim());
  const defaults = {
    name: profile?.customer_name || "",
    phone: profile?.customer_number || "",
    street: addrParts[0] || "",
    barangay: addrParts[1] || "",
    city: addrParts[2] || "Bacolod City",
    province: addrParts[3] || "Negros Occidental",
    postal: (addrParts[4] || "6100").replace(/\s*\(.*\)$/, ""),
    note: "",
  };

  const sum = calcTotals();

  $("#checkout-root").innerHTML = `
    <form id="checkout-form" class="checkout-layout">
      <div class="card checkout-panel">
        <h2>Delivery details</h2>
        <div class="form-grid">
          <div class="field full">
            <label for="co-name">Recipient name</label>
            <input id="co-name" name="name" value="${esc(defaults.name)}" required autocomplete="name" />
          </div>
          <div class="field">
            <label for="co-phone">Phone number</label>
            <input id="co-phone" name="phone" value="${esc(defaults.phone)}" required inputmode="tel" placeholder="09XX XXX XXXX" />
          </div>
          <div class="field">
            <label for="co-postal">Postal code</label>
            <input id="co-postal" name="postal" value="${esc(defaults.postal)}" required inputmode="numeric" />
          </div>
          <div class="field full">
            <label for="co-street">Street address</label>
            <input id="co-street" name="street" value="${esc(defaults.street)}" required placeholder="House/Unit, Street" />
          </div>
          <div class="field">
            <label for="co-barangay">Barangay</label>
            <input id="co-barangay" name="barangay" value="${esc(defaults.barangay)}" required />
          </div>
          <div class="field">
            <label for="co-city">City</label>
            <input id="co-city" name="city" value="${esc(defaults.city)}" required />
          </div>
          <div class="field full">
            <label for="co-province">Province</label>
            <input id="co-province" name="province" value="${esc(defaults.province)}" required />
          </div>
          <div class="field full">
            <label for="co-note">Order note / landmark</label>
            <textarea id="co-note" name="note" placeholder="Gift message, delivery landmark, or special request">${esc(defaults.note)}</textarea>
          </div>
        </div>

        <div class="section-divider">
          <h2>Payment method</h2>
          <label class="payment-option">
            <input type="radio" name="payment" value="Cash on Delivery" required checked />
            <span><strong>Cash on Delivery</strong><br /><small class="muted">Pay when your handmade order arrives</small></span>
          </label>
          <label class="payment-option">
            <input type="radio" name="payment" value="GCash" />
            <span><strong>GCash</strong><br /><small class="muted">Send payment and upload your screenshot proof</small></span>
          </label>
          <label class="payment-option">
            <input type="radio" name="payment" value="Bank Transfer" />
            <span><strong>Bank Transfer</strong><br /><small class="muted">Transfer via bank and upload your receipt</small></span>
          </label>

          <div class="proof-box" id="proof-box" hidden>
            <div class="field">
              <label for="proof-file">Upload payment proof (required for GCash / Bank Transfer)</label>
              <input type="file" id="proof-file" accept="image/*" />
            </div>
            <small>Accepted formats: JPG, PNG, WebP. Stored securely with your order.</small>
          </div>

          <p id="checkout-error" class="error-text" role="alert"></p>
        </div>
      </div>

      <aside class="card summary">
        <h2>Review order</h2>
        <div class="summary-items">
          ${cartItems
            .map((item) => {
              const unit = item.product.salePrice || item.product.price;
              return `<div class="summary-item">
                <div class="summary-item-left">
                  <img src="${safeUrl(item.product.image)}" alt="${esc(item.product.name)}" />
                  <div>
                    <strong>${esc(item.product.name)}</strong>
                    <div class="muted" style="font-size:.78rem">${esc(item.variant)} × ${item.qty}</div>
                  </div>
                </div>
                <strong>${money(unit * item.qty)}</strong>
              </div>`;
            })
            .join("")}
        </div>
        <div class="summary-row"><span>Subtotal</span><strong>${money(sum.subtotal)}</strong></div>
        <div class="summary-row"><span>Shipping</span><strong>${money(sum.shipping)}</strong></div>
        ${sum.discount ? `<div class="summary-row"><span>Discount (${esc(activePromo.code)})</span><strong>−${money(sum.discount)}</strong></div>` : ""}
        <div class="summary-row summary-total"><span>Total</span><strong>${money(sum.total)}</strong></div>
        <button class="btn" type="submit" id="place-order-btn">Place order</button>
        <p class="summary-note">By placing your order, you agree to our handmade lead times and policies.</p>
      </aside>
    </form>`;

  const form = $("#checkout-form");
  form.querySelectorAll('input[name="payment"]').forEach((radio) => {
    radio.addEventListener("change", () => {
      $("#proof-box").hidden = radio.value === "Cash on Delivery" && radio.checked;
    });
  });

  form.addEventListener("submit", handlePlaceOrder);
}

/* ----------------------------------------------------- Place Order in Supabase */

async function uploadPaymentProof(file, orderNumber) {
  if (!file) return "";
  try {
    const ext = (file.name.split(".").pop() || "png").toLowerCase();
    const path = `payment-proofs/${orderNumber}.${ext}`;
    const { error } = await supabase.storage
      .from("product-images")
      .upload(path, file, { upsert: true });
    if (!error) {
      const { data } = supabase.storage.from("product-images").getPublicUrl(path);
      if (data?.publicUrl) return data.publicUrl;
    }
  } catch {
    // fallback to data URL below
  }
  return await fileToDataUrl(file);
}

async function decrementFinishedGoodsStock(items) {
  for (const item of items) {
    const candidates = finishedGoodsRows.filter(
      (fg) => String(fg.product_id) === String(item.productId)
    );
    if (!candidates.length) continue;

    // Prefer exact variation match, else first variation row
    const target =
      candidates.find(
        (fg) => String(fg.variation_name || "").toLowerCase() === String(item.variant || "").toLowerCase()
      ) || candidates[0];

    const currentQty = Number(target.variation_quantity) || 0;
    const nextQty = Math.max(0, currentQty - item.qty);
    await supabase
      .from("finished_goods")
      .update({ variation_quantity: nextQty })
      .eq("id", target.id)
      .then(() => {})
      .catch(() => {});
  }
}

async function handlePlaceOrder(event) {
  event.preventDefault();
  const errorEl = $("#checkout-error");
  errorEl.textContent = "";

  const form = event.currentTarget;
  const values = Object.fromEntries(new FormData(form));
  const proofFile = $("#proof-file")?.files?.[0] || null;

  if (values.payment !== "Cash on Delivery" && !proofFile) {
    errorEl.textContent = "Please upload payment proof for GCash or Bank Transfer.";
    return;
  }

  for (const item of cartItems) {
    if (!item.product.customizable && item.product.stock < item.qty) {
      errorEl.textContent = `${item.product.name} only has ${item.product.stock} left in stock.`;
      return;
    }
  }

  const submitBtn = $("#place-order-btn");
  submitBtn.disabled = true;
  submitBtn.textContent = "Placing your order...";

  try {
    const sum = calcTotals();
    const shippingAddress = `${values.street}, ${values.barangay}, ${values.city}, ${values.province} ${values.postal}${values.note ? ` (Note: ${String(values.note).trim()})` : ""}`;
    const paymentStatus = values.payment === "Cash on Delivery" ? "Pending" : "For verification";

    const generateTxnCode = () => {
      const stamp = new Date().toISOString().slice(2, 10).replaceAll("-", "");
      const rand = Math.floor(1000 + Math.random() * 9000);
      return `ML-${stamp}-${rand}`;
    };

    const defaultForColumn = (colName) => {
      const c = String(colName || "").toLowerCase();
      if (/code|ref|number/.test(c)) return generateTxnCode();
      if (/total|amount|price|fee|cost|discount|qty|quantity/.test(c)) return 0;
      if (/date|time|at$/.test(c)) return new Date().toISOString();
      if (/status/.test(c)) return "Order Placed";
      return "";
    };

    // 1. Insert into Supabase `transactions` table
    const txnPayload = {
      txn_code: generateTxnCode(),
      customer_id: user.customer_id,
      delivery_address: shippingAddress,
      payment_method: values.payment,
      order_status: "Order Placed",
      total_amount: sum.total,
    };

    let txnRow = null;
    let txnErr = null;
    const activeTxnPayload = { ...txnPayload };

    for (let attempt = 0; attempt < 6; attempt++) {
      const res = await supabase
        .from("transactions")
        .insert(activeTxnPayload)
        .select("*")
        .single();

      if (!res.error) {
        txnRow = res.data;
        txnErr = null;
        break;
      }

      txnErr = res.error;
      const msg = String(txnErr.message || "");
      const notNullMatch = msg.match(/null value in column "([^"]+)"/i);
      if (notNullMatch) {
        activeTxnPayload[notNullMatch[1]] = defaultForColumn(notNullMatch[1]);
        continue;
      }
      if (/duplicate key.*txn_code/i.test(msg)) {
        activeTxnPayload.txn_code = generateTxnCode();
        continue;
      }
      break;
    }

    if (txnErr || !txnRow) {
      throw new Error(txnErr?.message || "Could not save transaction to Supabase.");
    }

    const transactionId = txnRow.transaction_id;
    const txnCode = txnRow.txn_code || activeTxnPayload.txn_code || String(transactionId);

    // Upload payment proof if provided (stored in storage bucket under transaction code)
    const paymentProofUrl = proofFile ? await uploadPaymentProof(proofFile, txnCode) : "";

    // 2. Insert line items into Supabase `transaction_details` table
    const detailsPayload = cartItems.map((i) => ({
      transaction_id: transactionId,
      product_id: Number(i.productId),
      variation_name: i.variant || "Default",
      unit_price: Number(i.product.salePrice || i.product.price || 0),
      quantity: Number(i.qty) || 1,
    }));

    const { error: detailsErr } = await supabase
      .from("transaction_details")
      .insert(detailsPayload);

    if (detailsErr) {
      // Clean up the parent transaction row so a retry doesn't leave an empty order
      await supabase
        .from("transactions")
        .delete()
        .eq("transaction_id", transactionId)
        .then(() => {})
        .catch(() => {});
      throw new Error(detailsErr.message || "Could not save transaction details to Supabase.");
    }

    // 3. Update live finished_goods inventory in Supabase
    await decrementFinishedGoodsStock(cartItems);

    // 4. Save address updates and increment order stats in customer_management
    try {
      const { data: currentCust } = await supabase
        .from("customer_management")
        .select("total_orders, total_spent")
        .eq("customer_id", user.customer_id)
        .maybeSingle();

      await supabase
        .from("customer_management")
        .update({
          customer_name: String(values.name || "").trim(),
          customer_number: String(values.phone || "").trim(),
          customer_address: shippingAddress,
          total_orders: (Number(currentCust?.total_orders) || 0) + 1,
          total_spent: (Number(currentCust?.total_spent) || 0) + Number(sum.total || 0),
          last_order: new Date().toISOString().slice(0, 10),
        })
        .eq("customer_id", user.customer_id);
    } catch {
      // ignore if stats columns are restricted
    }

    // Mirror locally for instant offline/tracking fallback
    const localOrders = readStorage(STORAGE_KEYS.orders, []);
    localOrders.unshift({
      transaction_id: transactionId,
      order_number: txnCode,
      customer_id: user.customer_id,
      customer_name: String(values.name || "").trim(),
      customer_email: user.customer_email || "",
      phone: String(values.phone || "").trim(),
      shipping_address: shippingAddress,
      payment_method: values.payment,
      payment_status: paymentStatus,
      payment_proof_url: paymentProofUrl,
      status: txnRow.order_status || "Order Placed",
      subtotal: sum.subtotal,
      shipping_fee: sum.shipping,
      discount: sum.discount,
      total: sum.total,
      created_at: txnRow.created_at || new Date().toISOString(),
      items: cartItems.map((i) => ({
        product_id: i.productId,
        product_name: i.product.name,
        variant: i.variant,
        unit_price: i.product.salePrice || i.product.price,
        quantity: i.qty,
        product_image: i.product.image,
      })),
      history: [{ status: "Order Placed", created_at: txnRow.created_at || new Date().toISOString() }],
    });
    writeStorage(STORAGE_KEYS.orders, localOrders);

    // Clear cart & promo
    writeStorage(STORAGE_KEYS.cart, []);
    writeStorage(STORAGE_KEYS.promo, null);
    cartItems = [];
    updateCartCount();

    $("#step-complete")?.classList.add("active");
    toast("Order confirmed!", `Order ${txnCode} has been saved.`);

    renderConfirmation({
      orderNumber: txnCode,
      total: sum.total,
    });
  } catch (err) {
    errorEl.textContent = err?.message || "Could not place your order right now. Please try again.";
    submitBtn.disabled = false;
    submitBtn.textContent = "Place order";
  }
}

function renderConfirmation({ orderNumber, total }) {
  $("#checkout-root").innerHTML = `<div class="empty card">
    <div class="empty-icon">✓</div>
    <span class="eyebrow">Order confirmed</span>
    <h2 class="section-title" style="margin-top:8px">Thank you for choosing handmade</h2>
    <p class="muted" style="max-width:520px;margin:10px auto 0">
      Your order number is <strong>${esc(orderNumber)}</strong>. We'll keep you updated as your pieces move through our Bacolod studio.
    </p>
    <div class="confirm-price">${money(total)}</div>
    <div class="hero-actions">
      <a class="btn" href="../tracking/tracking.html?id=${encodeURIComponent(orderNumber)}">Track my order</a>
      <a class="btn secondary" href="../catalog/catalog.html">Continue shopping</a>
    </div>
  </div>`;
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

function drawIcons() {
  document.querySelectorAll("[data-icon]").forEach((el) => {
    const svg = `<svg class="ui-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[el.dataset.icon] || ""}</svg>`;
    el.insertAdjacentHTML("afterbegin", svg);
  });
}

function updateAccountLinks() {
  const loggedIn = Boolean(user);
  const acc = $("#account-link");
  const mob = $("#mobile-account");
  if (acc) {
    acc.href = loggedIn ? "../profile/profile.html" : "../login/login.html?next=checkout/checkout.html";
    acc.setAttribute("aria-label", loggedIn ? "My account" : "Log in");
  }
  if (mob) {
    mob.href = loggedIn ? "../profile/profile.html" : "../login/login.html?next=checkout/checkout.html";
    if (mob.lastChild) mob.lastChild.textContent = loggedIn ? "Profile" : "Login";
  }
}

function updateCartCount() {
  const count = cartItems.reduce((sum, i) => sum + i.qty, 0);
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

drawIcons();
loadCheckoutData();
