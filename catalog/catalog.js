/**
 * MiniLikha — Catalog page (connected to Supabase)
 */

import { createClient } from "@supabase/supabase-js";
import minilikhaLogoUrl from "../assets/minilikha-logo.png";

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

const PAGE_SIZE = 12;

const LINKS = {
  product: (id) => `../individual-product/individual-product.html?id=${encodeURIComponent(id)}`,
  login: "../login/login.html?next=catalog/catalog.html",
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
  story: "A small handmade business based in Bacolod City since February 2026, creating thoughtful pieces made to brighten ordinary and special days.",
  location: "Bacolod City, Negros Occidental, Philippines",
  facebook: "MiniLikha",
  instagram: "@mini_likha",
  currency: "PHP",
  logoUrl: minilikhaLogoUrl,
};

let session = {
  user: null,
  cartCount: 0,
  unreadNotifications: 0,
  wishlist: [],
};

let allProductsCache = null;

const params = new URLSearchParams(location.search);
const SORTS = ["newest", "best", "low", "high"];
const view = {
  category: params.get("category") || "",
  q: params.get("q") || "",
  sort: SORTS.includes(params.get("sort")) ? params.get("sort") : "newest",
  layout: "grid",
  page: 1,
  total: null,
  items: [],
  requestId: 0,
  loaded: false,
};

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

const ICONS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0 0-7.8Z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  bag: '<path d="M6 8h12l1 13H5L6 8Z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/>',
  home: '<path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M9 20v-6h6v6"/>',
  shop: '<path d="M3 9l2-5h14l2 5"/><path d="M5 13v8h14v-8"/><path d="M9 21v-6h6v6"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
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

const stateBox = (title, text, action = "") =>
  `<div class="state-box"><h3>${esc(title)}</h3><p>${esc(text)}</p>${action}</div>`;
const skeletons = (count, className) =>
  Array.from({ length: count }, () => `<div class="skeleton ${className}" aria-hidden="true"></div>`).join("");
const isSaved = (id) => (Array.isArray(session.wishlist) ? session.wishlist : []).map(String).includes(String(id));
const plural = (n) => `${n} ${n === 1 ? "piece" : "pieces"}`;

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
      };
    });
}

async function fetchCatalogProducts() {
  if (allProductsCache) return allProductsCache;
  if (!supabase) {
    throw new Error("Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in your Vite environment (.env.local).");
  }

  const [productsRes, finishedRes] = await Promise.all([
    supabase.from("product_management").select("*").order("product_id", { ascending: false }),
    supabase.from("finished_goods").select("id,product_id,variation_name,variation_quantity,variation_image"),
  ]);

  if (productsRes.error) throw productsRes.error;
  if (finishedRes.error) throw finishedRes.error;

  allProductsCache = mapSupabaseProducts(productsRes.data, finishedRes.data);
  return allProductsCache;
}

function effectivePrice(p) {
  return Number(p.salePrice || p.price || 0);
}

function queryProductsFromList(all, { category = view.category, q = view.q, sort = view.sort, page = 1, limit = PAGE_SIZE } = {}) {
  let filtered = [...all];

  if (category) {
    const targetCat = category.toLowerCase();
    if (targetCat === "__customizable__" || targetCat === "customizable") {
      filtered = filtered.filter((p) => Boolean(p.customizable));
    } else {
      filtered = filtered.filter((p) => String(p.category).toLowerCase() === targetCat);
    }
  }

  if (q) {
    const needle = q.toLowerCase();
    filtered = filtered.filter((p) =>
      String(p.name).toLowerCase().includes(needle) ||
      String(p.category).toLowerCase().includes(needle) ||
      String(p.description).toLowerCase().includes(needle)
    );
  }

  if (sort === "low") {
    filtered.sort((a, b) => effectivePrice(a) - effectivePrice(b));
  } else if (sort === "high") {
    filtered.sort((a, b) => effectivePrice(b) - effectivePrice(a));
  } else if (sort === "best") {
    filtered.sort((a, b) => (Number(b.stock) || 0) - (Number(a.stock) || 0));
  }

  const total = filtered.length;
  const maxItems = page * limit;
  const rows = filtered.slice(0, maxItems);
  return { rows, total };
}

