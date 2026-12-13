/**
 * MiniLikha — Checkout Page (connected to Supabase)
 */

import { supabase } from "../supabaseClient.js";

const STORAGE_KEYS = {
  session: "minilikha_customer_session",
  cart: "minilikha_cart",
  checkoutItems: "minilikha_checkout_items",
  promo: "minilikha_promo",
  orders: "minilikha_orders",
};

const DEFAULT_SHIPPING = 85;

let user = null;
let profile = null;
let shippingFee = 45;
let selectedShippingId = "spx";
let activePromo = null;
let cartItems = [];
let finishedGoodsRows = [];

/* ----------------------------------------------------- Philippine Address & Courier Rates */

const BACOLOD_BARANGAYS = [
  "Alangilan", "Alijis", "Banago", "Bata", "Cabug", "Estefania", "Felisa",
  "Granada", "Handumanan", "Mandalagan", "Mansilingan", "Montevista",
  "Pahanocoy", "Punta Taytay", "Singcang-Airport", "Sum-ag", "Taculing",
  "Tangub", "Villamonte", "Vista Alegre",
  "Barangay 1", "Barangay 2", "Barangay 3", "Barangay 4", "Barangay 5",
  "Barangay 6", "Barangay 7", "Barangay 8", "Barangay 9", "Barangay 10",
  "Barangay 11", "Barangay 12", "Barangay 13", "Barangay 14", "Barangay 15",
  "Barangay 16", "Barangay 17", "Barangay 18", "Barangay 19", "Barangay 20",
  "Barangay 21", "Barangay 22", "Barangay 23", "Barangay 24", "Barangay 25",
  "Barangay 26", "Barangay 27", "Barangay 28", "Barangay 29", "Barangay 30",
  "Barangay 31", "Barangay 32", "Barangay 33", "Barangay 34", "Barangay 35",
  "Barangay 36", "Barangay 37", "Barangay 38", "Barangay 39", "Barangay 40",
  "Barangay 41",
];

