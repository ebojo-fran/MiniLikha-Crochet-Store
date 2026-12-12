/**
 * MiniLikha — Home page (connected to Supabase)
 */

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

const LINKS = {
  product: (id) => `../individual-product/individual-product.html?id=${encodeURIComponent(id)}`,
  category: (name) => `../catalog/catalog.html?category=${encodeURIComponent(name)}`,
  login: "../login/login.html?next=home/home.html",
  profile: "../profile/profile.html",
  cart: "../cart/cart.html",
};

const STORAGE_KEYS = {
  cart: "minilikha_cart",
  wishlist: "minilikha_wishlist",
};

const $ = (selector) => document.querySelector(selector);

let store = {
  name: "MiniLikha",
  description: "Handmade crochet pieces crafted with care",
  story: "Handmade crochet accessories, plushies, and custom gifts made to order.",
  currency: "PHP",
  logoUrl: "assets/minilikha-logo.png",
  highlights: [
    { icon: "♡", title: "Thoughtfully handmade", text: "Every stitch has a story" },
    { icon: "⌖", title: "Made in Bacolod", text: "Supporting local makers" },
    { icon: "♢", title: "Gift-ready", text: "Packed with extra care" },
  ],
};

let session = {
  user: null,
  cartCount: 0,
  unreadNotifications: 0,
  wishlist: [],
};

let catalogCache = null;

/* -------------------------------------------------------------------- helpers */

const pick = (row, ...keys) => keys.map((k) => row?.[k]).find((v) => v !== undefined && v !== null);
const parseList = (value) => {
  if (Array.isArray(value)) return value;
  if (typeof value === "string" && value.trim().startsWith("[")) {
    try { return JSON.parse(value); } catch { return []; }
  }
  return typeof value === "string" && value ? value.split(",").map((s) => s.trim()).filter(Boolean) : [];
};

const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const safeUrl = (value) =>
  /^(https?:|\/|\.\.?\/|data:image\/)/i.test(String(value ?? "")) ? esc(value) : "";

const money = (value) => {
  try {
    return new Intl.NumberFormat("en-PH", {
      style: "currency",
      currency: store.currency || "PHP",
      maximumFractionDigits: 0,
    }).format(value || 0);
  } catch {
    return String(value ?? "");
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
    // ignore storage quota errors
  }
}

/* ---------------------------------------------------------------- data access */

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
    .filter((row) => String(pick(row, "product_status", "status") ?? "Active").toLowerCase() === "active")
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
        price: Number(pick(row, "product_price", "price") ?? 0),
        salePrice: Number(pick(row, "sale_price", "salePrice") ?? 0) || null,
        stock,
        customizable: Boolean(pick(row, "customizable", "is_customizable")),
        rating: pick(row, "rating", "average_rating"),
        variants,
        images,
        createdAt: pick(row, "created_at") ?? null,
      };
    });
}

async function fetchActiveProducts() {
  if (catalogCache) return catalogCache;
  if (!supabase) {
    throw new Error("Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in your Vite environment (.env.local).");
  }

  const [productsRes, finishedRes] = await Promise.all([
    supabase.from("product_management").select("*").order("product_id", { ascending: false }),
    supabase.from("finished_goods").select("id,product_id,variation_name,variation_quantity,variation_image"),
  ]);

  if (productsRes.error) throw productsRes.error;
  if (finishedRes.error) throw finishedRes.error;

  catalogCache = mapSupabaseProducts(productsRes.data, finishedRes.data);
  return catalogCache;
}

function pickProductOfTheDay(products) {
  if (!products.length) return null;
  const available = products.filter((p) => p.stock > 0);
  const pool = available.length ? available : products;
  const daySeed = Math.floor(Date.now() / 86_400_000);
  return pool[daySeed % pool.length];
}

function buildCategories(products) {
  const grouped = new Map();
  for (const p of products) {
    const name = p.category || "Uncategorized";
    const entry = grouped.get(name) || {
      id: name,
      name,
      icon: "🧶",
      imageUrl: p.images[0] || "",
      productCount: 0,
    };
    if (!entry.imageUrl && p.images[0]) entry.imageUrl = p.images[0];
    entry.productCount += 1;
    grouped.set(name, entry);
  }
  return Array.from(grouped.values()).sort((a, b) => a.name.localeCompare(b.name));
}

