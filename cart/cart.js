/**
 * MiniLikha — Cart Popup & Shopping Bag (connected to Supabase)
 * Works both as a standalone page (cart/cart.html) and as a reusable slide-over
 * popup drawer (window.openCart()) on any store page.
 */

import { supabase } from "../supabaseClient.js";

const STORAGE_KEYS = {
  session: "minilikha_customer_session",
  cart: "minilikha_cart",
  cartOwner: "minilikha_cart_owner",
  checkoutItems: "minilikha_checkout_items",
  wishlist: "minilikha_wishlist",
  promo: "minilikha_promo",
};

function syncActiveCartToAccount() {
  const storedCustomer = readStorage(STORAGE_KEYS.session, null);
  const ownerId = storedCustomer?.customer_id ? String(storedCustomer.customer_id) : "guest";
  try {
    const currentOwner = localStorage.getItem(STORAGE_KEYS.cartOwner);
    if (currentOwner !== ownerId) {
      const accountKey = ownerId === "guest" ? "minilikha_cart_guest" : `minilikha_cart_u_${ownerId}`;
      const accountCart = localStorage.getItem(accountKey);
      localStorage.setItem(STORAGE_KEYS.cart, accountCart || "[]");
      localStorage.removeItem(STORAGE_KEYS.checkoutItems);
      localStorage.setItem(STORAGE_KEYS.cartOwner, ownerId);
    }
  } catch {
    // ignore storage errors
  }
}

syncActiveCartToAccount();

const DEFAULT_SHIPPING_FEE = 85;
const FALLBACK_PROMOS = {
  LIKHA10: { code: "LIKHA10", discount_type: "percent", discount_value: 10, is_active: true },
};

let currentUser = null;
let shippingFee = DEFAULT_SHIPPING_FEE;
let productsMap = new Map();
let cartRows = [];
let activePromo = null;
let drawerEl = null;

const $ = (sel, root = document) => root.querySelector(sel);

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
    // ignore quota errors
  }
}

function showToast(title, text = "") {
  let wrap = $("#toasts");
  if (!wrap) {
    wrap = document.createElement("div");
    wrap.id = "toasts";
    wrap.className = "toast-wrap";
    wrap.setAttribute("aria-live", "polite");
    document.body.append(wrap);
  }
  const item = document.createElement("div");
  item.className = "toast";
  item.innerHTML = `<strong>${esc(title)}</strong>${text ? `<span>${esc(text)}</span>` : ""}`;
  wrap.append(item);
  setTimeout(() => {
    item.style.opacity = "0";
    setTimeout(() => item.remove(), 250);
  }, 3000);
}

/* ----------------------------------------------------- Supabase Data Access */

async function loadProductsFromSupabase() {
  const [productsRes, finishedRes] = await Promise.all([
    supabase.from("product_management").select("*"),
    supabase.from("finished_goods").select("id,product_id,variation_name,variation_quantity,variation_image"),
  ]);

  const stockMap = new Map();
  const varImageMap = new Map();

  for (const fg of finishedRes.data || []) {
    const pid = String(fg.product_id);
    stockMap.set(pid, (stockMap.get(pid) || 0) + (Number(fg.variation_quantity) || 0));
    if (fg.variation_image && !varImageMap.has(pid)) {
      varImageMap.set(pid, fg.variation_image);
    }
  }

  productsMap = new Map();
  for (const row of productsRes.data || []) {
    const id = String(row.product_id ?? row.id);
    productsMap.set(id, {
      id,
      name: row.product_name || row.name || "Handmade Piece",
      category: row.product_category || row.category || "MiniLikha",
      price: Number(row.product_price ?? row.price ?? 0),
      salePrice: Number(row.sale_price ?? 0) || null,
      image: row.product_image || varImageMap.get(id) || "../assets/logo.png",
      customizable: Boolean(row.customizable),
      stock: stockMap.has(id) ? stockMap.get(id) : Number(row.stock ?? 10),
    });
  }
}

async function loadStoreShipping() {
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
    shippingFee = DEFAULT_SHIPPING_FEE;
  }
}