const PH_ADDRESS_DATA = {
  "Region VI (Western Visayas)": {
    "Negros Occidental": {
      "Bacolod City": { postal: "6100", barangays: BACOLOD_BARANGAYS },
      "Talisay City": { postal: "6115", barangays: ["Zone 1", "Zone 2", "Zone 3", "Zone 4", "Zone 12", "Zone 15", "Bubog", "Cabatangan", "Concepcion", "Dos Hermanas", "Efigenio Lizares", "Matab-ang"] },
      "Silay City": { postal: "6116", barangays: ["Bagtic", "Balaring", "Barangay I", "Barangay II", "Barangay III", "Barangay IV", "Barangay V", "E. Lopez", "Guinhalaran", "Hawaiian", "Mambulac", "Rizal"] },
      "Bago City": { postal: "6101", barangays: ["Abuanan", "Alianza", "Atipuluan", "Bacong-Montilla", "Bagroy", "Balingasag", "Binubuhan", "Busay", "Calumangan", "Lag-asan", "Ma-ao", "Poblacion", "Sampinit", "Taloc"] },
      "Murcia": { postal: "6129", barangays: ["Alegria", "Amayco", "Blumentritt", "Buenavista", "Caliban", "Canlandog", "Cansilayan", "Damsite", "Iglau-an", "Lopez Jaena", "Minoyan", "Poblacion"] },
      "Kabankalan City": { postal: "6111", barangays: ["Bantayan", "Binicuil", "Camansi", "Camingawan", "Hilamonan", "Oringao", "Poblacion 1", "Poblacion 2", "Salong", "Tabugon"] },
      "Cadiz City": { postal: "6121", barangays: ["Andres Bonifacio", "Banquerohan", "Burgos", "Cabahug", "Daga", "Luna", "Zone 1", "Zone 2", "Zone 3", "Zone 4"] },
      "San Carlos City": { postal: "6127", barangays: ["Bagonbon", "Buluangan", "Codcod", "Ermita", "Guadalupe", "Nataban", "Palampas", "Poblacion I", "Poblacion II", "Prosperidad", "Punao", "Rizal"] },
      "Victorias City": { postal: "6119", barangays: ["Barangay I", "Barangay II", "Barangay III", "Barangay IV", "Barangay V", "Barangay VI", "Barangay XIII", "Daan Banwa", "Estado"] },
    },
    "Iloilo": {
      "Iloilo City": { postal: "5000", barangays: ["Arevalo", "City Proper", "Jaro", "La Paz", "Lapuz", "Mandurriao", "Molo"] },
      "Oton": { postal: "5020", barangays: ["Abilay Norte", "Alegria", "Buray", "Cagbang", "Poblacion East", "Poblacion North", "Poblacion South", "Poblacion West"] },
      "Pavia": { postal: "5001", barangays: ["Aganan", "Amparo", "Anilao", "Balabag", "Cabugao Norte", "Jibao-an", "Mali-ao", "Pagsanga-an", "Poblacion", "Ungka I", "Ungka II"] },
    },
    "Aklan": {
      "Kalibo": { postal: "5600", barangays: ["Andagao", "Bachaw Norte", "Briones", "Buswang New", "Buswang Old", "Estancia", "Linabuan Norte", "Poblacion"] },
      "Malay": { postal: "5608", barangays: ["Balabag (Boracay)", "Manoc-Manoc (Boracay)", "Yapak (Boracay)", "Caticlan", "Poblacion"] },
    },
    "Capiz": {
      "Roxas City": { postal: "5800", barangays: ["Banica", "Baybay", "Culasi", "Dayao", "Lawa-an", "Poblacion I", "Poblacion II", "Tanque", "Tiza"] },
    },
    "Antique": {
      "San Jose de Buenavista": { postal: "5700", barangays: ["Atabay", "Badiang", "Barangay 1", "Barangay 2", "Barangay 3", "Funda-Dalipe", "Madrangca", "San Pedro"] },
    },
    "Guimaras": {
      "Jordan": { postal: "5045", barangays: ["Alaguisoc", "Balcon Melliza", "Bugnay", "Buluangan", "Espinosa", "Hoskyn", "Poblacion", "Rizal", "San Miguel"] },
    },
  },
  "Region VII (Central Visayas)": {
    "Cebu": {
      "Cebu City": { postal: "6000", barangays: ["Apas", "Banilad", "Capitol Site", "Guadalupe", "Kamputhaw", "Kasambagan", "Lahug", "Mabolo", "Pardo", "Talamban"] },
      "Mandaue City": { postal: "6014", barangays: ["Alang-alang", "Bakilid", "Banilad", "Cabancalan", "Centro", "Guizo", "Subangdaku", "Tipolo"] },
      "Lapu-Lapu City": { postal: "6015", barangays: ["Agus", "Babag", "Bankal", "Basak", "Gun-ob", "Mactan", "Maribago", "Marigondon", "Pajac", "Poblacion", "Pusok"] },
    },
    "Negros Oriental": {
      "Dumaguete City": { postal: "6200", barangays: ["Bagacay", "Bantayan", "Batinguel", "Calindagan", "Daro", "Piapi", "Poblacion 1", "Poblacion 2", "Poblacion 3", "Pulantubig"] },
    },
    "Bohol": {
      "Tagbilaran City": { postal: "6300", barangays: ["Bool", "Booy", "Cabawan", "Cogon", "Dampas", "Dao", "Manga", "Mansasa", "Poblacion I", "Poblacion II", "Taloto", "Ubujan"] },
    },
  },
  "NCR (Metro Manila)": {
    "Metro Manila": {
      "Quezon City": { postal: "1100", barangays: ["Bagumbayan", "Batasan Hills", "Commonwealth", "Cubao", "Diliman", "Kamuning", "Loyola Heights", "Novaliches Proper", "Project 6", "Teachers Village"] },
      "Manila": { postal: "1000", barangays: ["Binondo", "Ermita", "Intramuros", "Malate", "Paco", "Pandacan", "Quiapo", "Sampaloc", "San Miguel", "Santa Cruz", "Tondo"] },
      "Makati": { postal: "1200", barangays: ["Bangkal", "Bel-Air", "Guadalupe Nuevo", "Legazpi Village", "Magallanes", "Poblacion", "Salcedo Village", "San Antonio", "San Lorenzo", "Urdaneta"] },
      "Taguig": { postal: "1630", barangays: ["Bagumbayan", "Bambang", "Fort Bonifacio (BGC)", "Lower Bicutan", "Pinagsama", "Signal Village", "Upper Bicutan", "Ususan", "Western Bicutan"] },
      "Pasig": { postal: "1600", barangays: ["Bagong Ilog", "Caniogan", "Kapitolyo", "Manggahan", "Maybunga", "Oranbo", "Pinagbuhatan", "Rosario", "San Antonio", "Santolan", "Ugong"] },
      "Pasay": { postal: "1300", barangays: ["Baclaran", "Malibay", "Mall of Asia Complex", "Newport", "San Isidro", "San Jose", "San Rafael", "Villamor"] },
      "Parañaque": { postal: "1700", barangays: ["BF Homes", "Don Bosco", "La Huerta", "Marcelo Green", "Moonwalk", "San Antonio", "San Dionisio", "San Isidro", "Sucat", "Tambo"] },
      "Mandaluyong": { postal: "1550", barangays: ["Addition Hills", "Barangka Drive", "Highway Hills", "Hulo", "Malamig", "Plainview", "Wack-Wack Greenhills"] },
      "San Juan": { postal: "1500", barangays: ["Addition Hills", "Greenhills", "Kabayanan", "Little Baguio", "Maytunas", "Salapan", "West Crame"] },
      "Las Piñas": { postal: "1740", barangays: ["Almanza Uno", "Almanza Dos", "BF International", "Pamplona Uno", "Pilar", "Pulang Lupa", "Talon Uno", "Talon Dos", "Zapote"] },
      "Muntinlupa": { postal: "1770", barangays: ["Alabang", "Ayala Alabang", "Bayanan", "Buli", "Cupang", "Poblacion", "Putatan", "Sucat", "Tunasan"] },
      "Marikina": { postal: "1800", barangays: ["Barangka", "Concepcion Uno", "Concepcion Dos", "Fortune", "Industrial Valley", "Marikina Heights", "Nangka", "Parang", "San Roque", "Santa Elena"] },
      "Caloocan": { postal: "1400", barangays: ["Bagong Barrio", "Bagong Silang", "Camarin", "Grace Park East", "Grace Park West", "Maypajo", "Sangandaan"] },
    },
  },
  "Region IV-A (CALABARZON)": {
    "Cavite": {
      "Bacoor": { postal: "4102", barangays: ["Aniban", "Bayanan", "Habay", "Mambog", "Molino I", "Molino II", "Molino III", "Molino IV", "Niog", "Panapaan", "Talaba", "Zapote"] },
      "Imus": { postal: "4103", barangays: ["Alapan", "Anabu I", "Anabu II", "Bayan Luma", "Bucandala", "Carsadang Bago", "Malagasang", "Medicion", "Poblacion", "Tanzang Luma"] },
      "Dasmariñas": { postal: "4114", barangays: ["Burol", "Langkaan", "Paliparan", "Sabang", "Salawag", "Salitran", "Sampaloc", "San Agustin", "Zone I", "Zone II"] },
      "Tagaytay City": { postal: "4120", barangays: ["Asisan", "Kaybagal South", "Maharlika East", "Maharlika West", "Maitim 2nd East", "Mendez Crossing", "San Jose", "Silang Junction", "Sungay", "Tolentino"] },
    },
    "Laguna": {
      "Santa Rosa": { postal: "4026", barangays: ["Balibago", "Dila", "Dita", "Don Jose", "Ibaba", "Labas", "Macabling", "Malitlit", "Market Area", "Pooc", "Pulong Santa Cruz", "Tagapo"] },
      "Calamba": { postal: "4027", barangays: ["Banadero", "Banlic", "Bucal", "Canlubang", "Halang", "Lecheria", "Looc", "Parian", "Poblacion", "Real", "Turbina"] },
      "Biñan": { postal: "4024", barangays: ["Biñan Poblacion", "Canlalay", "De La Paz", "Ganado", "Langkiwa", "Loma", "Malaban", "Mamplasan", "Platero", "San Antonio", "San Vicente", "Santo Tomas"] },
    },
    "Rizal": {
      "Antipolo City": { postal: "1870", barangays: ["Beverly Hills", "Cupang", "Dalig", "Dela Paz", "Inarawan", "Mambugan", "Mayamot", "San Isidro", "San Jose", "San Luis", "San Roque", "Santa Cruz"] },
      "Cainta": { postal: "1900", barangays: ["San Andres", "San Isidro", "San Juan", "San Roque", "Santa Rosa", "Santo Domingo", "Santo Niño"] },
    },
    "Batangas": {
      "Batangas City": { postal: "4200", barangays: ["Alangilan", "Balagtas", "Bolbok", "Calicanto", "Cuta", "Kumintang Ibaba", "Kumintang Ilaya", "Pallocan", "Poblacion", "Santa Rita"] },
      "Lipa City": { postal: "4217", barangays: ["Antipolo del Norte", "Balintawak", "Banaybanay", "Marawoy", "Mataas na Lupa", "Poblacion", "Sabang", "Tambo"] },
    },
  },
  "Region III (Central Luzon)": {
    "Bulacan": {
      "Malolos": { postal: "3000", barangays: ["Anilao", "Atlag", "Bagna", "Bulihan", "Catmon", "Dakila", "Guinhawa", "Liang", "Lugam", "Mojon", "San Vicente", "Sumapang Matanda"] },
      "San Jose del Monte": { postal: "3023", barangays: ["Bagong Buhay", "Citrus", "Dulong Bayan", "Francisco Homes", "Gaya-gaya", "Graceville", "Muzon", "Poblacion", "San Manuel", "Tungkong Mangga"] },
    },
    "Pampanga": {
      "Angeles City": { postal: "2009", barangays: ["Anunas", "Balibago", "Cutcut", "Lourdes Sur", "Malabanias", "Pandan", "Pulung Maragul", "San Nicolas", "Santo Domingo", "Santo Rosario"] },
      "San Fernando": { postal: "2000", barangays: ["Del Pilar", "Dolores", "Maimpis", "San Agustin", "San Isidro", "San Jose", "San Nicolas", "Santa Lucia", "Santo Rosario", "Sindalan"] },
    },
  },
  "Region XI (Davao Region)": {
    "Davao del Sur": {
      "Davao City": { postal: "8000", barangays: ["Agdao", "Bajada", "Buhangin", "Calinan", "Lanang", "Ma-a", "Matina Crossing", "Mintal", "Obrero", "Poblacion", "Talomo", "Toril"] },
    },
  },
  "Region X (Northern Mindanao)": {
    "Misamis Oriental": {
      "Cagayan de Oro City": { postal: "9000", barangays: ["Balulang", "Bulua", "Carmen", "Cugman", "Gusa", "Kauswagan", "Lapasan", "Lumbia", "Macasandig", "Nazareth", "Patag", "Poblacion"] },
    },
  },
  "CAR (Cordillera Administrative Region)": {
    "Benguet": {
      "Baguio City": { postal: "2600", barangays: ["Aurora Hill", "Bakakeng", "Burnham-Legarda", "Camp 7", "Camp 8", "Engineers Hill", "Gibraltar", "Irisan", "Loakan", "Mines View", "Pacdal", "Session Road"] },
    },
  },
};

