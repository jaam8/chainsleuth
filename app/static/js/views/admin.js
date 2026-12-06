import { api } from "../api.js";
import { h, toast, when, guarded, chainChip, entityChip } from "../dom.js";

const CATEGORIES = ["founder", "exchange", "whale", "contract", "other"];

export async function adminView(root, ctx) {
  if (ctx.me.role !== "admin") {
    root.replaceChildren(h("div", { class: "notice" }, "Administrators only"));
    return;
  }
  const usersBox = h("div", {});
  const entitiesBox = h("div", {});
  const assignBox = h("div", {});

  const name = h("input", { placeholder: "Entity name", required: true, maxlength: 100 });
  const category = h("select", {}, CATEGORIES.map((c) => h("option", { value: c }, c)));
  const description = h("input", { placeholder: "Description", style: "flex:1;min-width:200px" });
  const addEntity = h("button", { type: "submit" }, "Add entity");
  const entityForm = h(
    "form",
    {
      class: "row",
      onsubmit: async (event) => {
        event.preventDefault();
        await guarded(addEntity, async () => {
          try {
            await api("/entities", { method: "POST", body: { name: name.value, category: category.value, description: description.value || null } });
            name.value = "";
            description.value = "";
            await load();
          } catch (err) {
            toast(err.message, "error");
          }
        });
      },
    },
    name,
    category,
    description,
    addEntity,
  );

  async function load() {
    const [users, entities, wallets] = await Promise.all([api("/users", { query: { limit: 200 } }), api("/entities", { query: { limit: 200 } }), api("/wallets", { query: { limit: 200 } })]);

    usersBox.replaceChildren(
      h("div", { class: "table-wrap" }, h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "User"), h("th", {}, "Email"), h("th", {}, "Role"), h("th", {}, "Joined"), h("th", {}, "Active"))),
        h("tbody", {}, users.map((u) => {
          const role = h("select", { disabled: u.id === ctx.me.id, onchange: async () => {
            try {
              await api(`/users/${u.id}`, { method: "PATCH", body: { role: role.value } });
              toast("Role updated", "ok");
            } catch (err) {
              toast(err.message, "error");
            }
          } }, ["user", "admin"].map((r) => h("option", { value: r, selected: r === u.role }, r)));
          const active = h("input", { type: "checkbox", checked: u.is_active, disabled: u.id === ctx.me.id, onchange: async () => {
            try {
              await api(`/users/${u.id}`, { method: "PATCH", body: { is_active: active.checked } });
              toast(active.checked ? "User activated" : "User deactivated", "ok");
            } catch (err) {
              active.checked = !active.checked;
              toast(err.message, "error");
            }
          } });
          return h("tr", {}, h("td", {}, u.username), h("td", { class: "muted" }, u.email), h("td", {}, role), h("td", { class: "muted" }, when(u.created_at)), h("td", {}, active));
        })))),
    );

    entitiesBox.replaceChildren(
      h("div", { class: "table-wrap" }, h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "Entity"), h("th", {}, "Description"), h("th", {}, "Wallets"), h("th", {}))),
        h("tbody", {}, entities.map((e) =>
          h("tr", {}, h("td", {}, entityChip(e)), h("td", { class: "muted" }, e.description || ""), h("td", {}, e.wallets_count),
            h("td", { class: "num" }, h("button", { class: "small danger", onclick: async () => {
              if (!confirm(`Delete entity "${e.name}"? Its wallets will become unlabelled.`)) return;
              await api(`/entities/${e.id}`, { method: "DELETE" });
              await load();
            } }, "Delete"))),
        )))),
    );

    const walletSelect = h("select", {}, wallets.map((w) => h("option", { value: w.id }, `${w.chain.toUpperCase()} ${w.address.slice(0, 16)}…${w.entity ? ` (${w.entity.name})` : ""}`)));
    const entitySelect = h("select", {}, h("option", { value: "" }, "— none —"), entities.map((e) => h("option", { value: e.id }, e.name)));
    const assign = h("button", { type: "submit", disabled: !wallets.length }, "Assign");
    assignBox.replaceChildren(
      h("form", { class: "row", onsubmit: async (event) => {
        event.preventDefault();
        await guarded(assign, async () => {
          try {
            await api(`/wallets/${walletSelect.value}`, { method: "PATCH", body: { entity_id: entitySelect.value ? Number(entitySelect.value) : null } });
            toast("Wallet label updated", "ok");
            await load();
          } catch (err) {
            toast(err.message, "error");
          }
        });
      } }, walletSelect, entitySelect, assign),
    );
  }

  root.replaceChildren(
    h("h1", {}, "Administration"),
    h("div", { class: "stack" },
      h("div", { class: "card" }, h("h2", {}, "Users"), usersBox),
      h("div", { class: "card" }, h("h2", {}, "Known entities"), entityForm, h("div", { style: "margin-top:12px" }, entitiesBox)),
      h("div", { class: "card" }, h("h2", {}, "Label a wallet"), assignBox),
    ),
  );
  try {
    await load();
  } catch (err) {
    toast(err.message, "error");
  }
}