async function loadCartState() {
  syncActiveCartToAccount();
  const storedCustomer = readStorage(STORAGE_KEYS.session, null);
  currentUser = storedCustomer?.customer_id ? storedCustomer : null;

  await Promise.all([loadProductsFromSupabase(), loadStoreShipping()]);

  const localCart = readStorage(STORAGE_KEYS.cart, []);
  const merged = Array.isArray(localCart) ? localCart : [];

  cartRows = merged
    .map((item) => {
      const product = productsMap.get(String(item.productId));
      return {
        productId: String(item.productId),
        variant: item.variant || "Default",
        qty: Math.max(1, Number(item.qty) || 1),
        selected: item.selected !== false,
        product: product || {
          id: String(item.productId),
          name: `Piece #${item.productId}`,
          category: "Handmade",
          price: 0,
          salePrice: null,
          image: "../assets/logo.png",
          stock: 99,
        },
      };
    })
    .filter((row) => row.qty > 0);

  activePromo = readStorage(STORAGE_KEYS.promo, null);
  updateCartBadges();
}

async function persistCart(items) {
  const plain = items.map((i) => ({
    productId: String(i.productId),
    variant: i.variant || "Default",
    qty: Number(i.qty) || 1,
    selected: i.selected !== false,
  }));
  writeStorage(STORAGE_KEYS.cart, plain);
  const ownerId = currentUser?.customer_id ? String(currentUser.customer_id) : "guest";
  const accountKey = ownerId === "guest" ? "minilikha_cart_guest" : `minilikha_cart_u_${ownerId}`;
  writeStorage(accountKey, plain);
  try {
    localStorage.setItem(STORAGE_KEYS.cartOwner, ownerId);
  } catch {}
  updateCartBadges();
  window.dispatchEvent(new CustomEvent("minilikha:cart-updated", { detail: { items: plain } }));
}

async function toggleSelectItem(productId, variant, checked) {
  const row = cartRows.find((i) => i.productId === String(productId) && i.variant === variant);
  if (!row) return;
  row.selected = Boolean(checked);
  await persistCart(cartRows);
  renderAll();
}

async function toggleSelectAll(checked) {
  cartRows.forEach((row) => { row.selected = Boolean(checked); });
  await persistCart(cartRows);
  renderAll();
}