function getShippingZone(region, province, city) {
  const r = String(region || "").toLowerCase();
  const p = String(province || "").toLowerCase();
  const c = String(city || "").toLowerCase();

  if (c.includes("bacolod")) {
    return { key: "bacolod", label: "Within Bacolod City" };
  }
  if (p.includes("negros occidental")) {
    return { key: "negros", label: "Within Negros Occidental" };
  }
  if (r.includes("visayas")) {
    return { key: "visayas", label: "Visayas Regional" };
  }
  if (r.includes("mindanao") || r.includes("davao")) {
    return { key: "mindanao", label: "Mindanao Inter-Island" };
  }
  return { key: "luzon", label: "NCR / Luzon Inter-Island" };
}

function getCourierOptionsForZone(zoneKey) {
  const table = {
    bacolod: {
      spx: { fee: 45, eta: "1–2 business days" },
      jnt: { fee: 55, eta: "1–2 business days" },
      lbc: { fee: 95, eta: "1–2 business days" },
    },
    negros: {
      spx: { fee: 60, eta: "2–3 business days" },
      jnt: { fee: 70, eta: "2–3 business days" },
      lbc: { fee: 115, eta: "1–3 business days" },
    },
    visayas: {
      spx: { fee: 85, eta: "3–5 business days" },
      jnt: { fee: 95, eta: "3–4 business days" },
      lbc: { fee: 145, eta: "2–4 business days" },
    },
    luzon: {
      spx: { fee: 115, eta: "4–7 business days" },
      jnt: { fee: 125, eta: "4–6 business days" },
      lbc: { fee: 185, eta: "3–5 business days" },
    },
    mindanao: {
      spx: { fee: 125, eta: "5–8 business days" },
      jnt: { fee: 135, eta: "5–7 business days" },
      lbc: { fee: 195, eta: "3–6 business days" },
    },
  };
  const rates = table[zoneKey] || table.bacolod;
  return [
    { id: "spx", name: "SPX Express", desc: "Standard nationwide courier", ...rates.spx },
    { id: "jnt", name: "J&T Express", desc: "Fast door-to-door parcel delivery", ...rates.jnt },
    { id: "lbc", name: "LBC Express", desc: "Priority express & nationwide branches", ...rates.lbc },
  ];
}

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

