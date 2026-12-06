import { api, session } from "./api.js";
import { h } from "./dom.js";
import { authView } from "./views/auth.js";
import { explorerView, walletView } from "./views/explorer.js";
import { traceView } from "./views/trace.js";
import { tradingView } from "./views/trading.js";
import { casesView } from "./views/cases.js";
import { alertsView } from "./views/alerts.js";
import { adminView } from "./views/admin.js";

const topbar = document.getElementById("topbar");
const nav = document.getElementById("nav");
const userBox = document.getElementById("user");
const view = document.getElementById("view");

const ctx = { me: null, start, refreshBadge };

const ROUTES = {
  explorer: explorerView,
  wallet: walletView,
  trace: traceView,
  trading: tradingView,
  cases: casesView,
  alerts: alertsView,
  admin: adminView,
};

let badge = null;
let pollTimer = null;

async function refreshBadge() {
  if (!badge || !session.token) return;
  try {
    const unread = await api("/notifications", { query: { unread_only: true, limit: 100 } });
    badge.textContent = unread.length;
    badge.hidden = unread.length === 0;
  } catch {
    badge.hidden = true;
  }
}

function buildNav() {
  badge = h("span", { class: "badge-count", hidden: true });
  const links = [
    ["explorer", "Explorer"],
    ["trace", "Trace"],
    ["trading", "Trading"],
    ["cases", "Cases"],
    ["alerts", "Alerts", badge],
  ];
  if (ctx.me.role === "admin") links.push(["admin", "Admin"]);
  nav.replaceChildren(...links.map(([key, label, extra]) => h("a", { href: `#/${key}`, "data-route": key }, label, extra)));
  userBox.replaceChildren(
    h("span", {}, ctx.me.username, ctx.me.role === "admin" ? " · admin" : ""),
    h("button", { class: "secondary small", onclick: logout }, "Sign out"),
  );
  topbar.hidden = false;
  refreshBadge();
  clearInterval(pollTimer);
  pollTimer = setInterval(refreshBadge, 30000);
}

function logout() {
  session.clear();
  ctx.me = null;
  clearInterval(pollTimer);
  topbar.hidden = true;
  location.hash = "#/login";
}

async function start() {
  ctx.me = await api("/auth/me");
  buildNav();
}

async function route() {
  const [name, ...args] = location.hash.replace(/^#\/?/, "").split("/");
  if (!session.token) {
    topbar.hidden = true;
    authView(view, ctx);
    if (name !== "login") history.replaceState(null, "", "#/login");
    return;
  }
  if (!ctx.me) {
    try {
      await start();
    } catch {
      session.clear();
      authView(view, ctx);
      return;
    }
  }
  const key = ROUTES[name] ? name : "explorer";
  if (key !== name) history.replaceState(null, "", `#/${key}`);
  for (const link of nav.querySelectorAll("a")) {
    const active = link.dataset.route === key || (key === "wallet" && link.dataset.route === "explorer");
    link.classList.toggle("active", active);
  }
  window.scrollTo(0, 0);
  await ROUTES[key](view, ctx, ...args);
}

window.addEventListener("hashchange", route);
route();