async function updateItemQty(productId, variant, delta) {
  const row = cartRows.find((i) => i.productId === String(productId) && i.variant === variant);
  if (!row) return;
  const maxStock = row.product.customizable ? Math.max(10, row.product.stock || 0) : Math.max(1, row.product.stock || 99);
  const nextQty = row.qty + delta;

  if (nextQty <= 0) {
    return removeItem(productId, variant);
  }
  if (nextQty > maxStock) {
    showToast("Stock limit reached", `Only ${maxStock} left for ${row.product.name}.`);
    return;
  }

  row.qty = nextQty;
  await persistCart(cartRows);

  if (currentUser) {
    await supabase
      .from("cart_items")
      .upsert(
        {
          user_id: currentUser.id,
          product_id: Number(productId),
          variant,
          quantity: nextQty,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,product_id,variant" }
      )
      .then(() => {})
      .catch(() => {});
  }

  renderAll();
}

async function removeItem(productId, variant) {
  cartRows = cartRows.filter((i) => !(i.productId === String(productId) && i.variant === variant));
  await persistCart(cartRows);

  if (currentUser) {
    await supabase
      .from("cart_items")
      .delete()
      .eq("user_id", currentUser.id)
      .eq("product_id", Number(productId))
      .eq("variant", variant)
      .then(() => {})
      .catch(() => {});
  }

  showToast("Removed from bag");
  renderAll();
}

async function saveForLater(productId, variant) {
  const wishlist = readStorage(STORAGE_KEYS.wishlist, []).map(String);
  if (!wishlist.includes(String(productId))) {
    wishlist.push(String(productId));
    writeStorage(STORAGE_KEYS.wishlist, wishlist);
  }
  if (currentUser) {
    await supabase
      .from("wishlist_items")
      .upsert({ user_id: currentUser.id, product_id: Number(productId) }, { onConflict: "user_id,product_id" })
      .then(() => {})
      .catch(() => {});
  }
  await removeItem(productId, variant);
  showToast("Saved for later", "Moved to your wishlist.");
}

async function applyPromoCode(rawCode) {
  const code = String(rawCode || "").trim().toUpperCase();
  if (!code) {
    activePromo = null;
    writeStorage(STORAGE_KEYS.promo, null);
    renderAll();
    return;
  }

  let found = null;
  try {
    const { data, error } = await supabase
      .from("promo_codes")
      .select("*")
      .eq("code", code)
      .eq("is_active", true)
      .maybeSingle();

    if (!error && data) {
      const notExpired = !data.expires_at || new Date(data.expires_at) > new Date();
      const underLimit = !data.usage_limit || (data.times_used || 0) < data.usage_limit;
      if (notExpired && underLimit) found = data;
    }
  } catch {
    // fallback below
  }

  if (!found && FALLBACK_PROMOS[code]) {
    found = FALLBACK_PROMOS[code];
  }

  if (!found) {
    showToast("Promo not available", "Check the code and try again. Try LIKHA10.");
    return;
  }

  activePromo = {
    code: found.code,
    discount_type: found.discount_type || "percent",
    discount_value: Number(found.discount_value || 0),
  };
  writeStorage(STORAGE_KEYS.promo, activePromo);
  showToast("Promo applied", `${activePromo.code} discount is active.`);
  renderAll();
}

function calcTotals() {
  const selectedRows = cartRows.filter((item) => item.selected !== false);
  const subtotal = selectedRows.reduce((sum, item) => {
    const unit = item.product.salePrice || item.product.price || 0;
    return sum + unit * item.qty;
  }, 0);

  const count = cartRows.reduce((sum, item) => sum + item.qty, 0);
  const selectedQty = selectedRows.reduce((sum, item) => sum + item.qty, 0);
  return {
    subtotal,
    discount: 0,
    shipping: 0,
    total: subtotal,
    count,
    selectedCount: selectedRows.length,
    selectedQty,
  };
}

function updateCartBadges() {
  const count = cartRows.reduce((sum, item) => sum + item.qty, 0);
  document.querySelectorAll("#cart-count").forEach((el) => {
    el.textContent = count;
    el.hidden = !count;
  });
  const label = $("#bag-item-count");
  if (label) label.textContent = `${count} ${count === 1 ? "item" : "items"}`;
}

/* ----------------------------------------------------- Popup Drawer Rendering */

function ensureDrawer() {
  if (drawerEl) return drawerEl;
  const backdrop = document.createElement("div");
  backdrop.className = "ml-cart-backdrop";
  backdrop.id = "ml-cart-popup";
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");
  backdrop.setAttribute("aria-label", "Shopping bag");
  backdrop.innerHTML = `<aside class="ml-cart-drawer">
    <div class="ml-cart-head">
      <div>
        <h2>Your Bag</h2>
        <small id="ml-popup-count">0 items</small>
      </div>
      <button class="ml-cart-close" type="button" data-close-cart aria-label="Close bag">✕</button>
    </div>
    <div class="ml-cart-body" id="ml-popup-body"></div>
    <div class="ml-cart-foot" id="ml-popup-foot"></div>
  </aside>`;

  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop || e.target.closest("[data-close-cart]")) {
      closeCart();
      return;
    }
    handleCartAction(e);
  });

  document.body.append(backdrop);
  drawerEl = backdrop;
  return drawerEl;
}