const VAT_RATE = 0.12;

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

  // Load selected checkout items (or fall back to selected items in cart)
  const selectedCheckout = readStorage(STORAGE_KEYS.checkoutItems, null);
  const fullCart = readStorage(STORAGE_KEYS.cart, []);
  const rawCart =
    Array.isArray(selectedCheckout) && selectedCheckout.length
      ? selectedCheckout
      : (Array.isArray(fullCart) ? fullCart : []).filter((i) => i.selected !== false);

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

const AUTO_DISCOUNT_THRESHOLD = 1000;
const AUTO_DISCOUNT_RATE = 0.10;

function calcTotals() {
  const subtotal = cartItems.reduce(
    (sum, item) => sum + (item.product.salePrice || item.product.price) * item.qty,
    0
  );
  const hasAutoDiscount = subtotal > AUTO_DISCOUNT_THRESHOLD;
  const discount = hasAutoDiscount
    ? Number((subtotal * AUTO_DISCOUNT_RATE).toFixed(2))
    : 0;
  const taxable = Math.max(0, subtotal - discount);
  const vat = Number((taxable * VAT_RATE).toFixed(2));
  const shipping = subtotal > 0 ? shippingFee : 0;
  const total = Number((taxable + vat + shipping).toFixed(2));
  return { subtotal, discount, hasAutoDiscount, vat, shipping, total };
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
  const savedAddr = String(profile?.customer_address || "");
  const addrParts = savedAddr.split(",").map((s) => s.trim());
  const defaults = {
    name: profile?.customer_name || "",
    phone: profile?.customer_number || "",
    street: addrParts[0] || "",
    barangay: (addrParts[1] || "").replace(/^Brgy\.?\s*/i, ""),
    city: addrParts[2] || "Bacolod City",
    province: addrParts[3] || "Negros Occidental",
    postal: (addrParts.find((p) => /^\d{4}/.test(p)) || "6100").slice(0, 4),
    note: "",
  };

  // Detect matching Region / Province / City from saved address
  let initialRegion = "Region VI (Western Visayas)";
  let initialProvince = "Negros Occidental";
  let initialCity = "Bacolod City";
  for (const [rName, provs] of Object.entries(PH_ADDRESS_DATA)) {
    for (const [pName, cities] of Object.entries(provs)) {
      if (savedAddr.toLowerCase().includes(pName.toLowerCase())) {
        initialRegion = rName;
        initialProvince = pName;
        for (const cName of Object.keys(cities)) {
          if (savedAddr.toLowerCase().includes(cName.toLowerCase())) {
            initialCity = cName;
            break;
          }
        }
      }
    }
  }

  $("#checkout-root").innerHTML = `
    <form id="checkout-form" class="checkout-layout">
      <div class="card checkout-panel">
        <!-- 1. Recipient Details -->
        <section class="checkout-section">
          <div class="checkout-section-head">
            <h2>1. Recipient details</h2>
            <span class="muted" style="font-size:.78rem">Who will receive this order</span>
          </div>
          <div class="form-grid">
            <div class="field">
              <label for="co-name">Recipient full name</label>
              <input id="co-name" name="name" value="${esc(defaults.name)}" required autocomplete="name" placeholder="Juan Dela Cruz" />
            </div>
            <div class="field">
              <label for="co-phone">Mobile number</label>
              <input id="co-phone" name="phone" value="${esc(defaults.phone)}" required inputmode="tel" placeholder="09XX XXX XXXX" />
            </div>
          </div>
        </section>

        <!-- 2. Philippine Delivery Address -->
        <section class="checkout-section" id="address-section">
          <div class="checkout-section-head">
            <h2>2. Delivery address</h2>
            <span class="zone-pill">Philippines</span>
          </div>
          <div class="form-grid">
            <div class="field">
              <label for="co-region">Region</label>
              <select id="co-region" name="region" required></select>
            </div>
            <div class="field">
              <label for="co-province">Province</label>
              <select id="co-province" name="province" required></select>
            </div>
            <div class="field">
              <label for="co-city">City / Municipality</label>
              <select id="co-city" name="city" required></select>
            </div>
            <div class="field">
              <label for="co-barangay">Barangay</label>
              <select id="co-barangay" name="barangay" required></select>
            </div>
            <div class="field full">
              <label for="co-street">House / Unit No., Street, Subdivision</label>
              <input id="co-street" name="street" value="${esc(defaults.street)}" required placeholder="e.g. Blk 4 Lot 12, Lacson Street" />
            </div>
            <div class="field">
              <label for="co-postal">Postal code</label>
              <input id="co-postal" name="postal" value="${esc(defaults.postal)}" required inputmode="numeric" />
            </div>
            <div class="field">
              <label for="co-note">Landmark / Order note</label>
              <input id="co-note" name="note" value="${esc(defaults.note)}" placeholder="Gift message or delivery landmark" />
            </div>
          </div>
        </section>

        <!-- 3. Shipping Options -->
        <section class="checkout-section">
          <div class="checkout-section-head">
            <h2>3. Shipping option</h2>
            <span class="zone-pill" id="shipping-zone-label">Within Bacolod City</span>
          </div>
          <div class="shipping-options" id="shipping-options"></div>
        </section>

        <!-- 4. Payment Method -->
        <section class="checkout-section">
          <div class="checkout-section-head">
            <h2>4. Payment method</h2>
            <span class="muted" style="font-size:.78rem">Select how you'd like to pay</span>
          </div>
          <div>
            <label class="payment-option">
              <input type="radio" name="payment" value="Cash on Delivery" required checked />
              <span><strong>Cash on Delivery</strong><br /><small class="muted">Pay in cash when your handmade order arrives</small></span>
            </label>
            <label class="payment-option">
              <input type="radio" name="payment" value="GCash" />
              <span><strong>GCash</strong><br /><small class="muted">Pay securely via your GCash e-wallet</small></span>
            </label>
            <label class="payment-option">
              <input type="radio" name="payment" value="Maya" />
              <span><strong>Maya (PayMaya)</strong><br /><small class="muted">Fast payment via Maya mobile wallet</small></span>
            </label>
            <label class="payment-option">
              <input type="radio" name="payment" value="Credit / Debit Card" />
              <span><strong>Credit / Debit Card</strong><br /><small class="muted">Visa, Mastercard, or JCB</small></span>
            </label>
            <label class="payment-option">
              <input type="radio" name="payment" value="Bank Transfer" />
              <span><strong>Online Bank Transfer</strong><br /><small class="muted">BDO, BPI, UnionBank, Metrobank &amp; InstaPay</small></span>
            </label>
            <label class="payment-option">
              <input type="radio" name="payment" value="ShopeePay / QRPh" />
              <span><strong>ShopeePay / QRPh</strong><br /><small class="muted">Pay using ShopeePay or any QRPh-enabled app</small></span>
            </label>

            <div id="payment-details-host"></div>
          </div>
          <p id="checkout-error" class="error-text" role="alert"></p>
        </section>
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
        <div id="summary-totals"></div>
        <button class="btn" type="submit" id="place-order-btn">Place order</button>
        <p class="summary-note">By placing your order, you agree to our handmade lead times and policies.</p>
      </aside>
    </form>`;

  const form = $("#checkout-form");
  const regionEl = $("#co-region");
  const provinceEl = $("#co-province");
  const cityEl = $("#co-city");
  const barangayEl = $("#co-barangay");
  const postalEl = $("#co-postal");

  const setSelectOptions = (el, list, selected) => {
    el.innerHTML = list
      .map((item) => `<option value="${esc(item)}" ${item === selected ? "selected" : ""}>${esc(item)}</option>`)
      .join("");
  };

  const renderShippingAndTotals = () => {
    const zone = getShippingZone(regionEl.value, provinceEl.value, cityEl.value);
    const options = getCourierOptionsForZone(zone.key);
    const chosen = options.find((o) => o.id === selectedShippingId) || options[0];
    selectedShippingId = chosen.id;
    shippingFee = chosen.fee;

    $("#shipping-zone-label").textContent = zone.label;
    $("#shipping-options").innerHTML = options
      .map(
        (opt) => `<label class="shipping-option">
          <span class="shipping-option-left">
            <input type="radio" name="shippingMethod" value="${esc(opt.id)}" ${opt.id === selectedShippingId ? "checked" : ""} />
            <span>
              <strong>${esc(opt.name)}</strong><br />
              <small class="muted">${esc(opt.desc)}</small>
            </span>
          </span>
          <span class="shipping-option-right">
            <span class="shipping-fee-tag">${money(opt.fee)}</span>
            <span class="shipping-eta-tag">${esc(opt.eta)}</span>
          </span>
        </label>`
      )
      .join("");

    const sum = calcTotals();
    const amountNeeded = Math.max(0, Number((AUTO_DISCOUNT_THRESHOLD + 0.01 - sum.subtotal).toFixed(2)));
    $("#summary-totals").innerHTML = `
      <div class="summary-row"><span>Subtotal</span><strong>${money(sum.subtotal)}</strong></div>
      ${
        sum.hasAutoDiscount
          ? `<div class="summary-row discount-row"><span>10% Discount (Orders &gt; ₱1,000)</span><strong>−${money(sum.discount)}</strong></div>`
          : `<div class="discount-hint">Add ${money(amountNeeded)} more to unlock an automatic 10% discount!</div>`
      }
      <div class="summary-row"><span>VAT (12%)</span><strong>${money(sum.vat)}</strong></div>
      <div class="summary-row">
        <span>Shipping (${esc(chosen.name)})</span>
        <strong>${money(sum.shipping)}</strong>
      </div>
      <div class="summary-row" style="font-size:.82rem;color:var(--muted)">
        <span>Est. delivery</span>
        <span>${esc(chosen.eta)}</span>
      </div>
      <div class="summary-row summary-total"><span>Total</span><strong>${money(sum.total)}</strong></div>`;
  };

  const populateProvinces = (prefProv = "") => {
    const provs = Object.keys(PH_ADDRESS_DATA[regionEl.value] || {});
    const chosenProv = provs.includes(prefProv) ? prefProv : provs[0] || "";
    setSelectOptions(provinceEl, provs, chosenProv);
    populateCities(chosenProv === initialProvince ? initialCity : "");
  };

  const populateCities = (prefCity = "") => {
    const cities = Object.keys(PH_ADDRESS_DATA[regionEl.value]?.[provinceEl.value] || {});
    const chosenCity = cities.includes(prefCity) ? prefCity : cities[0] || "";
    setSelectOptions(cityEl, cities, chosenCity);
    populateBarangays();
  };

  const populateBarangays = () => {
    const cityData = PH_ADDRESS_DATA[regionEl.value]?.[provinceEl.value]?.[cityEl.value];
    const brgys = cityData?.barangays || ["Poblacion"];
    const matchedBrgy =
      brgys.find((b) => b.toLowerCase() === defaults.barangay.toLowerCase()) ||
      brgys.find((b) => b.toLowerCase() === `barangay ${defaults.barangay.toLowerCase()}`) ||
      brgys[0];
    setSelectOptions(barangayEl, brgys, matchedBrgy);
    if (postalEl && cityData?.postal) postalEl.value = cityData.postal;
    renderShippingAndTotals();
  };

  setSelectOptions(regionEl, Object.keys(PH_ADDRESS_DATA), initialRegion);
  populateProvinces(initialProvince);

  regionEl.addEventListener("change", () => populateProvinces());
  provinceEl.addEventListener("change", () => populateCities());
  cityEl.addEventListener("change", () => populateBarangays());

  $("#shipping-options").addEventListener("change", (e) => {
    const radio = e.target.closest('input[name="shippingMethod"]');
    if (!radio) return;
    selectedShippingId = radio.value;
    renderShippingAndTotals();
  });

  const renderPaymentInputs = (method) => {
    const host = $("#payment-details-host");
    if (!host) return;
    if (method === "Cash on Delivery") {
      host.innerHTML = "";
      return;
    }

    if (method === "GCash") {
      host.innerHTML = `<div class="payment-details-panel">
        <div class="payment-details-head">
          <span><strong>GCash Payment</strong> · Send to MiniLikha (0917 123 4567)</span>
          <span class="payment-badge">Instant E-Wallet</span>
        </div>
        <div class="form-grid">
          <div class="field">
            <label for="pay-gcash-num">GCash Mobile Number</label>
            <input id="pay-gcash-num" name="payPhone" inputmode="tel" placeholder="09XX XXX XXXX" required />
          </div>
          <div class="field">
            <label for="pay-gcash-name">GCash Account Name</label>
            <input id="pay-gcash-name" name="payAccountName" placeholder="Juan Dela Cruz" required />
          </div>
          <div class="field full">
            <label for="pay-gcash-ref">GCash Reference Number</label>
            <input id="pay-gcash-ref" name="payRef" placeholder="e.g. 9012 345 678901" required />
          </div>
          <div class="field full">
            <label for="proof-file">Upload Payment Screenshot (Optional)</label>
            <input type="file" id="proof-file" accept="image/*" />
          </div>
        </div>
      </div>`;
      return;
    }

    if (method === "Maya") {
      host.innerHTML = `<div class="payment-details-panel">
        <div class="payment-details-head">
          <span><strong>Maya Payment</strong> · Send to MiniLikha (0918 765 4321)</span>
          <span class="payment-badge">Maya Wallet</span>
        </div>
        <div class="form-grid">
          <div class="field">
            <label for="pay-maya-num">Maya Mobile Number</label>
            <input id="pay-maya-num" name="payPhone" inputmode="tel" placeholder="09XX XXX XXXX" required />
          </div>
          <div class="field">
            <label for="pay-maya-name">Maya Account Name</label>
            <input id="pay-maya-name" name="payAccountName" placeholder="Juan Dela Cruz" required />
          </div>
          <div class="field full">
            <label for="pay-maya-ref">Maya Reference / Transaction ID</label>
            <input id="pay-maya-ref" name="payRef" placeholder="e.g. MYA-2026-849201" required />
          </div>
          <div class="field full">
            <label for="proof-file">Upload Payment Screenshot (Optional)</label>
            <input type="file" id="proof-file" accept="image/*" />
          </div>
        </div>
      </div>`;
      return;
    }

    if (method === "Credit / Debit Card") {
      host.innerHTML = `<div class="payment-details-panel">
        <div class="payment-details-head">
          <span><strong>Card Details</strong> · Encrypted checkout</span>
          <span class="payment-badge">Visa · Mastercard</span>
        </div>
        <div class="form-grid">
          <div class="field full">
            <label for="pay-card-name">Cardholder Name</label>
            <input id="pay-card-name" name="cardHolder" placeholder="Name printed on card" autocomplete="cc-name" required />
          </div>
          <div class="field full">
            <label for="pay-card-num">Card Number</label>
            <input id="pay-card-num" name="cardNumber" inputmode="numeric" maxlength="19" placeholder="1234 5678 9012 3456" autocomplete="cc-number" required />
          </div>
          <div class="field">
            <label for="pay-card-exp">Expiry Date (MM/YY)</label>
            <input id="pay-card-exp" name="cardExpiry" inputmode="numeric" maxlength="5" placeholder="MM/YY" autocomplete="cc-exp" required />
          </div>
          <div class="field">
            <label for="pay-card-cvv">CVV / CVC</label>
            <input id="pay-card-cvv" name="cardCvv" type="password" inputmode="numeric" maxlength="4" placeholder="•••" autocomplete="cc-csc" required />
          </div>
        </div>
      </div>`;

      // Auto-format card number & expiry
      const cardInput = $("#pay-card-num");
      cardInput?.addEventListener("input", () => {
        const digits = cardInput.value.replace(/\D/g, "").slice(0, 16);
        cardInput.value = digits.replace(/(\d{4})(?=\d)/g, "$1 ");
      });
      const expInput = $("#pay-card-exp");
      expInput?.addEventListener("input", () => {
        const digits = expInput.value.replace(/\D/g, "").slice(0, 4);
        expInput.value = digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
      });
      return;
    }

    if (method === "Bank Transfer") {
      host.innerHTML = `<div class="payment-details-panel">
        <div class="payment-details-head">
          <span><strong>Bank Transfer / InstaPay</strong> · MiniLikha Studio</span>
          <span class="payment-badge">Bank Transfer</span>
        </div>
        <div class="form-grid">
          <div class="field">
            <label for="pay-bank-name">Your Bank</label>
            <select id="pay-bank-name" name="bankName" required>
              <option value="BDO">BDO Unibank</option>
              <option value="BPI">BPI (Bank of the Philippine Islands)</option>
              <option value="UnionBank">UnionBank</option>
              <option value="Metrobank">Metrobank</option>
              <option value="LandBank">LandBank</option>
              <option value="RCBC">RCBC</option>
              <option value="Security Bank">Security Bank</option>
            </select>
          </div>
          <div class="field">
            <label for="pay-bank-sender">Sender Account Name</label>
            <input id="pay-bank-sender" name="payAccountName" placeholder="Juan Dela Cruz" required />
          </div>
          <div class="field full">
            <label for="pay-bank-ref">Transfer Reference / Trace Number</label>
            <input id="pay-bank-ref" name="payRef" placeholder="e.g. INSTAPAY-2026-99482" required />
          </div>
          <div class="field full">
            <label for="proof-file">Upload Bank Receipt (Optional)</label>
            <input type="file" id="proof-file" accept="image/*" />
          </div>
        </div>
      </div>`;
      return;
    }

    if (method === "ShopeePay / QRPh") {
      host.innerHTML = `<div class="payment-details-panel">
        <div class="payment-details-head">
          <span><strong>ShopeePay / QRPh</strong> · Instant QR Payment</span>
          <span class="payment-badge">QRPh</span>
        </div>
        <div class="form-grid">
          <div class="field">
            <label for="pay-qr-name">Sender Account Name</label>
            <input id="pay-qr-name" name="payAccountName" placeholder="Juan Dela Cruz" required />
          </div>
          <div class="field">
            <label for="pay-qr-ref">Payment Reference Number</label>
            <input id="pay-qr-ref" name="payRef" placeholder="e.g. QRPH-7845123" required />
          </div>
          <div class="field full">
            <label for="proof-file">Upload Payment Screenshot (Optional)</label>
            <input type="file" id="proof-file" accept="image/*" />
          </div>
        </div>
      </div>`;
    }
  };

  form.querySelectorAll('input[name="payment"]').forEach((radio) => {
    radio.addEventListener("change", () => {
      if (radio.checked) renderPaymentInputs(radio.value);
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

function generateTrackingNumber(courierId) {
  const randomDigits = (len) =>
    Array.from({ length: len }, () => Math.floor(Math.random() * 10)).join("");
  const stamp = new Date().toISOString().slice(2, 8).replaceAll("-", ""); // YYMMDD
  switch (courierId) {
    case "spx":
      return `SPEPH${stamp}${randomDigits(6)}`;
    case "jnt":
      return `78${stamp}${randomDigits(4)}`;
    case "lbc":
      return `17${stamp}${randomDigits(4)}`;
    case "pickup":
      return `PICKUP-ML-${randomDigits(6)}`;
    default:
      return `ML-${stamp}-${randomDigits(4)}`;
  }
}

function getCourierTrackingUrl(courierId, trackingNumber) {
  const tn = encodeURIComponent(String(trackingNumber || "").trim());
  if (!tn) return "";
  switch (courierId) {
    case "spx":
      return `https://spx.ph/track?tracking_number=${tn}`;
    case "jnt":
      return `https://www.jtexpress.ph/trajectoryQuery?waybillNo=${tn}`;
    case "lbc":
      return `https://www.lbcexpress.com/track/?tracking_no=${tn}`;
    default:
      return "";
  }
}

async function handlePlaceOrder(event) {
  event.preventDefault();
  const errorEl = $("#checkout-error");
  errorEl.textContent = "";

  const form = event.currentTarget;
  const values = Object.fromEntries(new FormData(form));
  const proofFile = $("#proof-file")?.files?.[0] || null;

  // Validate online payment details based on chosen payment method
  let paymentMethodLabel = values.payment;
  if (values.payment === "Credit / Debit Card") {
    const cardDigits = String(values.cardNumber || "").replace(/\D/g, "");
    const exp = String(values.cardExpiry || "").trim();
    const cvv = String(values.cardCvv || "").replace(/\D/g, "");
    if (cardDigits.length < 13 || cardDigits.length > 16) {
      errorEl.textContent = "Please enter a valid 16-digit card number.";
      return;
    }
    if (!/^\d{2}\/\d{2}$/.test(exp)) {
      errorEl.textContent = "Please enter a valid card expiry date (MM/YY).";
      return;
    }
    if (cvv.length < 3) {
      errorEl.textContent = "Please enter a valid 3 or 4-digit CVV.";
      return;
    }
    paymentMethodLabel = `Credit / Debit Card (•••• ${cardDigits.slice(-4)})`;
  } else if (values.payment === "Bank Transfer") {
    if (!String(values.payRef || "").trim()) {
      errorEl.textContent = "Please enter your Bank Transfer reference number.";
      return;
    }
    paymentMethodLabel = `Bank Transfer - ${values.bankName || "Bank"} (Ref: ${String(values.payRef).trim()})`;
  } else if (values.payment !== "Cash on Delivery") {
    if (!String(values.payRef || "").trim()) {
      errorEl.textContent = `Please enter your ${values.payment} reference number.`;
      return;
    }
    paymentMethodLabel = `${values.payment} (Ref: ${String(values.payRef).trim()})`;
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
    const zone = getShippingZone(values.region, values.province, values.city);
    const courierOptions = getCourierOptionsForZone(zone.key);
    const chosenCourier = courierOptions.find((c) => c.id === (values.shippingMethod || selectedShippingId)) || courierOptions[0];
    shippingFee = chosenCourier.fee;

    const sum = calcTotals();
    const trackingNumber = generateTrackingNumber(chosenCourier.id);
    const trackingUrl = getCourierTrackingUrl(chosenCourier.id, trackingNumber);
    const fullAddress = `${values.street}, Brgy. ${values.barangay}, ${values.city}, ${values.province}, ${values.region} ${values.postal}${values.note ? ` (Note: ${String(values.note).trim()})` : ""}`;
    const shippingAddress = `${fullAddress} | Courier: ${chosenCourier.name} (${chosenCourier.eta}) | Tracking: ${trackingNumber}`;
    const paymentStatus = values.payment === "Cash on Delivery" ? "Pending" : "Paid / For verification";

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
      payment_method: paymentMethodLabel,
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
      courier: chosenCourier.name,
      tracking_number: trackingNumber,
      tracking_url: trackingUrl,
      eta: chosenCourier.eta,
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

    // Remove only the checked-out items from the bag (keep unchecked items in cart)
    const existingBag = readStorage(STORAGE_KEYS.cart, []);
    const checkedOutKeys = new Set(
      cartItems.map((i) => `${String(i.productId)}::${String(i.variant || "Default")}`)
    );
    const remainingBag = (Array.isArray(existingBag) ? existingBag : []).filter(
      (i) => !checkedOutKeys.has(`${String(i.productId)}::${String(i.variant || "Default")}`)
    );
    writeStorage(STORAGE_KEYS.cart, remainingBag);
    writeStorage(STORAGE_KEYS.checkoutItems, null);
    writeStorage(STORAGE_KEYS.promo, null);
    cartItems = [];
    const badge = $("#cart-count");
    if (badge) {
      const remCount = remainingBag.reduce((s, i) => s + (Number(i.qty) || 1), 0);
      badge.textContent = remCount;
      badge.hidden = !remCount;
    }

    $("#step-complete")?.classList.add("active");
    toast("Order confirmed!", `Order ${txnCode} has been saved.`);

    renderConfirmation({
      orderNumber: txnCode,
      total: sum.total,
      courierName: chosenCourier.name,
      eta: chosenCourier.eta,
      trackingNumber,
      trackingUrl,
    });
  } catch (err) {
    errorEl.textContent = err?.message || "Could not place your order right now. Please try again.";
    submitBtn.disabled = false;
    submitBtn.textContent = "Place order";
  }
}

function renderConfirmation({ orderNumber, total, courierName, eta }) {
  $("#checkout-root").innerHTML = `<div class="empty card">
    <div class="empty-icon">✓</div>
    <span class="eyebrow">Order confirmed</span>
    <h2 class="section-title" style="margin-top:8px">Thank you for choosing handmade</h2>
    <p class="muted" style="max-width:540px;margin:10px auto 0">
      Your order number is <strong>${esc(orderNumber)}</strong>. Follow every shipping and studio update live on your Order Tracking page.
    </p>
    <div class="confirm-price">${money(total)}</div>
    <div style="max-width:440px;margin:0 auto 22px;padding:14px 16px;border:1px solid var(--blush);border-radius:16px;background:#fff;text-align:left">
      <div class="summary-row" style="margin-bottom:6px">
        <span class="muted">Shipping option</span>
        <strong>${esc(courierName || "Standard")}</strong>
      </div>
      <div class="summary-row" style="margin-bottom:0">
        <span class="muted">Estimated delivery</span>
        <span>${esc(eta || "We'll update this soon")}</span>
      </div>
    </div>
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
