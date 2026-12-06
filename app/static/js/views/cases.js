import { api } from "../api.js";
import { h, when, toast, entityChip, chainChip, guarded, num } from "../dom.js";

export async function casesView(root, ctx) {
  const title = h("input", { placeholder: "Case title", required: true, maxlength: 200, style: "flex:1;min-width:240px" });
  const description = h("input", { placeholder: "Description (optional)", style: "flex:2;min-width:240px" });
  const create = h("button", { type: "submit" }, "Create case");
  const list = h("div", { class: "stack" });

  const form = h(
    "form",
    {
      class: "row",
      onsubmit: async (event) => {
        event.preventDefault();
        await guarded(create, async () => {
          try {
            await api("/investigations", { method: "POST", body: { title: title.value, description: description.value || null } });
            title.value = "";
            description.value = "";
            await load();
          } catch (err) {
            toast(err.message, "error");
          }
        });
      },
    },
    title,
    description,
    create,
  );

  async function load() {
    const [cases, wallets] = await Promise.all([api("/investigations", { query: { limit: 100 } }), api("/wallets", { query: { limit: 200 } })]);
    if (!cases.length) {
      list.replaceChildren(h("div", { class: "notice" }, "No investigations yet. Create your first case above."));
      return;
    }
    list.replaceChildren(...cases.map((c) => caseCard(c, wallets)));
  }

  function caseCard(item, allWallets) {
    const available = allWallets.filter((w) => !item.wallets.some((x) => x.id === w.id));
    const select = h("select", {}, available.map((w) => h("option", { value: w.id }, `${w.chain.toUpperCase()} ${w.label || w.address.slice(0, 14)}`)));
    const add = h("button", { class: "small secondary", type: "button", disabled: !available.length, onclick: async () => {
      try {
        await api(`/investigations/${item.id}/wallets/${select.value}`, { method: "PUT" });
        await load();
      } catch (err) {
        toast(err.message, "error");
      }
    } }, "Add wallet");

    const rows = item.wallets.map((w) =>
      h("tr", {}, h("td", {}, chainChip(w.chain)), h("td", {}, h("a", { class: "mono", href: `#/wallet/${w.id}` }, w.address)), h("td", {}, entityChip(w.entity)), h("td", { class: "num" }, `${num(w.balance, 6)} ${w.chain.toUpperCase()}`),
        h("td", { class: "num" }, h("button", { class: "small danger", onclick: async () => {
          await api(`/investigations/${item.id}/wallets/${w.id}`, { method: "DELETE" });
          await load();
        } }, "Remove"))),
    );

    return h(
      "div",
      { class: "card" },
      h("div", { class: "row" },
        h("h2", { style: "margin:0" }, item.title),
        h("span", { class: "chip" }, item.status),
        h("span", { class: "muted" }, when(item.created_at)),
        h("div", { class: "spacer" }),
        h("button", { class: "small secondary", onclick: async () => {
          await api(`/investigations/${item.id}`, { method: "PATCH", body: { status: item.status === "open" ? "closed" : "open" } });
          await load();
        } }, item.status === "open" ? "Close" : "Reopen"),
        h("button", { class: "small danger", onclick: async () => {
          if (!confirm(`Delete case "${item.title}"?`)) return;
          await api(`/investigations/${item.id}`, { method: "DELETE" });
          await load();
        } }, "Delete"),
      ),
      item.description ? h("p", { class: "muted" }, item.description) : null,
      rows.length
        ? h("div", { class: "table-wrap" }, h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "Chain"), h("th", {}, "Address"), h("th", {}, "Entity"), h("th", { class: "num" }, "Balance"), h("th", {}))), h("tbody", {}, rows)))
        : h("div", { class: "notice", style: "margin:12px 0" }, "No wallets in this case"),
      h("div", { class: "row", style: "margin-top:12px" }, select, add),
    );
  }

  root.replaceChildren(h("h1", {}, "Investigations"), h("div", { class: "stack" }, h("div", { class: "card" }, h("h2", {}, "New case"), form), list));
  try {
    await load();
  } catch (err) {
    toast(err.message, "error");
  }
}