function renderPopup() {
  if (!drawerEl) return;
  const sum = calcTotals();
  $("#ml-popup-count", drawerEl).textContent = `${sum.count} ${sum.count === 1 ? "item" : "items"}`;

  const body = $("#ml-popup-body", drawerEl);
  const foot = $("#ml-popup-foot", drawerEl);

  if (!cartRows.length) {
    body.innerHTML = `<div class="ml-cart-empty">
      <div class="ml-heart">♡</div>
      <h3>Your bag is empty</h3>
      <p>Add handmade crochet pieces from our catalog to get started.</p>
      <a class="ml-btn-primary" href="../catalog/catalog.html">Browse catalog</a>
    </div>`;
    foot.innerHTML = "";
    foot.hidden = true;
    return;
  }

  foot.hidden = false;
  const allSelected = cartRows.length > 0 && cartRows.every((i) => i.selected !== false);
  body.innerHTML = `
    <div class="ml-select-all-row">
      <label>
        <input type="checkbox" class="ml-cart-checkbox" data-select-all ${allSelected ? "checked" : ""} />
        <span>Select all (${sum.selectedCount}/${cartRows.length})</span>
      </label>
      <span class="muted" style="font-weight:500;font-size:.78rem">${sum.selectedQty} selected</span>
    </div>
    ${cartRows
      .map((item) => {
        const unit = item.product.salePrice || item.product.price || 0;
        const checked = item.selected !== false;
        return `<article class="ml-cart-item">
          <input
            type="checkbox"
            class="ml-cart-checkbox"
            data-select-item="${esc(item.productId)}"
            data-variant="${esc(item.variant)}"
            aria-label="Select ${esc(item.product.name)} for checkout"
            ${checked ? "checked" : ""}
          />
          <a href="../individual-product/individual-product.html?id=${encodeURIComponent(item.productId)}">
            <img src="${safeUrl(item.product.image)}" alt="${esc(item.product.name)}" />
          </a>
          <div>
            <h4>${esc(item.product.name)}</h4>
            <div class="ml-meta">${esc(item.variant)} · ${money(unit)} each</div>
            <div class="ml-cart-controls">
              <div class="ml-qty">
                <button type="button" data-cart-qty="-1" data-id="${esc(item.productId)}" data-variant="${esc(item.variant)}" aria-label="Decrease quantity">−</button>
                <span>${item.qty}</span>
                <button type="button" data-cart-qty="1" data-id="${esc(item.productId)}" data-variant="${esc(item.variant)}" aria-label="Increase quantity">+</button>
              </div>
              <button type="button" class="ml-text-btn" data-remove-item="${esc(item.productId)}" data-variant="${esc(item.variant)}">Remove</button>
            </div>
          </div>
          <div class="ml-price">${money(unit * item.qty)}</div>
        </article>`;
      })
      .join("")}`;

  foot.innerHTML = `
    <div class="ml-sum-row"><span>Subtotal (${sum.selectedQty} ${sum.selectedQty === 1 ? "item" : "items"})</span><strong>${money(sum.subtotal)}</strong></div>
    <div class="ml-sum-total"><span>Total</span><span>${money(sum.subtotal)}</span></div>
    <div class="ml-foot-actions">
      <button type="button" class="ml-btn-primary" data-go-checkout ${sum.selectedCount < 1 ? "disabled" : ""}>
        Proceed to checkout (${sum.selectedQty})
      </button>
      <a class="ml-btn-secondary" href="../cart/cart.html">View full bag</a>
    </div>`;
}

/* ----------------------------------------------------- Standalone Page Render */

