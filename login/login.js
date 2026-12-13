/**
 * MiniLikha — Full-Page Login / Create New Account
 * Connected directly to Supabase `customer_management` table.
 * Includes Philippine-based cascading address dropdowns (Region -> Province -> City -> Barangay).
 */

import { supabase } from "../supabaseClient.js";
import minilikhaLogoUrl from "../assets/minilikha-logo.png";

const SESSION_KEY = "minilikha_customer_session";

const params = new URLSearchParams(location.search);
const nextParam = params.get("next") || "";
const nextUrl =
  /^[a-z0-9_-]+(\/[a-z0-9_-]+)?\.html([?#][^:]*)?$/i.test(nextParam) &&
  !nextParam.startsWith("login/")
    ? `../${nextParam}`
    : "../profile/profile.html";

let mode = params.get("mode") === "signup" ? "signup" : "login";

const $ = (selector) => document.querySelector(selector);

const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));

const ICONS = {
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  shield: '<path d="M12 3 4 7v5c0 5 3.5 8 8 9 4.5-1 8-4 8-9V7l-8-4Z"/><path d="m9 12 2 2 4-4"/>',
  arrowRight: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
};

const icon = (name, size = 18) =>
  `<svg class="ui-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;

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

function getCustomerSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveCustomerSession(row, { isNewAccount = false } = {}) {
  let savedAvatar = row.profile_picture || row.avatar_url || "";
  if (!savedAvatar && !isNewAccount) {
    try {
      savedAvatar = localStorage.getItem(`minilikha_avatar_u_${row.customer_id}`) || "";
    } catch {
      savedAvatar = "";
    }
  }
  const sessionObj = {
    customer_id: row.customer_id,
    customer_name: row.customer_name || "",
    customer_number: row.customer_number || "",
    customer_email: row.customer_email || "",
    customer_address: row.customer_address || "",
    profile_picture: savedAvatar,
    loggedInAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(sessionObj));
    const userCartKey = `minilikha_cart_u_${row.customer_id}`;
    const comingFromCheckout = /checkout\/checkout\.html/i.test(nextParam);

    if (isNewAccount) {
      // A newly created account always starts with a clean empty bag
      // (unless they explicitly added items as a guest and clicked Checkout)
      if (!comingFromCheckout) {
        localStorage.setItem("minilikha_cart", JSON.stringify([]));
        localStorage.removeItem("minilikha_checkout_items");
        localStorage.setItem(userCartKey, JSON.stringify([]));
      }
      localStorage.setItem("minilikha_cart_owner", String(row.customer_id));
    } else if (!comingFromCheckout) {
      // Existing account login: restore this account's own saved bag (or empty if none)
      const savedUserCart = localStorage.getItem(userCartKey);
      localStorage.setItem("minilikha_cart", savedUserCart || JSON.stringify([]));
      localStorage.removeItem("minilikha_checkout_items");
      localStorage.setItem("minilikha_cart_owner", String(row.customer_id));
    } else {
      localStorage.setItem("minilikha_cart_owner", String(row.customer_id));
    }
  } catch {
    // ignore storage errors
  }
  return sessionObj;
}

/* ----------------------------------------------------- Philippine Address Data */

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

// Built-in Philippine Regions -> Provinces -> Cities/Municipalities + Postal Codes (offline fallback + instant load)
const PH_ADDRESS_FALLBACK = {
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

function setupPhilippineAddressDropdowns() {
  const regionEl = $("#signup-region");
  const provinceEl = $("#signup-province");
  const cityEl = $("#signup-city");
  const barangayEl = $("#signup-barangay");
  const postalEl = $("#signup-postal");

  if (!regionEl || !provinceEl || !cityEl || !barangayEl) return;

  const setOptions = (el, items, selected = "") => {
    el.innerHTML = items
      .map((item) => `<option value="${esc(item)}" ${item === selected ? "selected" : ""}>${esc(item)}</option>`)
      .join("");
  };

  const regions = Object.keys(PH_ADDRESS_FALLBACK);
  setOptions(regionEl, regions, "Region VI (Western Visayas)");

  const populateProvinces = (preferredProvince = "") => {
    const provObj = PH_ADDRESS_FALLBACK[regionEl.value] || {};
    const provinces = Object.keys(provObj);
    const chosen = provinces.includes(preferredProvince) ? preferredProvince : provinces[0] || "";
    setOptions(provinceEl, provinces, chosen);
    populateCities(chosen === "Negros Occidental" ? "Bacolod City" : "");
  };

  const populateCities = (preferredCity = "") => {
    const cityObj = PH_ADDRESS_FALLBACK[regionEl.value]?.[provinceEl.value] || {};
    const cities = Object.keys(cityObj);
    const chosen = cities.includes(preferredCity) ? preferredCity : cities[0] || "";
    setOptions(cityEl, cities, chosen);
    populateBarangays();
  };

  const populateBarangays = () => {
    const cityData = PH_ADDRESS_FALLBACK[regionEl.value]?.[provinceEl.value]?.[cityEl.value];
    const barangays = cityData?.barangays || ["Poblacion"];
    setOptions(barangayEl, barangays, barangays[0]);
    if (postalEl && cityData?.postal) {
      postalEl.value = cityData.postal;
    }
  };

  regionEl.addEventListener("change", () => populateProvinces());
  provinceEl.addEventListener("change", () => populateCities());
  cityEl.addEventListener("change", () => populateBarangays());

  populateProvinces("Negros Occidental");
}

const PASSWORD_RULES = [
  { key: "len", label: "Min 8 characters", test: (pw) => pw.length >= 8 },
  { key: "upper", label: "1 uppercase letter (A–Z)", test: (pw) => /[A-Z]/.test(pw) },
  { key: "lower", label: "1 lowercase letter (a–z)", test: (pw) => /[a-z]/.test(pw) },
  { key: "num", label: "1 number (0–9)", test: (pw) => /[0-9]/.test(pw) },
  { key: "special", label: "1 special character (!@#$%^&*._-)", test: (pw) => /[!@#$%^&*._-]/.test(pw) },
];

function validatePasswordStrength(password) {
  const pw = String(password || "");
  const failed = PASSWORD_RULES.filter((r) => !r.test(pw));
  if (!failed.length) return { ok: true };
  return {
    ok: false,
    message: `Password must include: ${failed.map((r) => r.label).join(", ")}.`,
  };
}

function passwordRulesMarkup(listId = "pw-rules-list") {
  return `<ul class="pw-rules" id="${listId}" aria-label="Password requirements">
    ${PASSWORD_RULES.map(
      (r) => `<li data-pw-rule="${r.key}"><span class="pw-dot">•</span><span>${esc(r.label)}</span></li>`
    ).join("")}
  </ul>`;
}

function bindLivePasswordRules(inputSelector, listSelector) {
  const input = $(inputSelector);
  const list = $(listSelector);
  if (!input || !list) return;
  const update = () => {
    const val = input.value || "";
    PASSWORD_RULES.forEach((r) => {
      const li = list.querySelector(`[data-pw-rule="${r.key}"]`);
      if (!li) return;
      const ok = r.test(val);
      li.classList.toggle("met", ok);
      const dot = li.querySelector(".pw-dot");
      if (dot) dot.textContent = ok ? "✓" : "•";
    });
  };
  input.addEventListener("input", update);
  update();
}

function formatAddress(values) {
  const base = [
    String(values.street || "").trim(),
    values.barangay ? `Brgy. ${String(values.barangay).trim()}` : "",
    String(values.city || "").trim(),
    String(values.province || "").trim(),
    String(values.region || "").trim(),
    String(values.postal || "").trim(),
  ]
    .filter(Boolean)
    .join(", ");
  const notes = String(values.notes || "").trim();
  return notes ? `${base} (Landmark/Notes: ${notes})` : base;
}

/* ------------------------------------------------------------------- templates */

const loginFields = `
  <div class="field auth-field">
    <label for="email">Email address</label>
    <div class="auth-input-wrap">
      ${icon("mail", 17)}
      <input id="email" name="email" type="email" required autocomplete="email" placeholder="Enter your email address" />
    </div>
  </div>
  <div class="field auth-field">
    <label for="password">Password</label>
    <div class="auth-input-wrap">
      ${icon("lock", 17)}
      <input id="password" name="password" type="password" required autocomplete="current-password" placeholder="Enter your password" />
      <button class="auth-password-toggle" type="button" data-show-password="password" aria-label="Show password">${icon("eye", 18)}</button>
    </div>
  </div>
  <div class="auth-recovery">
    <label><input type="checkbox" name="remember" checked /> Remember me</label>
    <button type="button" data-forgot>Forgot password?</button>
  </div>`;

const signupFields = `
  <section class="form-section">
    <div class="form-section-head">
      <h3>1. Personal information</h3>
      <small>For order updates</small>
    </div>
    <div class="form-grid">
      <div class="field full">
        <label for="signup-name">Full name</label>
        <input id="signup-name" name="name" required autocomplete="name" placeholder="Juan Dela Cruz" />
      </div>
      <div class="field">
        <label for="signup-email">Email address</label>
        <input id="signup-email" name="email" required type="email" autocomplete="email" placeholder="you@example.com" />
      </div>
      <div class="field">
        <label for="signup-phone">Mobile number</label>
        <input id="signup-phone" name="phone" required inputmode="tel" placeholder="09XX XXX XXXX" />
      </div>
    </div>
  </section>

  <section class="form-section">
    <div class="form-section-head">
      <h3>2. Account security</h3>
      <small>Min. 8 characters</small>
    </div>
    <div class="form-grid">
      <div class="field">
        <label for="signup-password">Password</label>
        <div class="auth-input-wrap">
          <input id="signup-password" name="password" required type="password" minlength="8" autocomplete="new-password" placeholder="Create password" />
          <button class="auth-password-toggle" type="button" data-show-password="password" aria-label="Show password">${icon("eye", 17)}</button>
        </div>
      </div>
      <div class="field">
        <label for="signup-confirm">Confirm password</label>
        <div class="auth-input-wrap">
          <input id="signup-confirm" name="confirm" required type="password" autocomplete="new-password" placeholder="Re-enter password" />
          <button class="auth-password-toggle" type="button" data-show-password="confirm" aria-label="Show confirm password">${icon("eye", 17)}</button>
        </div>
      </div>
      <div class="field full">
        ${passwordRulesMarkup("signup-pw-rules")}
      </div>
    </div>
  </section>

  <section class="form-section">
    <div class="form-section-head">
      <h3>3. Delivery address</h3>
      <small>Philippines</small>
    </div>
    <div class="form-grid">
      <div class="field">
        <label for="signup-region">Region</label>
        <select id="signup-region" name="region" required></select>
      </div>
      <div class="field">
        <label for="signup-province">Province</label>
        <select id="signup-province" name="province" required></select>
      </div>
      <div class="field">
        <label for="signup-city">City / Municipality</label>
        <select id="signup-city" name="city" required></select>
      </div>
      <div class="field">
        <label for="signup-barangay">Barangay</label>
        <select id="signup-barangay" name="barangay" required></select>
      </div>
      <div class="field full">
        <label for="signup-street">House / Unit No., Street, Subdivision</label>
        <input id="signup-street" name="street" required placeholder="e.g. Blk 4 Lot 12, Lacson Street" />
      </div>
      <div class="field">
        <label for="signup-postal">Postal code</label>
        <input id="signup-postal" name="postal" value="6100" required inputmode="numeric" />
      </div>
      <div class="field">
        <label for="signup-notes">Landmark / Delivery notes</label>
        <input id="signup-notes" name="notes" placeholder="Optional landmark" />
      </div>
    </div>
  </section>

  <div class="field">
    <label class="checkbox-label">
      <input id="signup-terms" name="terms" type="checkbox" required />
      <span>
        I have read and agree to the MiniLikha
        <button type="button" class="policy-link" data-open-policy="terms">Terms of Service</button>
        and
        <button type="button" class="policy-link" data-open-policy="privacy">Privacy Policy</button>.
      </span>
    </label>
  </div>`;

const POLICY_CONTENT = {
  terms: `
    <p class="policy-updated">Effective Date: December 2026 · MiniLikha Handmade Store (Bacolod City, Philippines)</p>
    <h4>1. Account Registration &amp; Eligibility</h4>
    <p>When creating a MiniLikha account, you agree to provide accurate and up-to-date personal, contact, and Philippine delivery information. You are responsible for keeping your password confidential and for all activities under your account.</p>
    <h4>2. Handmade &amp; Customizable Products</h4>
    <p>Every MiniLikha crochet piece is crafted by hand in Bacolod City. Minor variations in stitch tension, color tone, or sizing are natural hallmarks of handmade work. For customizable items, your chosen yarn type and part colors are crafted to order.</p>
    <h4>3. Pricing, Discounts &amp; Taxes</h4>
    <ul>
      <li>All prices are listed in Philippine Pesos (PHP).</li>
      <li>Orders with a product subtotal above <strong>₱1,000</strong> automatically receive a <strong>10% discount</strong> at checkout.</li>
      <li>A fixed <strong>12% Value-Added Tax (VAT)</strong> is applied to the net subtotal in accordance with Philippine tax regulations.</li>
    </ul>
    <h4>4. Shipping &amp; Delivery</h4>
    <p>Orders are dispatched from Bacolod City via your chosen courier (<strong>SPX Express</strong>, <strong>J&amp;T Express</strong>, or <strong>LBC Express</strong>). Shipping fees and estimated delivery times depend on your selected courier and Philippine delivery address.</p>
    <h4>5. Payments &amp; Cancellations</h4>
    <p>We accept Cash on Delivery (COD), GCash, Maya (PayMaya), Credit/Debit Card, Online Bank Transfer, and ShopeePay/QRPh. Orders may be cancelled from your <strong>My Orders</strong> page while the status is still <em>Order Placed</em>; once crafting or dispatch has started, cancellations may no longer be possible.</p>
    <h4>6. Returns &amp; Customer Support</h4>
    <p>If your parcel arrives damaged or contains an incorrect item, please contact our Bacolod studio within 7 days of delivery with your order number and photos so we can assist you.</p>
  `,
  privacy: `
    <p class="policy-updated">Effective Date: December 2026 · Compliant with the Philippine Data Privacy Act of 2012 (RA 10173)</p>
    <h4>1. Information We Collect</h4>
    <ul>
      <li><strong>Account Details:</strong> Full name, email address, mobile number, password, and optional profile photo.</li>
      <li><strong>Delivery Information:</strong> Philippine region, province, city/municipality, barangay, street address, postal code, and delivery landmarks.</li>
      <li><strong>Order Records:</strong> Purchased items, customizations, order status, shipping courier, and payment method reference.</li>
    </ul>
    <h4>2. How We Use Your Information</h4>
    <p>We use your data strictly to create and secure your customer account, process and fulfill your handmade orders, provide live order tracking updates, calculate courier shipping rates, and send one-time verification codes (OTP) for password recovery.</p>
    <h4>3. Payment Data Security</h4>
    <p>MiniLikha does <strong>not</strong> store your full credit/debit card numbers or CVV security codes. Only masked card endings (last 4 digits) or e-wallet/bank transaction references are recorded for order verification.</p>
    <h4>4. Data Sharing &amp; Retention</h4>
    <p>Your name, mobile number, and delivery address are shared only with your selected courier partner (SPX Express, J&amp;T Express, or LBC Express) to deliver your parcel. We never sell or rent your personal information to third parties.</p>
    <h4>5. Your Rights &amp; Contact</h4>
    <p>You may view or update your personal details anytime in <strong>Profile Settings</strong>. For data access, correction, or account deletion requests, please reach out through our <a href="../about/about.html#contact" style="color:var(--rose);font-weight:700;text-decoration:underline">About &amp; Contact</a> page.</p>
  `,
};

function openPolicyModal(initialTab = "terms") {
  let modal = $("#policy-modal-backdrop");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "policy-modal-backdrop";
    modal.className = "policy-backdrop";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-labelledby", "policy-modal-title");
    modal.innerHTML = `
      <div class="policy-modal">
        <div class="policy-modal-head">
          <h3 id="policy-modal-title">Terms &amp; Privacy Policy</h3>
          <button type="button" class="policy-close-btn" data-close-policy aria-label="Close">×</button>
        </div>
        <div class="policy-tabs" role="tablist">
          <button type="button" class="policy-tab" data-policy-tab="terms" role="tab">Terms of Service</button>
          <button type="button" class="policy-tab" data-policy-tab="privacy" role="tab">Privacy Policy</button>
        </div>
        <div class="policy-body" id="policy-modal-body"></div>
        <div class="policy-modal-foot">
          <button type="button" class="btn secondary" data-close-policy>Close</button>
          <button type="button" class="btn" data-agree-policy>I Agree to Terms &amp; Privacy Policy</button>
        </div>
      </div>`;
    document.body.append(modal);

    modal.addEventListener("click", (ev) => {
      if (ev.target === modal || ev.target.closest("[data-close-policy]")) {
        closePolicyModal();
        return;
      }
      const tabBtn = ev.target.closest("[data-policy-tab]");
      if (tabBtn) {
        switchPolicyTab(tabBtn.dataset.policyTab);
        return;
      }
      if (ev.target.closest("[data-agree-policy]")) {
        const cb = $("#signup-terms");
        if (cb) cb.checked = true;
        closePolicyModal();
        toast("Agreement confirmed", "You agreed to the MiniLikha Terms and Privacy Policy.");
      }
    });
  }

  switchPolicyTab(initialTab);
  modal.hidden = false;
  document.body.style.overflow = "hidden";
}

function switchPolicyTab(tabKey) {
  const key = tabKey === "privacy" ? "privacy" : "terms";
  const body = $("#policy-modal-body");
  if (body) {
    body.innerHTML = POLICY_CONTENT[key];
    body.scrollTop = 0;
  }
  document.querySelectorAll("[data-policy-tab]").forEach((btn) => {
    const active = btn.dataset.policyTab === key;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });
}

function closePolicyModal() {
  const modal = $("#policy-modal-backdrop");
  if (modal) modal.hidden = true;
  document.body.style.overflow = "";
}

document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape") closePolicyModal();
});

function formHtml() {
  return `${mode === "signup" ? signupFields : loginFields}
    <p id="auth-error" class="error-text" role="alert"></p>
    <div id="auth-notice"></div>
    <button class="btn auth-submit" type="submit" id="auth-submit-btn">
      ${mode === "signup" ? "Create my account" : `Sign in securely ${icon("arrowRight", 18)}`}
    </button>
    <p class="auth-protected">${icon("shield", 15)} Connected to MiniLikha Customer Database</p>`;
}

function render() {
  $("#app").innerHTML = `<main class="login-page">
    <section class="auth-dialog" aria-label="Log in to MiniLikha">
      <aside class="auth-story">
        <a href="../index.html">
          <img class="auth-story-logo" src="${minilikhaLogoUrl}" alt="MiniLikha" />
        </a>
        <div class="auth-story-copy">
          <span class="auth-brand-tag">Handmade in Bacolod</span>
          <div>
            <h2>Thoughtful pieces for the moments you keep.</h2>
            <p>Sign in to discover handmade gifts, save your favorites, and follow every order from our hands to yours.</p>
          </div>
        </div>
        <p class="auth-assurance">${icon("shield", 17)} Secure sign-in · Saved orders · Live tracking</p>
      </aside>
      <div class="auth-region" id="auth-region">
        <div class="auth-region-inner">
          <div class="auth-top-bar">
            <a href="../index.html" aria-label="MiniLikha home">
              <img class="auth-mobile-logo" src="${minilikhaLogoUrl}" alt="MiniLikha" />
            </a>
            <a class="back-link" href="../index.html">← Back to store</a>
          </div>
          <div class="auth-welcome">
            <h2 id="welcome-title"></h2>
            <p id="welcome-subtitle"></p>
          </div>
          <div class="tabs" role="tablist">
            <button class="tab" type="button" data-auth-tab="login" role="tab">Log in</button>
            <button class="tab" type="button" data-auth-tab="signup" role="tab">Create account</button>
          </div>
          <form id="auth-form" class="auth-form"></form>
        </div>
      </div>
    </section>
  </main>`;

  setMode(mode);
  $("#app").addEventListener("click", onClick);
  $("#auth-form").addEventListener("submit", onSubmit);
}

function setMode(next) {
  mode = next;
  $("#auth-region")?.classList.toggle("is-signup", mode === "signup");
  document.querySelectorAll("[data-auth-tab]").forEach((t) => {
    const on = t.dataset.authTab === mode;
    t.classList.toggle("active", on);
    t.setAttribute("aria-selected", String(on));
  });
  $("#welcome-title").textContent = mode === "signup" ? "Create your account" : "Welcome back";
  $("#welcome-subtitle").textContent =
    mode === "signup"
      ? "Join MiniLikha and keep everything you love in one place."
      : "Sign in to continue your MiniLikha journey.";
  $("#auth-form").innerHTML = formHtml();
  if (mode === "signup") {
    setupPhilippineAddressDropdowns();
    bindLivePasswordRules("#signup-password", "#signup-pw-rules");
  }
}

const formEl = () => $("#auth-form");
const showError = (text) => {
  const el = $("#auth-error");
  if (el) el.textContent = text;
};
const showNotice = (text) => {
  const el = $("#auth-notice");
  if (el) el.innerHTML = text ? `<div class="notice success">${esc(text)}</div>` : "";
};

function setSubmitting(busy, label) {
  const btn = $("#auth-submit-btn");
  if (!btn) return;
  btn.disabled = busy;
  if (label) btn.textContent = label;
}

function finish(title, text) {
  toast(title, text);
  setTimeout(() => location.replace(nextUrl), 650);
}

/* ---------------------------------------------------------------------- events */

function onClick(event) {
  const policyTrigger = event.target.closest("[data-open-policy]");
  if (policyTrigger) {
    event.preventDefault();
    return openPolicyModal(policyTrigger.dataset.openPolicy);
  }

  const tab = event.target.closest("[data-auth-tab]");
  if (tab) return setMode(tab.dataset.authTab);

  if (event.target.closest("[data-forgot]")) return renderForgotFlow();

  const toggleBtn = event.target.closest("[data-show-password]");
  if (toggleBtn) {
    const fieldName = toggleBtn.dataset.showPassword || "password";
    const input = formEl()?.querySelector(`input[name="${fieldName}"]`);
    if (input) input.type = input.type === "password" ? "text" : "password";
  }
}

async function onSubmit(event) {
  event.preventDefault();
  showError("");
  showNotice("");

  const values = Object.fromEntries(new FormData(formEl()));
  const email = String(values.email || "").trim().toLowerCase();
  const password = String(values.password || "");

  if (mode === "login") {
    setSubmitting(true, "Signing in...");
    try {
      const { data: customer, error } = await supabase
        .from("customer_management")
        .select("*")
        .ilike("customer_email", email)
        .maybeSingle();

      if (error) {
        showError(error.message || "Could not connect to customer database.");
        return;
      }

      if (!customer || customer.customer_password !== password) {
        showError("We couldn't match that email and password.");
        return;
      }

      saveCustomerSession(customer);
      finish(`Welcome back, ${customer.customer_name || "Friend"}`, "You're signed in and ready to shop.");
    } catch (err) {
      showError(err?.message || "Unable to sign in right now.");
    } finally {
      setSubmitting(false);
      const btn = $("#auth-submit-btn");
      if (btn && !btn.disabled) btn.innerHTML = `Sign in securely ${icon("arrowRight", 18)}`;
    }
  } else {
    const pwCheck = validatePasswordStrength(password);
    if (!pwCheck.ok) {
      return showError(pwCheck.message);
    }
    if (password !== String(values.confirm || "")) {
      return showError("Passwords do not match.");
    }

    setSubmitting(true, "Creating account...");
    try {
      const { data: existing, error: checkErr } = await supabase
        .from("customer_management")
        .select("customer_id")
        .ilike("customer_email", email)
        .maybeSingle();

      if (checkErr) {
        showError(checkErr.message || "Could not check existing accounts.");
        return;
      }

      if (existing) {
        showError("An account with this email already exists. Please log in instead.");
        return;
      }

      const fullAddress = formatAddress(values);
      const newCustomerPayload = {
        customer_name: String(values.name || "").trim(),
        customer_number: String(values.phone || "").trim(),
        customer_email: email,
        customer_password: password,
        customer_address: fullAddress,
        total_orders: 0,
        total_spent: 0,
      };

      const defaultForColumn = (colName) => {
        const c = String(colName || "").toLowerCase();
        if (/total|count|qty|quantity|spent|amount|price|balance|points|orders/.test(c)) return 0;
        if (/date|time|at$|last_order/.test(c)) return new Date().toISOString().slice(0, 10);
        if (/status/.test(c)) return "Active";
        if (/is_|has_|active|verified|blocked/.test(c)) return false;
        return "";
      };

      let created = null;
      let insertErr = null;
      const payload = { ...newCustomerPayload };

      for (let attempt = 0; attempt < 8; attempt++) {
        const res = await supabase
          .from("customer_management")
          .insert(payload)
          .select("customer_id, customer_name, customer_number, customer_email, customer_address")
          .single();

        if (!res.error) {
          created = res.data;
          insertErr = null;
          break;
        }

        insertErr = res.error;
        const msg = String(insertErr.message || "");

        // If the primary key sequence is out of sync (duplicate customer_management_pkey),
        // compute the next available customer_id and retry.
        if (/duplicate key.*customer_management_pkey/i.test(msg)) {
          const { data: latestRows } = await supabase
            .from("customer_management")
            .select("customer_id")
            .order("customer_id", { ascending: false })
            .limit(1);

          const latestId = latestRows?.[0]?.customer_id;
          if (typeof latestId === "number" || /^\d+$/.test(String(latestId ?? ""))) {
            const base = Math.max(Number(latestId || 0), Number(payload.customer_id || 0));
            payload.customer_id = base + 1;
          } else {
            payload.customer_id = `CUST-${Date.now().toString().slice(-6)}${attempt}`;
          }
          continue;
        }

        const notNullMatch = msg.match(/null value in column "([^"]+)"/i);
        if (notNullMatch) {
          const col = notNullMatch[1];
          if (col === "customer_id") {
            const { data: latestRows } = await supabase
              .from("customer_management")
              .select("customer_id")
              .order("customer_id", { ascending: false })
              .limit(1);
            const latestId = latestRows?.[0]?.customer_id;
            payload.customer_id =
              typeof latestId === "number" || /^\d+$/.test(String(latestId ?? ""))
                ? Number(latestId || 0) + 1
                : `CUST-${Date.now().toString().slice(-6)}`;
          } else {
            payload[col] = defaultForColumn(col);
          }
          continue;
        }

        const typeMatch = msg.match(/invalid input syntax for type (\w+).*?column "([^"]+)"/i);
        if (typeMatch) {
          const [, pgType, col] = typeMatch;
          if (/int|numeric|real|double|float/i.test(pgType)) payload[col] = 0;
          else if (/timestamp/i.test(pgType)) payload[col] = new Date().toISOString();
          else if (/date/i.test(pgType)) payload[col] = new Date().toISOString().slice(0, 10);
          else if (/bool/i.test(pgType)) payload[col] = false;
          else payload[col] = "";
          continue;
        }

        break;
      }

      if (insertErr || !created) {
        showError(insertErr?.message || "Could not save your account to customer_management.");
        return;
      }

      saveCustomerSession(created, { isNewAccount: true });
      finish("Welcome to MiniLikha", "Your account has been created and saved.");
    } catch (err) {
      showError(err?.message || "Unable to create account right now.");
    } finally {
      setSubmitting(false);
      const btn = $("#auth-submit-btn");
      if (btn && !btn.disabled) btn.textContent = "Create my account";
    }
  }
}

function normalizePhPhone(raw) {
  const digits = String(raw || "").replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) return digits;
  if (digits.startsWith("09") && digits.length === 11) return `+63${digits.slice(1)}`;
  if (digits.startsWith("639") && digits.length === 12) return `+${digits}`;
  if (digits.startsWith("9") && digits.length === 10) return `+63${digits}`;
  return digits;
}

function renderForgotFlow() {
  let channel = "email"; // "email" | "sms"
  let matchedCustomer = null;
  let targetIdentifier = "";
  let otpSent = false;
  let otpVerified = false;
  let resendInterval = null;

  const clearResendTimer = () => {
    if (resendInterval) {
      clearInterval(resendInterval);
      resendInterval = null;
    }
  };

  $("#welcome-title").textContent = "Reset your password";
  $("#welcome-subtitle").textContent = "Verify your identity with a 6-digit OTP code via Email or SMS.";

  const drawForgot = () => {
    clearResendTimer();

    formEl().innerHTML = `
      <div class="tabs" role="tablist" style="margin-bottom:4px">
        <button class="tab ${channel === "email" ? "active" : ""}" type="button" data-otp-channel="email" role="tab" ${otpVerified ? "disabled" : ""}>Email OTP</button>
        <button class="tab ${channel === "sms" ? "active" : ""}" type="button" data-otp-channel="sms" role="tab" ${otpVerified ? "disabled" : ""}>SMS OTP</button>
      </div>

      ${
        !otpVerified
          ? `
            <div class="field">
              <label for="reset-target">${channel === "email" ? "Registered email address" : "Registered mobile number"}</label>
              <input
                id="reset-target"
                type="${channel === "email" ? "email" : "tel"}"
                value="${esc(targetIdentifier)}"
                placeholder="${channel === "email" ? "you@example.com" : "09XX XXX XXXX or +639XXXXXXXXX"}"
                ${otpSent ? "readonly" : ""}
                required
              />
            </div>

            ${
              otpSent
                ? `
                  <div class="field">
                    <label for="reset-otp">Verification OTP code</label>
                    <input
                      id="reset-otp"
                      type="text"
                      inputmode="numeric"
                      maxlength="8"
                      autocomplete="one-time-code"
                      placeholder="Enter OTP code"
                      required
                    />
                  </div>
                `
                : ""
            }

            <p id="auth-error" class="error-text" role="alert"></p>
            <div id="auth-notice"></div>

            ${
              !otpSent
                ? `<button class="btn auth-submit" type="button" data-send-otp>Send ${channel === "email" ? "Email" : "SMS"} OTP code</button>`
                : `
                  <button class="btn auth-submit" type="button" data-verify-otp>Verify OTP code</button>
                  <button class="btn secondary" type="button" data-resend-otp id="resend-otp-btn" disabled>Resend code in 60s</button>
                `
            }
          `
          : `
            <div class="notice success">OTP verified! Enter your new password below.</div>
            <div class="field">
              <label for="reset-password">New password</label>
              <div class="auth-input-wrap">
                <input id="reset-password" name="newPassword" type="password" minlength="8" required placeholder="At least 8 characters" />
                <button class="auth-password-toggle" type="button" data-show-password="newPassword" aria-label="Show password">${icon("eye", 17)}</button>
              </div>
            </div>
            <div class="field">
              <label for="reset-confirm">Confirm new password</label>
              <div class="auth-input-wrap">
                <input id="reset-confirm" name="confirmNewPassword" type="password" minlength="8" required placeholder="Re-enter new password" />
                <button class="auth-password-toggle" type="button" data-show-password="confirmNewPassword" aria-label="Show confirm password">${icon("eye", 17)}</button>
              </div>
            </div>
            ${passwordRulesMarkup("reset-pw-rules")}
            <p id="auth-error" class="error-text" role="alert"></p>
            <div id="auth-notice"></div>
            <button class="btn auth-submit" type="button" data-save-new-pass>Save new password</button>
          `
      }

      <button class="btn ghost" type="button" data-auth-tab="login">Back to log in</button>`;

    // Channel switchers
    formEl().querySelectorAll("[data-otp-channel]").forEach((btn) => {
      btn.onclick = () => {
        channel = btn.dataset.otpChannel;
        otpSent = false;
        otpVerified = false;
        matchedCustomer = null;
        targetIdentifier = "";
        drawForgot();
      };
    });

    // Send OTP handler
    const sendOtp = async (triggerBtn) => {
      showError("");
      showNotice("");
      const inputVal = String($("#reset-target")?.value || targetIdentifier).trim();
      if (!inputVal) {
        return showError(channel === "email" ? "Please enter your email address." : "Please enter your mobile number.");
      }

      triggerBtn.disabled = true;
      const originalText = triggerBtn.textContent;
      triggerBtn.textContent = "Sending OTP...";

      try {
        // 1. Verify account exists in customer_management
        let found = null;
        if (channel === "email") {
          const emailClean = inputVal.toLowerCase();
          const { data, error } = await supabase
            .from("customer_management")
            .select("customer_id, customer_email, customer_number")
            .ilike("customer_email", emailClean)
            .maybeSingle();
          if (error) throw error;
          found = data;
        } else {
          const e164 = normalizePhPhone(inputVal);
          const local09 = e164.startsWith("+63") ? `0${e164.slice(3)}` : inputVal;
          const digitsOnly = inputVal.replace(/\D/g, "");
          const { data: rows, error } = await supabase
            .from("customer_management")
            .select("customer_id, customer_email, customer_number");
          if (error) throw error;
          found = (rows || []).find((r) => {
            const stored = String(r.customer_number || "").trim();
            const storedDigits = stored.replace(/\D/g, "");
            return (
              stored === inputVal ||
              stored === e164 ||
              stored === local09 ||
              (digitsOnly.length >= 10 && storedDigits.endsWith(digitsOnly.slice(-10)))
            );
          });
        }

        if (!found) {
          showError(
            channel === "email"
              ? "No customer account found with that email address."
              : "No customer account found with that mobile number."
          );
          triggerBtn.disabled = false;
          triggerBtn.textContent = originalText;
          return;
        }

        matchedCustomer = found;
        targetIdentifier = channel === "email" ? inputVal.toLowerCase() : normalizePhPhone(inputVal);

        // 2. Request OTP from Supabase Auth
        const otpRes =
          channel === "email"
            ? await supabase.auth.signInWithOtp({
                email: targetIdentifier,
                options: { shouldCreateUser: true },
              })
            : await supabase.auth.signInWithOtp({
                phone: targetIdentifier,
              });

        if (otpRes.error) {
          showError(
            otpRes.error.message ||
              (channel === "sms"
                ? "SMS OTP could not be sent. Make sure an SMS provider is configured in Supabase Auth."
                : "Email OTP could not be sent. Please try again.")
          );
          triggerBtn.disabled = false;
          triggerBtn.textContent = originalText;
          return;
        }

        otpSent = true;
        drawForgot();
        showNotice(
          channel === "email"
            ? `6-digit OTP sent to ${targetIdentifier}. Check your email inbox.`
            : `6-digit OTP sent via SMS to ${targetIdentifier}.`
        );

        // Start 60s resend countdown
        let seconds = 60;
        const resendBtn = $("#resend-otp-btn");
        resendInterval = setInterval(() => {
          seconds -= 1;
          if (!resendBtn) return clearResendTimer();
          if (seconds <= 0) {
            clearResendTimer();
            resendBtn.disabled = false;
            resendBtn.textContent = "Resend OTP code";
          } else {
            resendBtn.textContent = `Resend code in ${seconds}s`;
          }
        }, 1000);
      } catch (err) {
        showError(err?.message || "Could not send OTP right now.");
        triggerBtn.disabled = false;
        triggerBtn.textContent = originalText;
      }
    };

    const sendBtn = formEl().querySelector("[data-send-otp]");
    if (sendBtn) sendBtn.onclick = () => sendOtp(sendBtn);

    const resendBtn = formEl().querySelector("[data-resend-otp]");
    if (resendBtn) resendBtn.onclick = () => sendOtp(resendBtn);

    // Verify OTP handler
    const verifyBtn = formEl().querySelector("[data-verify-otp]");
    if (verifyBtn) {
      verifyBtn.onclick = async () => {
        showError("");
        const token = String($("#reset-otp")?.value || "").trim();
        if (token.length < 6) {
          return showError("Please enter the 6-digit OTP code.");
        }

        verifyBtn.disabled = true;
        verifyBtn.textContent = "Verifying...";

        try {
          const verifyRes =
            channel === "email"
              ? await supabase.auth.verifyOtp({
                  email: targetIdentifier,
                  token,
                  type: "email",
                })
              : await supabase.auth.verifyOtp({
                  phone: targetIdentifier,
                  token,
                  type: "sms",
                });

          if (verifyRes.error) {
            showError(verifyRes.error.message || "Invalid or expired OTP code.");
            verifyBtn.disabled = false;
            verifyBtn.textContent = "Verify OTP code";
            return;
          }

          otpVerified = true;
          clearResendTimer();
          drawForgot();
        } catch (err) {
          showError(err?.message || "Could not verify OTP code.");
          verifyBtn.disabled = false;
          verifyBtn.textContent = "Verify OTP code";
        }
      };
    }

    // Save New Password handler
    bindLivePasswordRules("#reset-password", "#reset-pw-rules");
    const savePassBtn = formEl().querySelector("[data-save-new-pass]");
    if (savePassBtn) {
      savePassBtn.onclick = async () => {
        showError("");
        const newPassword = $("#reset-password")?.value || "";
        const confirmPassword = $("#reset-confirm")?.value || "";

        const pwCheck = validatePasswordStrength(newPassword);
        if (!pwCheck.ok) {
          return showError(pwCheck.message);
        }
        if (newPassword !== confirmPassword) {
          return showError("Passwords do not match.");
        }

        savePassBtn.disabled = true;
        savePassBtn.textContent = "Saving password...";

        try {
          const { error: updateErr } = await supabase
            .from("customer_management")
            .update({ customer_password: newPassword })
            .eq("customer_id", matchedCustomer.customer_id);

          if (updateErr) {
            showError(updateErr.message || "Could not update password.");
            savePassBtn.disabled = false;
            savePassBtn.textContent = "Save new password";
            return;
          }

          // Clean up temporary Supabase OTP auth session
          await supabase.auth.signOut().catch(() => {});

          toast("Password updated", "You can now log in with your new password.");
          setMode("login");
        } catch (err) {
          showError(err?.message || "Could not save new password.");
          savePassBtn.disabled = false;
          savePassBtn.textContent = "Save new password";
        }
      };
    }
  };

  drawForgot();
}

/* ----------------------------------------------------------------------- init */

function init() {
  if (getCustomerSession()?.customer_id) {
    location.replace(nextUrl);
    return;
  }
  render();
}

init();
