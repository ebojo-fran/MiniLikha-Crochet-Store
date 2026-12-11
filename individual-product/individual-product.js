/* ==========================================================================
   Individual Product Page Logic (Supabase-connected)
   Gallery, Zoom Lightbox, Variant Selection, Cart/Buy Actions & Reviews
   ========================================================================== */

import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL ||
  window.__SUPABASE_URL__ ||
  "";
const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  window.__SUPABASE_ANON_KEY__ ||
  "";

const supabase =
  SUPABASE_URL && SUPABASE_ANON_KEY
    ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
    : null;

const STORAGE_KEYS = {
  cart: "minilikha_cart",
  wishlist: "minilikha_wishlist",
  recent: "minilikha_recent",
};

const LINKS = {
  product: (id) => `./${window.location.pathname.split("/").pop()}?id=${encodeURIComponent(id)}`,
  catalog: "../catalog/catalog.html",
  checkout: "../checkout/checkout.html",
  cart: "../cart/cart.html",
  login: "../login/login.html",
};

const $ = (selector) => document.querySelector(selector);

const pick = (row, ...keys) => keys.map((k) => row?.[k]).find((v) => v !== undefined && v !== null);
const parseList = (value) => {
  if (Array.isArray(value)) return value;
  if (typeof value === "string" && value.trim().startsWith("[")) {
    try { return JSON.parse(value); } catch { return []; }
  }
  return typeof value === "string" && value ? value.split(",").map((s) => s.trim()).filter(Boolean) : [];
};

const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const safeUrl = (value) =>
  /^(https?:|\/|\.\.?\/|data:image\/)/i.test(String(value ?? "")) ? escapeHtml(value) : "";

const money = (value) => {
  try {
    return new Intl.NumberFormat("en-PH", {
      style: "currency",
      currency: "PHP",
      maximumFractionDigits: 0,
    }).format(value || 0);
  } catch {
    return `₱${Number(value || 0).toLocaleString("en-PH")}`;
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
    // ignore storage errors
  }
}

const ICONS = {
  chevronLeft: '<path d="m15 18-6-6 6-6"/>',
  chevronRight: '<path d="m9 18 6-6-6-6"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0 0-7.8Z"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
};