function renderStandalonePage() {
  const root = $("#cart-page-root");
  if (!root) return;
  const sum = calcTotals();

  if (!cartRows.length) {
    root.innerHTML = `<div class="empty">
      <div class="empty-icon">♡</div>
      <h2>Your bag is waiting</h2>
      <p class="muted">Find a handmade piece that speaks to you.</p>
      <a class="btn" href="../catalog/catalog.html">Browse handmade pieces</a>
    </div>`;
    return;
  }

  const allSelected = cartRows.length > 0 && cartRows.every((i) => i.selected !== false);
  root.innerHTML = `<div class="cart-layout">
    <div class="card">
      <div class="cart-select-all">
        <label>
          <input type="checkbox" class="cart-checkbox" data-select-all ${allSelected ? "checked" : ""} />
          <span>Select all (${sum.selectedCount}/${cartRows.length})</span>
        </label>
        <span class="muted" style="font-weight:500;font-size:.84rem">${sum.selectedQty} selected for checkout</span>
      </div>
      ${cartRows
        .map((item) => {
          const unit = item.product.salePrice || item.product.price || 0;
          const checked = item.selected !== false;
          return `<article class="cart-item">
            <input
              type="checkbox"
              class="cart-checkbox"
              data-select-item="${esc(item.productId)}"
              data-variant="${esc(item.variant)}"
              aria-label="Select ${esc(item.product.name)} for checkout"
              ${checked ? "checked" : ""}
            />
            <a href="../individual-product/individual-product.html?id=${encodeURIComponent(item.productId)}">
              <img src="${safeUrl(item.product.image)}" alt="${esc(item.product.name)}" />
            </a>
            <div>
              <span class="eyebrow">${esc(item.product.category)}</span>
              <h3><a href="../individual-product/individual-product.html?id=${encodeURIComponent(item.productId)}">${esc(item.product.name)}</a></h3>
              <p class="muted" style="margin-bottom:6px">${esc(item.variant)} · ${money(unit)} each</p>
              <div class="cart-actions">
                <div class="qty">
                  <button type="button" data-cart-qty="-1" data-id="${esc(item.productId)}" data-variant="${esc(item.variant)}">−</button>
                  <span>${item.qty}</span>
                  <button type="button" data-cart-qty="1" data-id="${esc(item.productId)}" data-variant="${esc(item.variant)}">+</button>
                </div>
                <button class="btn ghost" type="button" data-remove-item="${esc(item.productId)}" data-variant="${esc(item.variant)}">Remove</button>
              </div>
            </div>
            <strong class="price">${money(unit * item.qty)}</strong>
          </article>`;
        })
        .join("")}
    </div>
    <aside class="card summary">
      <h2>Order summary</h2>
      <div class="summary-row"><span>Subtotal (${sum.selectedQty} ${sum.selectedQty === 1 ? "item" : "items"})</span><strong>${money(sum.subtotal)}</strong></div>
      <div class="summary-row summary-total"><span>Total</span><strong>${money(sum.subtotal)}</strong></div>
      <button class="btn checkout-btn" type="button" data-go-checkout ${sum.selectedCount < 1 ? "disabled" : ""}>
        Proceed to checkout (${sum.selectedQty})
      </button>
    </aside>
  </div>`;
}

function renderAll() {
  updateCartBadges();
  renderPopup();
  renderStandalonePage();
}

function handleCartAction(event) {
  const selectAllBox = event.target.closest("[data-select-all]");
  if (selectAllBox) {
    return toggleSelectAll(selectAllBox.checked);
  }
  const selectItemBox = event.target.closest("[data-select-item]");
  if (selectItemBox) {
    return toggleSelectItem(selectItemBox.dataset.selectItem, selectItemBox.dataset.variant, selectItemBox.checked);
  }
  const qtyBtn = event.target.closest("[data-cart-qty]");
  if (qtyBtn) {
    return updateItemQty(qtyBtn.dataset.id, qtyBtn.dataset.variant, Number(qtyBtn.dataset.cartQty));
  }
  const removeBtn = event.target.closest("[data-remove-item]");
  if (removeBtn) {
    return removeItem(removeBtn.dataset.removeItem, removeBtn.dataset.variant);
  }
  if (event.target.closest("[data-go-checkout]")) {
    const selectedItems = cartRows
      .filter((i) => i.selected !== false)
      .map((i) => ({ productId: i.productId, variant: i.variant, qty: i.qty }));

    if (!selectedItems.length) {
      showToast("No items selected", "Please check at least one item to proceed to checkout.");
      return;
    }

    writeStorage(STORAGE_KEYS.checkoutItems, selectedItems);
    if (!currentUser) {
      location.href = "../login/login.html?next=checkout/checkout.html";
    } else {
      location.href = "../checkout/checkout.html";
    }
  }
}

/* ----------------------------------------------------- Public Popup API */

export async function openCart() {
  ensureDrawer();
  await loadCartState();
  renderAll();
  drawerEl.classList.add("open");
  document.body.style.overflow = "hidden";
}

export function closeCart() {
  if (!drawerEl) return;
  drawerEl.classList.remove("open");
  document.body.style.overflow = "";
}

window.openCart = openCart;
window.closeCart = closeCart;

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeCart();
  }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    const searchInput = document.querySelector(".nav-search-input");
    if (searchInput) {
      e.preventDefault();
      searchInput.focus();
      searchInput.select();
    }
  }
});