/* ------------------------------------------------------------------ rendering */

function renderStore() {
  const s = store;
  updateTitle();
  if (s.description) $("#meta-description").content = s.description;
  if (s.logoUrl) ["#store-logo", "#footer-logo"].forEach((id) => {
    const img = $(id);
    if (img && !img.getAttribute("src")) img.src = s.logoUrl;
  });
  ["#store-logo", "#footer-logo"].forEach((id) => {
    const img = $(id);
    if (img) img.alt = s.name || "MiniLikha";
  });
  $("#footer-story").textContent = s.story || "";
  $("#footer-about").insertAdjacentHTML(
    "beforeend",
    (s.location ? `<span>${esc(s.location)}</span>` : "") + (s.owners ? `<span>Owned by ${esc(s.owners)}</span>` : "")
  );
  $("#footer-contact").innerHTML = [
    `<a href="../about/about.html#contact">Send us a message</a>`,
    s.facebook ? `<a href="https://facebook.com/${encodeURIComponent(s.facebook)}" target="_blank" rel="noreferrer">Facebook · ${esc(s.facebook)}</a>` : "",
    s.instagram ? `<a href="https://instagram.com/${encodeURIComponent(String(s.instagram).replace(/^@/, ""))}" target="_blank" rel="noreferrer">Instagram · ${esc(s.instagram)}</a>` : "",
  ].join("");
  $("#footer-copyright").textContent = s.name ? `© ${new Date().getFullYear()} ${s.name}` : "";
}

function renderSession() {
  const setCount = (el, n) => { if (!el) return; el.textContent = n; el.hidden = !n; };
  setCount($("#cart-count"), Number(session.cartCount) || 0);
  const loggedIn = Boolean(session.user);
  for (const link of [$("#account-link"), $("#mobile-account")]) if (link) link.href = loggedIn ? LINKS.profile : LINKS.login;
  $("#account-link")?.setAttribute("aria-label", loggedIn ? "My account" : "Log in");
  if ($("#mobile-account")?.lastChild) $("#mobile-account").lastChild.textContent = loggedIn ? "Profile" : "Login";
}

