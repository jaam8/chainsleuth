import { api } from "../api.js";
import { h, num, when, toast, chainChip } from "../dom.js";

export async function alertsView(root, ctx) {
  const watchBox = h("div", {});
  const notifBox = h("div", {});

  async function load() {
    const [watches, notifications] = await Promise.all([api("/watches"), api("/notifications", { query: { limit: 100 } })]);

    watchBox.replaceChildren(
      watches.length
        ? h("div", { class: "table-wrap" }, h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "Chain"), h("th", {}, "Wallet"), h("th", { class: "num" }, "Threshold"), h("th", {}))),
            h("tbody", {}, watches.map((w) =>
              h("tr", {}, h("td", {}, chainChip(w.wallet.chain)), h("td", {}, h("a", { class: "mono", href: `#/wallet/${w.wallet.id}` }, w.wallet.label || w.wallet.address)), h("td", { class: "num" }, `${num(w.threshold, 8)} ${w.wallet.chain.toUpperCase()}`),
                h("td", { class: "num" }, h("button", { class: "small danger", onclick: async () => {
                  await api(`/watches/${w.id}`, { method: "DELETE" });
                  await load();
                } }, "Stop"))),
            ))))
        : h("div", { class: "notice" }, "No watches. Open a wallet and set a movement threshold."),
    );

    notifBox.replaceChildren(
      notifications.length
        ? h("div", {}, notifications.map((n) =>
            h("div", { class: `notif ${n.is_read ? "" : "unread"}` },
              h("div", { style: "flex:1" }, h("div", { class: "msg" }, n.message), h("div", { class: "when" }, `${n.kind.replace("_", " ")} · ${when(n.created_at)}`)),
              n.is_read ? null : h("button", { class: "small secondary", onclick: async () => {
                await api(`/notifications/${n.id}/read`, { method: "POST" });
                await load();
                ctx.refreshBadge();
              } }, "Mark read"),
            ),
          ))
        : h("div", { class: "notice" }, "Nothing yet. Filled orders and wallet movements appear here."),
    );
  }

  root.replaceChildren(
    h("h1", {}, "Alerts"),
    h("div", { class: "stack" },
      h("div", { class: "card" }, h("h2", {}, "Watched wallets"), watchBox),
      h("div", { class: "card" },
        h("div", { class: "row" }, h("h2", { style: "margin:0" }, "Notifications"), h("div", { class: "spacer" }), h("button", { class: "small secondary", onclick: async () => {
          await api("/notifications/read-all", { method: "POST" });
          await load();
          ctx.refreshBadge();
          toast("All marked as read", "ok");
        } }, "Mark all read")),
        notifBox,
      ),
    ),
  );
  try {
    await load();
  } catch (err) {
    toast(err.message, "error");
  }
}