/* ----------------------------------------------------- Inline Header Search Submit */
document.querySelectorAll("form[data-nav-search]").forEach((form) => {
  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const input = form.querySelector(".nav-search-input");
    const q = String(input?.value || "").trim();
    const isRoot = !/\/(catalog|individual-product|cart|checkout|profile|tracking|about|login)\//i.test(location.pathname);
    const catalogTarget = isRoot ? "catalog/catalog.html" : "../catalog/catalog.html";
    location.href = q ? `${catalogTarget}?q=${encodeURIComponent(q)}` : catalogTarget;
  });
});

/* ----------------------------------------------------- Header Account Avatar Sync */
function getCustomerInitials(name, email) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return String(email || "ML").slice(0, 2).toUpperCase();
}

function syncHeaderAccountAvatar() {
  const stored = readStorage(STORAGE_KEYS.session, null);
  const accLink = document.querySelector("#account-link");
  if (!accLink) return;

  const isRoot = !/\/(catalog|individual-product|cart|checkout|profile|tracking|about|login)\//i.test(location.pathname);
  const profileUrl = isRoot ? "profile/profile.html" : "../profile/profile.html";

  if (stored?.customer_id) {
    const initials = getCustomerInitials(stored.customer_name, stored.customer_email);
    const displayName = stored.customer_name || stored.customer_email || "My account";
    let avatarSrc = stored.profile_picture || "";
    if (!avatarSrc) {
      try {
        avatarSrc = localStorage.getItem(`minilikha_avatar_u_${stored.customer_id}`) || "";
      } catch {
        avatarSrc = "";
      }
    }

    accLink.href = profileUrl;
    accLink.classList.add("is-logged-in");
    accLink.setAttribute("aria-label", `My account (${displayName})`);
    accLink.setAttribute("data-tooltip", displayName);

    const safeAvatar = safeUrl(avatarSrc);
    if (safeAvatar) {
      accLink.classList.add("has-avatar-img");
      accLink.innerHTML = `<img class="nav-avatar-img" src="${safeAvatar}" alt="${esc(displayName)}" />`;
    } else {
      accLink.classList.remove("has-avatar-img");
      accLink.innerHTML = `<span class="nav-avatar-initials">${esc(initials)}</span>`;
    }
  } else {
    accLink.classList.remove("is-logged-in", "has-avatar-img");
    accLink.setAttribute("data-tooltip", "Log in");
  }
}

window.syncHeaderAccountAvatar = syncHeaderAccountAvatar;

// Run after page scripts finish drawing default header icons
requestAnimationFrame(() => syncHeaderAccountAvatar());
window.addEventListener("storage", (e) => {
  if (e.key === STORAGE_KEYS.session || (e.key && e.key.startsWith("minilikha_avatar_u_"))) {
    syncHeaderAccountAvatar();
  }
});

/* ----------------------------------------------------- Standalone Page Init */

const NAV_ICONS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0 0-7.8Z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  bag: '<path d="M6 8h12l1 13H5L6 8Z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/>',
  home: '<path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M9 20v-6h6v6"/>',
  shop: '<path d="M3 9l2-5h14l2 5"/><path d="M5 13v8h14v-8"/><path d="M9 21v-6h6v6"/>',
};

if (document.body.dataset.page === "cart") {
  document.querySelectorAll("[data-icon]").forEach((el) => {
    const svg = `<svg class="ui-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${NAV_ICONS[el.dataset.icon] || ""}</svg>`;
    el.insertAdjacentHTML("afterbegin", svg);
  });

  $("#cart-page-root")?.addEventListener("click", handleCartAction);
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-open-cart]")) openCart();
  });

  loadCartState().then(() => {
    const loggedIn = Boolean(currentUser);
    const accLink = $("#account-link");
    const mobAcc = $("#mobile-account");
    if (accLink) {
      accLink.href = loggedIn ? "../profile/profile.html" : "../login/login.html?next=cart/cart.html";
      accLink.setAttribute("aria-label", loggedIn ? "My account" : "Log in");
    }
    if (mobAcc) {
      mobAcc.href = loggedIn ? "../profile/profile.html" : "../login/login.html?next=cart/cart.html";
      if (mobAcc.lastChild) mobAcc.lastChild.textContent = loggedIn ? "Profile" : "Login";
    }
    renderAll();
  });
}