function updateTitle() {
  const isCustom = view.category === "__customizable__" || view.category.toLowerCase() === "customizable";
  const label = isCustom ? "Customizable" : view.category;
  const heading = isCustom ? "Customizable pieces" : (label || "Shop all handmade pieces");
  $("#page-title").textContent = heading;
  $("#crumb-current").textContent = label || "Shop";
  document.title = store.name ? `${label || "Shop"} | ${store.name}` : (label || "Shop");
}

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
    </div>
    <div class="product-info">
      <div class="product-meta"><span>${esc(p.category)}</span>${p.rating ? `<span class="rating">★ ${esc(Number(p.rating).toFixed(1))}</span>` : ""}</div>
      <h3><a href="${LINKS.product(p.id)}">${esc(p.name)}</a></h3>
      <p class="card-desc">${esc(p.description)}</p>
      <div class="price">${money(p.salePrice || p.price)}${p.salePrice ? `<del>${money(p.price)}</del>` : ""}</div>
      <div class="card-actions">${
        p.customizable
          ? `<a class="btn secondary" href="${LINKS.product(p.id)}">Customize piece</a>`
          : `<button class="btn secondary" type="button" data-add="${esc(p.id)}" data-variant="${esc(p.variants[0] ?? "")}" ${p.stock < 1 ? "disabled" : ""}>${p.stock < 1 ? "Sold out" : "Add to bag"}</button>`
      }</div>
    </div>
  </article>`;
}

function renderCategories(names) {
  const uniqueNames = [...new Set(names.filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const select = $("#category-filter");
  if (select) {
    const options = [
      { value: "", label: "All categories" },
      { value: "__customizable__", label: "Customizable" },
      ...uniqueNames.map((n) => ({ value: n, label: n })),
    ];
    select.innerHTML = options
      .map((opt) => `<option value="${esc(opt.value)}">${esc(opt.label)}</option>`)
      .join("");
    select.value = view.category.toLowerCase() === "customizable" ? "__customizable__" : view.category;
  }
}

function renderGrid() {
  const grid = $("#catalog");
  grid.className = "product-grid";
  grid.innerHTML = view.items.length
    ? view.items.map(productCard).join("")
    : stateBox(
        "No pieces found",
        view.q || view.category ? "Try another category or a different search." : "Products added in Product Management will appear here.",
        view.q || view.category ? '<button class="btn secondary" type="button" data-clear>Clear filters</button>' : ""
      );
  const count = view.total ?? view.items.length;
  $("#result-count").textContent = plural(count);
  const hasMore = view.total != null ? view.items.length < view.total : false;
  $("#load-more").hidden = !hasMore;
}

/* ------------------------------------------------------------------- loading */

async function loadCategories() {
  try {
    const products = await fetchCatalogProducts();
    renderCategories(products.map((p) => p.category));
  } catch (err) {
    console.error(err);
    renderCategories([]);
  }
}

async function loadProducts() {
  const id = ++view.requestId;
  const grid = $("#catalog");
  view.page = 1;
  view.items = [];
  view.total = null;
  grid.className = `product-grid ${view.layout === "list" ? "list" : ""}`;
  grid.innerHTML = skeletons(PAGE_SIZE / 2, "skeleton-card");
  $("#load-more").hidden = true;
  grid.setAttribute("aria-busy", "true");
  $("#load-more-btn").disabled = true;

  try {
    const all = await fetchCatalogProducts();
    if (id !== view.requestId) return;
    const { rows, total } = queryProductsFromList(all, {
      category: view.category,
      q: view.q,
      sort: view.sort,
      page: view.page,
      limit: PAGE_SIZE,
    });
    view.items = rows;
    view.total = total;
    view.loaded = true;
    renderGrid();
  } catch (error) {
    if (id !== view.requestId) return;
    console.error(error);
    grid.innerHTML = stateBox(
      "The catalog didn't load",
      error.message || "The store couldn't be reached. Check your connection and try again.",
      '<button class="btn secondary" type="button" data-retry>Try again</button>'
    );
  } finally {
    if (id === view.requestId) {
      grid.setAttribute("aria-busy", "false");
      $("#load-more-btn").disabled = false;
    }
  }
}

function loadMoreProducts() {
  if (!allProductsCache) return loadProducts();
  view.page += 1;
  const { rows, total } = queryProductsFromList(allProductsCache, {
    category: view.category,
    q: view.q,
    sort: view.sort,
    page: view.page,
    limit: PAGE_SIZE,
  });
  view.items = rows;
  view.total = total;
  renderGrid();
}

function syncUrl() {
  const next = new URLSearchParams();
  if (view.category) next.set("category", view.category);
  if (view.q) next.set("q", view.q);
  if (view.sort !== "newest") next.set("sort", view.sort);
  const qs = next.toString();
  history.replaceState({}, "", `${location.pathname}${qs ? `?${qs}` : ""}${location.hash}`);
}

function applyFilters() {
  syncUrl();
  updateTitle();
  const currentVal = view.category.toLowerCase() === "customizable" ? "__customizable__" : view.category;
  const select = $("#category-filter");
  if (select) select.value = currentVal;
  document.querySelectorAll("[data-filter]").forEach((chip) => chip.setAttribute("aria-pressed", chip.dataset.filter === currentVal));
  loadProducts();
}

/* --------------------------------------------------------------- search box */

let searchTimer;
let suggestId = 0;

function closeSuggestions() {
  const box = $("#suggestions");
  box.hidden = true;
  box.innerHTML = "";
}

async function showSuggestions(text) {
  const id = ++suggestId;
  const trimmed = text.trim();
  if (trimmed.length < 2) return closeSuggestions();
  try {
    const all = await fetchCatalogProducts();
    if (id !== suggestId) return;
    const { rows } = queryProductsFromList(all, { q: trimmed, sort: "newest", page: 1, limit: 5 });
    const box = $("#suggestions");
    box.hidden = !rows.length;
    box.innerHTML = rows
      .map((p) => `<button type="button" role="option" data-suggest="${esc(p.name)}">${p.images[0] ? `<img src="${safeUrl(p.images[0])}" alt="">` : ""}<span>${esc(p.name)}<br><small>${esc(p.category)} · ${money(p.salePrice || p.price)}</small></span></button>`)
      .join("");
  } catch {
    closeSuggestions();
  }
}

function onSearchInput(event) {
  const text = event.target.value;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    view.q = text.trim();
    applyFilters();
    showSuggestions(text);
  }, 300);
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

function clearFilters() {
  view.category = "";
  view.q = "";
  $("#search").value = "";
  applyFilters();
}

function toggleHeaderSearch(forceOpen) {
  const bar = $("#header-search-bar");
  if (!bar) return;
  const shouldOpen = typeof forceOpen === "boolean" ? forceOpen : bar.hidden;
  bar.hidden = !shouldOpen;
  if (shouldOpen) {
    setTimeout(() => $("#search")?.focus(), 20);
  } else {
    closeSuggestions();
  }
}

document.addEventListener("click", (event) => {
  const t = event.target;
  if (t.closest("[data-open-search]")) return toggleHeaderSearch();
  if (t.closest("[data-close-search]")) return toggleHeaderSearch(false);
  const add = t.closest("[data-add]");
  if (add) return addToBag(add);
  const wish = t.closest("[data-wish]");
  if (wish) return toggleWishlist(wish);
  const chip = t.closest("[data-filter]");
  if (chip) { view.category = chip.dataset.filter; return applyFilters(); }
  const suggestion = t.closest("[data-suggest]");
  if (suggestion) {
    $("#search").value = suggestion.dataset.suggest;
    view.q = suggestion.dataset.suggest;
    closeSuggestions();
    return applyFilters();
  }
  if (t.closest("[data-clear]")) return clearFilters();
  if (t.closest("[data-retry]")) {
    allProductsCache = null;
    return loadProducts();
  }
  if (t.closest("[data-open-cart]")) {
    if (typeof window.openCart === "function") window.openCart();
    else location.href = LINKS.cart;
  }
  if (!t.closest(".search-wrap")) closeSuggestions();
});

$("#toolbar").addEventListener("submit", (event) => { event.preventDefault(); });
$("#search-form")?.addEventListener("submit", (event) => { event.preventDefault(); closeSuggestions(); });
$("#search").addEventListener("input", onSearchInput);
$("#search").addEventListener("keydown", (event) => { if (event.key === "Escape") toggleHeaderSearch(false); });
$("#sort").addEventListener("change", (event) => { view.sort = event.target.value; applyFilters(); });
$("#category-filter").addEventListener("change", (event) => { view.category = event.target.value; applyFilters(); });
$("#load-more-btn").addEventListener("click", loadMoreProducts);

/* ----------------------------------------------------------------------- init */

async function init() {
  document.querySelectorAll("[data-icon]").forEach((el) => el.insertAdjacentHTML("afterbegin", icon(el.dataset.icon)));
  $("#search").value = view.q;
  $("#sort").value = view.sort;
  updateTitle();
  if (location.hash === "#search" || view.q) toggleHeaderSearch(true);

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

  loadCategories();
  loadProducts();
}

init();