const icon = (name, size = 18) =>
  `<svg class="ui-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;

function toast(title, text = "") {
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
  item.innerHTML = `<strong>${escapeHtml(title)}</strong>${text ? `<span>${escapeHtml(text)}</span>` : ""}`;
  wrap.append(item);
  setTimeout(() => {
    item.style.opacity = "0";
    setTimeout(() => item.remove(), 250);
  }, 3200);
}

function mapSupabaseProducts(productRows, finishedRows) {
  const stockByProduct = new Map();
  const imagesByProduct = new Map();
  const variantsByProduct = new Map();

  for (const fg of finishedRows || []) {
    const pid = String(fg.product_id);
    const qty = Number(fg.variation_quantity) || 0;
    stockByProduct.set(pid, (stockByProduct.get(pid) || 0) + qty);

    if (fg.variation_name) {
      const vars = variantsByProduct.get(pid) || [];
      vars.push(String(fg.variation_name));
      variantsByProduct.set(pid, vars);
    }
    if (fg.variation_image) {
      const imgs = imagesByProduct.get(pid) || [];
      imgs.push(String(fg.variation_image));
      imagesByProduct.set(pid, imgs);
    }
  }

  return (productRows || [])
    .filter((row) => String(pick(row, "product_status", "status") ?? "Active").toLowerCase() !== "hidden")
    .map((row) => {
      const id = pick(row, "product_id", "id");
      const pid = String(id);
      const rowImages = parseList(pick(row, "images", "image_urls"));
      const singleImage = pick(row, "product_image", "image_url", "imageUrl", "image");
      const variationImages = imagesByProduct.get(pid) || [];
      const images = [
        ...(singleImage ? [singleImage] : []),
        ...rowImages,
        ...variationImages,
      ].filter((url, idx, arr) => url && arr.indexOf(url) === idx);

      const fallbackVariants = parseList(pick(row, "product_variations", "variants"));
      const variants = variantsByProduct.get(pid)?.length ? variantsByProduct.get(pid) : fallbackVariants;
      const stock = stockByProduct.has(pid)
        ? stockByProduct.get(pid)
        : Number(pick(row, "stock", "quantity") ?? 0);

      return {
        id,
        sku: String(pick(row, "product_sku", "sku") ?? pid),
        name: String(pick(row, "product_name", "name") ?? "Untitled Piece"),
        description: String(pick(row, "product_description", "description") ?? "Handcrafted crochet piece by MiniLikha."),
        category: String(pick(row, "product_category", "category") ?? "Uncategorized"),
        status: String(pick(row, "product_status", "status") ?? "Active"),
        price: Number(pick(row, "product_price", "price") ?? 0),
        salePrice: Number(pick(row, "sale_price", "salePrice") ?? 0) || null,
        stock,
        rating: Number(pick(row, "rating", "average_rating") ?? 5),
        reviews: Number(pick(row, "reviews_count", "reviews") ?? 0),
        variants: variants.length ? variants : ["Default"],
        images: images.length ? images : ["../assets/minilikha-logo.png"],
      };
    });
}

async function fetchProducts() {
  if (!supabase) {
    throw new Error("Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in your Vite environment.");
  }
  const [productsRes, finishedRes] = await Promise.all([
    supabase.from("product_management").select("*").order("product_id", { ascending: false }),
    supabase.from("finished_goods").select("id,product_id,variation_name,variation_quantity,variation_image"),
  ]);
  if (productsRes.error) throw productsRes.error;
  if (finishedRes.error) throw finishedRes.error;
  return mapSupabaseProducts(productsRes.data, finishedRes.data);
}

function addItemToCart(product, qty, variant) {
  if (!product || product.stock < 1) {
    return { ok: false, message: "This piece is currently sold out." };
  }
  const cart = readStorage(STORAGE_KEYS.cart, []);
  const cleanVariant = variant || product.variants[0] || "Default";
  const existing = cart.find(
    (item) => String(item.productId) === String(product.id) && (item.variant || "Default") === cleanVariant
  );
  if (existing) existing.qty = (Number(existing.qty) || 1) + qty;
  else cart.push({ productId: product.id, name: product.name, price: product.salePrice || product.price, variant: cleanVariant, qty });
  writeStorage(STORAGE_KEYS.cart, cart);
  return { ok: true, message: `${product.name} (${cleanVariant}) × ${qty}` };
}

function miniCard(p, wishlist) {
  const saved = wishlist.map(String).includes(String(p.id));
  return `<article class="product-card">
    <div class="product-media">
      <a href="${LINKS.product(p.id)}" aria-label="View ${escapeHtml(p.name)}">
        <img src="${safeUrl(p.images[0])}" alt="${escapeHtml(p.name)}" loading="lazy" decoding="async">
      </a>
      <button class="icon-btn heart ${saved ? "active" : ""}" type="button" data-wish="${escapeHtml(p.id)}" aria-pressed="${saved}" aria-label="Save ${escapeHtml(p.name)} to wishlist">
        ${icon("heart")}
      </button>
    </div>
    <div class="product-info">
      <div class="product-meta"><span>${escapeHtml(p.category)}</span></div>
      <h3><a href="${LINKS.product(p.id)}">${escapeHtml(p.name)}</a></h3>
      <div class="price">${money(p.salePrice || p.price)}${p.salePrice ? `<del>${money(p.price)}</del>` : ""}</div>
    </div>
  </article>`;
}

async function init() {
  const params = new URLSearchParams(window.location.search);
  const requestedId = params.get("id");

  let products = [];
  try {
    products = await fetchProducts();
  } catch (err) {
    console.error(err);
    $("#product-title").textContent = "Unable to load product";
    $("#product-description").textContent = err.message || "Could not connect to Supabase.";
    return;
  }

  const product =
    (requestedId ? products.find((p) => String(p.id) === String(requestedId) || String(p.sku) === String(requestedId)) : null) ||
    products[0];

  if (!product) {
    $("#product-title").textContent = "Product not found";
    $("#product-description").textContent = "No active products were found in the database.";
    return;
  }

  document.title = `${product.name} | MiniLikha`;

  // Recently viewed
  const previousRecent = readStorage(STORAGE_KEYS.recent, []).filter((id) => String(id) !== String(product.id));
  writeStorage(STORAGE_KEYS.recent, [product.id, ...previousRecent].slice(0, 5));

  // Populate text & metadata
  $("#crumb-name").textContent = product.name;
  $("#product-category").textContent = product.category;
  $("#product-title").textContent = product.name;
  $("#product-rating").innerHTML = product.reviews
    ? `★★★★★ <span class="muted">${Number(product.rating || 5).toFixed(1)} · ${product.reviews} reviews</span>`
    : `<span class="muted">Handmade by MiniLikha</span>`;
  $("#product-price").innerHTML = `${money(product.salePrice || product.price)}${
    product.salePrice ? ` <del class="muted">${money(product.price)}</del>` : ""
  }`;
  $("#product-description").textContent = product.description;

  const stockBadge = $("#product-stock");
  stockBadge.textContent = product.stock ? `${product.stock} in stock` : "Sold out";
  stockBadge.className = `badge ${product.stock ? (product.stock <= 5 ? "warning" : "success") : ""}`;

  // Gallery setup
  let imageIndex = 0;
  let qty = 1;
  let selectedVariant = product.variants[0] || "Default";
  let touchStartX = 0;

  const mainImage = $("#main-image");
  const prevBtn = $('[data-gallery="-1"]');
  const nextBtn = $('[data-gallery="1"]');
  if (prevBtn) prevBtn.innerHTML = icon("chevronLeft");
  if (nextBtn) nextBtn.innerHTML = icon("chevronRight");

  const thumbsEl = $("#thumbs");
  thumbsEl.innerHTML = product.images
    .map(
      (src, index) => `<button type="button" class="${index === 0 ? "active" : ""}" data-thumb="${index}" aria-label="View image ${index + 1}">
        <img src="${safeUrl(src)}" alt="${escapeHtml(product.name)} view ${index + 1}">
      </button>`
    )
    .join("");

  function setImage(index) {
    imageIndex = (index + product.images.length) % product.images.length;
    mainImage.src = safeUrl(product.images[imageIndex]);
    mainImage.alt = product.name;
    thumbsEl.querySelectorAll("[data-thumb]").forEach((btn, i) => {
      btn.classList.toggle("active", i === imageIndex);
    });
  }

  setImage(0);

  prevBtn?.addEventListener("click", () => setImage(imageIndex - 1));
  nextBtn?.addEventListener("click", () => setImage(imageIndex + 1));
  thumbsEl.addEventListener("click", (event) => {
    const thumb = event.target.closest("[data-thumb]");
    if (thumb) setImage(Number(thumb.dataset.thumb));
  });

  const gallery = $("#gallery");
  gallery?.addEventListener("touchstart", (e) => { touchStartX = e.touches[0].clientX; }, { passive: true });
  gallery?.addEventListener("touchend", (e) => {
    const delta = e.changedTouches[0].clientX - touchStartX;
    if (Math.abs(delta) > 45) setImage(imageIndex + (delta < 0 ? 1 : -1));
  }, { passive: true });

  // Lightbox zoom modal
  mainImage?.addEventListener("click", () => {
    const modal = document.createElement("div");
    modal.className = "modal-backdrop";
    modal.innerHTML = `<section class="modal" role="dialog" aria-modal="true" aria-label="Zoomed image">
      <button class="icon-btn modal-close" type="button" data-close aria-label="Close" data-tooltip="Close">${icon("x")}</button>
      <img src="${safeUrl(product.images[imageIndex])}" alt="${escapeHtml(product.name)}" class="zoom-image">
    </section>`;
    document.body.append(modal);
    modal.addEventListener("click", (e) => {
      if (e.target === modal || e.target.closest("[data-close]")) modal.remove();
    });
  });

  // Variant options
  const optionsEl = $("#product-options");
  optionsEl.innerHTML = product.variants
    .map(
      (variant, index) =>
        `<button type="button" class="option ${index === 0 ? "active" : ""}" data-option="${escapeHtml(variant)}">${escapeHtml(variant)}</button>`
    )
    .join("");

  optionsEl.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-option]");
    if (!btn) return;
    selectedVariant = btn.dataset.option;
    optionsEl.querySelectorAll("[data-option]").forEach((opt) => opt.classList.toggle("active", opt === btn));
  });

  // Quantity controls
  const qtyEl = $("#product-qty");
  document.querySelectorAll("[data-product-qty]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const maxStock = Math.max(1, product.stock);
      qty = Math.max(1, Math.min(maxStock, qty + Number(btn.dataset.productQty)));
      qtyEl.textContent = qty;
    });
  });

  // Purchase & Wishlist buttons
  const addBtn = $("#add-to-bag-btn");
  const buyBtn = $("#buy-now-btn");
  if (product.stock < 1) {
    addBtn.disabled = true;
    buyBtn.disabled = true;
  }

  addBtn?.addEventListener("click", () => {
    const result = addItemToCart(product, qty, selectedVariant);
    toast(result.ok ? "Added to your bag" : "Unavailable", result.message);
    if (result.ok && window.MiniLikhaCartPopup?.open) {
      window.MiniLikhaCartPopup.open();
    }
  });

  buyBtn?.addEventListener("click", () => {
    const result = addItemToCart(product, qty, selectedVariant);
    if (!result.ok) {
      toast("Unavailable", result.message);
      return;
    }
    window.location.href = LINKS.checkout;
  });

  const wishBtn = $("#wishlist-btn");
  let wishlist = readStorage(STORAGE_KEYS.wishlist, []).map(String);
  const syncWishBtn = () => {
    if (!wishBtn) return;
    const saved = wishlist.includes(String(product.id));
    wishBtn.classList.toggle("active", saved);
    wishBtn.setAttribute("aria-pressed", String(saved));
    wishBtn.innerHTML = icon("heart");
    wishBtn.dataset.tooltip = saved ? "Remove from wishlist" : "Add to wishlist";
  };
  syncWishBtn();

  document.addEventListener("click", (event) => {
    const wishTarget = event.target.closest("[data-wish], #wishlist-btn");
    if (!wishTarget) return;
    const id = String(wishTarget.dataset.wish || product.id);
    const saved = wishlist.includes(id);
    wishlist = saved ? wishlist.filter((x) => x !== id) : [...wishlist, id];
    writeStorage(STORAGE_KEYS.wishlist, wishlist);
    syncWishBtn();
    toast(saved ? "Removed from wishlist" : "Saved to wishlist");
  });

  // Share button
  $("#share-btn")?.addEventListener("click", async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: product.name, url: window.location.href });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(window.location.href);
        toast("Link copied", "Share it with someone special.");
      } else {
        toast("Share link", window.location.href);
      }
    } catch {
      // User cancelled share dialog
    }
  });

  // Reviews placeholder
  $("#reviews-list").innerHTML = `<div class="empty">
    <div class="empty-icon">♡</div>
    <h3>No reviews yet</h3>
    <p class="muted">Be the first to review this piece after your order arrives.</p>
  </div>`;

  // Related Products
  const related = products
    .filter((item) => String(item.id) !== String(product.id))
    .sort((a, b) => Number(b.category === product.category) - Number(a.category === product.category))
    .slice(0, 4);
  $("#related-grid").innerHTML = related.map((p) => miniCard(p, wishlist)).join("");

  // Recently Viewed
  const recentProducts = previousRecent
    .map((id) => products.find((p) => String(p.id) === String(id)))
    .filter(Boolean);
  if (recentProducts.length) {
    $("#recent-section")?.classList.remove("hidden");
    $("#recent-grid").innerHTML = recentProducts.map((p) => miniCard(p, wishlist)).join("");
  }
}

init();