/* -------------------------------------------------------------------- icons */

const ICONS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0 0-7.8Z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  bag: '<path d="M6 8h12l1 13H5L6 8Z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/>',
  home: '<path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M9 20v-6h6v6"/>',
  shop: '<path d="M3 9l2-5h14l2 5"/><path d="M5 13v8h14v-8"/><path d="M9 21v-6h6v6"/>',
};
const icon = (name, size = 20) =>
  `<svg class="ui-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;

function toast(title, text = "") {
  const item = document.createElement("div");
  item.className = "toast";
  item.innerHTML = `<strong>${esc(title)}</strong>${text ? `<span>${esc(text)}</span>` : ""}`;
  $("#toasts").append(item);
  setTimeout(() => {
    item.style.opacity = "0";
    setTimeout(() => item.remove(), 250);
  }, 3200);
}

function stateBox(title, text, retryKey) {
  return `<div class="state-box"><h3>${esc(title)}</h3><p>${esc(text)}</p>${retryKey ? `<button class="btn secondary" type="button" data-retry="${retryKey}">Try again</button>` : ""}</div>`;
}

const skeletons = (count, className) =>
  Array.from({ length: count }, () => `<div class="skeleton ${className}" aria-hidden="true"></div>`).join("");

/* ------------------------------------------------------------------ rendering */

function renderStore() {
  const s = store;
  if (s.name) document.title = s.description ? `${s.name} | ${s.description}` : s.name;
  if (s.description) $("#meta-description").content = s.description;
  if (s.logoUrl) ["#store-logo", "#footer-logo"].forEach((id) => { $(id).src = s.logoUrl; });
  ["#store-logo", "#footer-logo"].forEach((id) => { $(id).alt = s.name || ""; });

  $("#footer-story").textContent = s.story || "";
  $("#footer-about").insertAdjacentHTML(
    "beforeend",
    (s.location ? `<span>${esc(s.location)}</span>` : "") + (s.owners ? `<span>Owned by ${esc(s.owners)}</span>` : "")
  );
  const phones = parseList(s.phones);
  $("#footer-contact").innerHTML = [
    ...phones.map((p, i) => `<a href="${i === 0 ? "tel" : "sms"}:${esc(p)}">${esc(p)}</a>`),
    s.facebook ? `<a href="https://facebook.com/${encodeURIComponent(s.facebook)}" target="_blank" rel="noreferrer">Facebook: ${esc(s.facebook)}</a>` : "",
    s.instagram ? `<a href="https://instagram.com/${encodeURIComponent(String(s.instagram).replace(/^@/, ""))}" target="_blank" rel="noreferrer">Instagram: ${esc(s.instagram)}</a>` : "",
  ].join("");
  $("#footer-copyright").textContent = s.name ? `© ${new Date().getFullYear()} ${s.name}` : "";

  const highlights = Array.isArray(s.highlights) ? s.highlights : [];
  $("#highlights").hidden = !highlights.length;
  $("#highlights").innerHTML = highlights
    .map((h) => `<div class="trust-item"><i class="trust-icon" aria-hidden="true">${esc(h.icon)}</i><span><strong>${esc(h.title)}</strong><br><small class="muted">${esc(h.text)}</small></span></div>`)
    .join("");
}

function renderSession() {
  const setCount = (el, n) => { el.textContent = n; el.hidden = !n; };
  setCount($("#cart-count"), Number(session.cartCount) || 0);
  setCount($("#notif-count"), Number(session.unreadNotifications) || 0);
  const loggedIn = Boolean(session.user);
  for (const link of [$("#account-link"), $("#mobile-account")]) link.href = loggedIn ? LINKS.profile : LINKS.login;
  $("#account-link").setAttribute("aria-label", loggedIn ? "My account" : "Log in");
  $("#mobile-account").lastChild.textContent = loggedIn ? "Profile" : "Login";
  document.querySelectorAll("[data-wish]").forEach((btn) => btn.setAttribute("aria-pressed", isSaved(btn.dataset.wish)));
}

const isSaved = (id) => (Array.isArray(session.wishlist) ? session.wishlist : []).map(String).includes(String(id));

function productCard(p) {
  const badges = [
    p.customizable ? '<span class="badge custom">Customizable</span>' : "",
    p.salePrice ? '<span class="badge sale">Sale</span>' : "",
    !p.customizable && p.stock > 0 && p.stock <= 5 ? '<span class="badge warning">Low stock</span>' : "",
    !p.customizable && p.stock < 1 ? '<span class="badge">Sold out</span>' : "",
  ].join("");
  return `<article class="product-card">
    <div class="product-media">
      <a href="${LINKS.product(p.id)}" aria-label="View ${esc(p.name)}">${p.images[0] ? `<img src="${safeUrl(p.images[0])}" alt="${esc(p.name)}" loading="lazy" decoding="async">` : ""}</a>
      <div class="product-badges">${badges}</div>
      <button class="icon-btn heart" type="button" data-wish="${esc(p.id)}" aria-pressed="${isSaved(p.id)}" aria-label="Save ${esc(p.name)} to wishlist">${icon("heart")}</button>
    </div>
    <div class="product-info">
      <div class="product-meta"><span>${esc(p.category)}</span>${p.rating ? `<span class="rating">★ ${esc(Number(p.rating).toFixed(1))}</span>` : ""}</div>
      <h3><a href="${LINKS.product(p.id)}">${esc(p.name)}</a></h3>
      <div class="price">${money(p.salePrice || p.price)}${p.salePrice ? `<del>${money(p.price)}</del>` : ""}</div>
    </div>
  </article>`;
}

const sections = {
  hero: {
    el: () => $("#hero"),
    loading: () => `<div><div class="skeleton skeleton-line" style="width:40%"></div><div class="skeleton skeleton-title"></div><div class="skeleton skeleton-line"></div><div class="skeleton skeleton-line" style="width:70%"></div></div><div class="skeleton skeleton-hero" aria-hidden="true"></div>`,
    load: async () => pickProductOfTheDay(await fetchActiveProducts()),
    render(p) {
      if (!p?.id) return stateBox("No featured piece yet", "Add an active product in Product Management to feature it here.");
      return `<div class="hero-copy">
          <span class="eyebrow">Product of the day</span>
          <h1 class="display" id="hero-title">${esc(p.name)}</h1>
          <p>${esc(p.description)}</p>
          <div class="hero-price">${money(p.salePrice || p.price)}${p.salePrice ? `<del>${money(p.price)}</del>` : ""}</div>
          <div class="hero-actions">
            <a class="btn" href="${LINKS.product(p.id)}">${p.customizable ? "Customize this piece" : "View this piece"}</a>
            ${p.customizable ? "" : `<button class="btn secondary" type="button" data-add="${esc(p.id)}" data-variant="${esc(p.variants[0] ?? "")}" ${p.stock < 1 ? "disabled" : ""}>${p.stock < 1 ? "Sold out" : "Add to bag"}</button>`}
          </div>
        </div>
        <div class="hero-media"><div class="hero-img-shell">${p.images[0] ? `<img class="hero-img" src="${safeUrl(p.images[0])}" alt="${esc(p.name)}" fetchpriority="high" decoding="async">` : '<div class="hero-img"></div>'}</div><div class="hero-note"><span class="eyebrow">Made by hand</span><br><strong>Never mass produced</strong></div></div>`;
    },
  },
  categories: {
    el: () => $("#categories"),
    loading: () => skeletons(4, "skeleton-category"),
    load: async () => buildCategories(await fetchActiveProducts()),
    render(items) {
      if (!items.length) return stateBox("No categories yet", "Categories added in Product Management will appear here.");
      return items.map((c) => `<a class="category" href="${LINKS.category(c.name)}">
        <span class="category-icon" aria-hidden="true">${c.imageUrl ? `<img src="${safeUrl(c.imageUrl)}" alt="">` : esc(c.icon)}</span>
        <h3>${esc(c.name)}</h3><small class="muted">${c.productCount} ${c.productCount === 1 ? "piece" : "pieces"}</small></a>`).join("");
    },
  },
  bestSellers: {
    el: () => $("#best-sellers"),
    loading: () => skeletons(4, "skeleton-card"),
    load: async () => {
      const products = await fetchActiveProducts();
      return [...products].sort((a, b) => b.stock - a.stock).slice(0, 4);
    },
    render: (items) => items.length ? items.map(productCard).join("") : stateBox("No best sellers yet", "Pieces will show here once added."),
  },
  newArrivals: {
    el: () => $("#new-arrivals"),
    loading: () => skeletons(4, "skeleton-card"),
    load: async () => (await fetchActiveProducts()).slice(0, 4),
    render: (items) => items.length ? items.map(productCard).join("") : stateBox("No products yet", "New pieces added in Product Management will show here."),
  },
};

async function loadSection(key) {
  const section = sections[key];
  const el = section.el();
  const busy = el.closest("[aria-busy]") || el;
  el.innerHTML = section.loading();
  busy.setAttribute("aria-busy", "true");
  try {
    el.innerHTML = section.render(await section.load());
  } catch (error) {
    console.error(error);
    el.innerHTML = stateBox("This section didn't load", error.message || "Could not connect to Supabase.", key);
  } finally {
    busy.setAttribute("aria-busy", "false");
  }
}

/* -------------------------------------------------------------------- actions */

function addToBag(button) {
  button.disabled = true;
  try {
    const productId = String(button.dataset.add);
    const variant = button.dataset.variant || "Default";
    const cart = readStorage(STORAGE_KEYS.cart, []);
    const existing = cart.find((item) => String(item.productId) === productId && (item.variant || "Default") === variant);
    if (existing) existing.qty = (Number(existing.qty) || 1) + 1;
    else cart.push({ productId, variant, qty: 1 });

    writeStorage(STORAGE_KEYS.cart, cart);
    session.cartCount = cart.reduce((sum, item) => sum + (Number(item.qty) || 1), 0);
    renderSession();
    toast("Added to your bag");
  } finally {
    button.disabled = false;
  }
}

function toggleWishlist(button) {
  const id = String(button.dataset.wish);
  const current = readStorage(STORAGE_KEYS.wishlist, []).map(String);
  const saved = !current.includes(id);
  const next = saved ? [...current, id] : current.filter((x) => x !== id);
  writeStorage(STORAGE_KEYS.wishlist, next);
  session.wishlist = next;
  renderSession();
  toast(saved ? "Saved to wishlist" : "Removed from wishlist");
}

document.addEventListener("click", (event) => {
  const add = event.target.closest("[data-add]");
  if (add) return addToBag(add);
  const wish = event.target.closest("[data-wish]");
  if (wish) return toggleWishlist(wish);
  const retry = event.target.closest("[data-retry]");
  if (retry) {
    catalogCache = null;
    return loadSection(retry.dataset.retry);
  }
  if (event.target.closest("[data-open-cart]")) {
    if (typeof window.openCart === "function") window.openCart();
    else location.href = LINKS.cart;
  }
});

/* ----------------------------------------------------------------------- init */

function drawIcons() {
  document.querySelectorAll("[data-icon]").forEach((el) => el.insertAdjacentHTML("afterbegin", icon(el.dataset.icon)));
}

async function init() {
  drawIcons();

  const savedCart = readStorage(STORAGE_KEYS.cart, []);
  session.cartCount = savedCart.reduce((sum, item) => sum + (Number(item.qty) || 1), 0);
  session.wishlist = readStorage(STORAGE_KEYS.wishlist, []);

  const storedCustomer = readStorage("minilikha_customer_session", null);
  session.user = storedCustomer?.customer_id ? storedCustomer : null;

  if (!session.user && supabase) {
    const { data } = await supabase.auth.getSession();
    session.user = data?.session?.user ?? null;
  }

  renderStore();
  renderSession();

  Object.keys(sections).forEach((key) => { sections[key].el().innerHTML = sections[key].loading(); });
  Object.keys(sections).forEach(loadSection);
}

init();