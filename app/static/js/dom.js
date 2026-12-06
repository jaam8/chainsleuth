export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") el.className = value;
    else if (key.startsWith("on") && typeof value === "function") {
      el.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === "value") el.value = value;
    else if (key === "checked" || key === "disabled" || key === "selected" || key === "hidden") {
      el[key] = Boolean(value);
    } else el.setAttribute(key, value === true ? "" : value);
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child === undefined || child === null || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

export function num(value, max = 8) {
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  return n.toLocaleString("en-US", { maximumFractionDigits: max });
}

export function usd(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
}

export function short(address, head = 8, tail = 6) {
  if (!address || address.length <= head + tail + 3) return address || "";
  return `${address.slice(0, head)}…${address.slice(-tail)}`;
}

export function when(iso) {
  if (!iso) return "never";
  const date = new Date(iso);
  return date.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
}

export function toast(message, kind = "info") {
  const box = document.getElementById("toasts");
  const el = h("div", { class: `toast ${kind}` }, message);
  box.append(el);
  setTimeout(() => el.remove(), 4500);
}

export function catClass(category) {
  return `dot cat-${category || "unknown"}`;
}

export function entityChip(entity) {
  if (!entity) return h("span", { class: "muted" }, "unlabelled");
  return h("span", { class: "chip" }, h("span", { class: catClass(entity.category) }), entity.name);
}

export function chainChip(chain) {
  return h("span", { class: "chip" }, chain.toUpperCase());
}

export function addressLink(chain, address) {
  return h("a", { class: "mono", href: `#/trace/${chain}/${address}`, title: address }, short(address));
}

export async function guarded(button, task) {
  button.disabled = true;
  try {
    return await task();
  } finally {
    button.disabled = false;
  }
}
