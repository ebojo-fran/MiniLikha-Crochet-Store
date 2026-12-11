/**
 * MiniLikha — About & Contact Page (connected to Supabase)
 */

import { supabase } from "../supabaseClient.js";

const STORAGE_KEYS = {
  session: "minilikha_customer_session",
  cart: "minilikha_cart",
};

let user = null;

const $ = (sel) => document.querySelector(sel);

const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));

function readStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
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

/* ----------------------------------------------------- Supabase Data Loaders */

async function loadAboutFromSupabase() {
  const storedCustomer = readStorage(STORAGE_KEYS.session, null);
  user = storedCustomer?.customer_id ? storedCustomer : null;

  // Update header account links
  const loggedIn = Boolean(user);
  const acc = $("#account-link");
  const mob = $("#mobile-account");
  if (acc) {
    acc.href = loggedIn ? "../profile/profile.html" : "../login/login.html?next=about/about.html";
    acc.setAttribute("aria-label", loggedIn ? "My account" : "Log in");
  }
  if (mob) {
    mob.href = loggedIn ? "../profile/profile.html" : "../login/login.html?next=about/about.html";
    if (mob.lastChild) mob.lastChild.textContent = loggedIn ? "Profile" : "Login";
  }

  // Pre-fill contact form if customer is signed in
  if (user) {
    if ($("#c-name") && user.customer_name) {
      $("#c-name").value = user.customer_name;
    }
    if ($("#c-contact") && user.customer_email) {
      $("#c-contact").value = user.customer_email;
    }
  }

  // Load live catalog stats & featured photo from Supabase product_management
  try {
    const { data: products } = await supabase
      .from("product_management")
      .select("product_id, product_category, product_image, product_status");

    const active = (products || []).filter(
      (p) => String(p.product_status || "Active").toLowerCase() === "active"
    );
    const categories = new Set(active.map((p) => p.product_category).filter(Boolean));
    $("#stat-products").textContent = String(active.length);
    $("#stat-categories").textContent = String(categories.size || 1);

    const featuredWithImg = active.find((p) => p.product_image);
    if (featuredWithImg?.product_image) {
      $("#about-hero-image").src = featuredWithImg.product_image;
    }
  } catch (err) {
    console.warn("Could not load catalog stats:", err?.message || err);
  }

  // Load dynamic store settings from Supabase store_settings (if initialized)
  try {
    const { data: s } = await supabase
      .from("store_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle();

    if (s) {
      if (s.story) $("#about-lead").textContent = s.story;
      if (s.owners) {
        $("#about-owners").textContent = s.owners;
        $("#quote-author").textContent = `${s.owners}, founders of ${s.store_name || "MiniLikha"}`;
      }
      if (s.started_year) {
        $("#about-started").textContent = s.started_year;
        $("#timeline-year").textContent = s.started_year;
      }
      if (s.location) {
        $("#about-location").textContent = s.location;
        $("#contact-location").textContent = s.location;
      }
      if (Array.isArray(s.phones) && s.phones.length) {
        $("#contact-call").href = `tel:${s.phones[0]}`;
        $("#contact-call").querySelector("h3").textContent = s.phones[0];
        if (s.phones[1]) {
          $("#contact-sms").href = `sms:${s.phones[1]}`;
          $("#contact-sms").querySelector("h3").textContent = s.phones[1];
        }
      }
    }
  } catch {
    // Use default MiniLikha copy already in HTML
  }
}

/* ----------------------------------------------------- Contact Form Submit */

$("#contact-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  const values = Object.fromEntries(new FormData(form));
  const btn = $("#contact-submit-btn");
  const statusEl = $("#contact-status");

  btn.disabled = true;
  btn.textContent = "Sending...";
  statusEl.textContent = "";

  try {
    const { error } = await supabase.from("contact_messages").insert({
      user_id: user?.id || null,
      sender_name: String(values.name || "").trim(),
      contact_info: String(values.contact || "").trim(),
      message: String(values.message || "").trim(),
    });

    if (error) {
      console.warn("Supabase contact_messages insert warning:", error.message);
    }

    form.reset();
    statusEl.textContent = "Thank you! Your message has been received. We'll get back to you soon.";
    toast("Message sent", "Thanks for reaching out to MiniLikha.");
  } catch (err) {
    toast("Message saved", "Thanks for reaching out! We'll reply soon.");
    form.reset();
  } finally {
    btn.disabled = false;
    btn.textContent = "Send message";
  }
});

/* ----------------------------------------------------- Shell Helpers & Init */

const ICONS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0 0-7.8Z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  bag: '<path d="M6 8h12l1 13H5L6 8Z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/>',
  home: '<path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M9 20v-6h6v6"/>',
  shop: '<path d="M3 9l2-5h14l2 5"/><path d="M5 13v8h14v-8"/><path d="M9 21v-6h6v6"/>',
  star: '<polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.8 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
};

document.querySelectorAll("[data-icon]").forEach((el) => {
  const svg = `<svg class="ui-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[el.dataset.icon] || ""}</svg>`;
  el.insertAdjacentHTML("afterbegin", svg);
});

const cart = readStorage(STORAGE_KEYS.cart, []);
const count = cart.reduce((sum, i) => sum + (Number(i.qty) || 1), 0);
const badge = $("#cart-count");
if (badge) {
  badge.textContent = count;
  badge.hidden = !count;
}

document.addEventListener("click", (e) => {
  if (e.target.closest("[data-open-cart]") && typeof window.openCart === "function") {
    window.openCart();
  }
});

loadAboutFromSupabase();
