import { api } from "../api.js";
import { h, num, usd, when, toast, guarded } from "../dom.js";

export async function tradingView(root, ctx) {
  const priceBox = h("div", { class: "grid cols-4" });
  const portfolioBox = h("div", {});
  const openBox = h("div", {});
  const tradesBox = h("div", {});
  const boardBox = h("div", {});

  const asset = h("select", {}, h("option", { value: "BTC" }, "BTC"), h("option", { value: "ETH" }, "ETH"));
  const side = h("select", {}, h("option", { value: "buy" }, "Buy"), h("option", { value: "sell" }, "Sell"));
  const type = h("select", { onchange: () => (limitField.hidden = type.value !== "limit") }, h("option", { value: "market" }, "Market"), h("option", { value: "limit" }, "Limit"));
  const quantity = h("input", { type: "number", step: "any", min: "0", required: true, placeholder: "0.1" });
  const limit = h("input", { type: "number", step: "any", min: "0", placeholder: "USD" });
  const limitField = h("label", { class: "field", hidden: true }, "Limit price", limit);
  const submit = h("button", { type: "submit" }, "Place order");

  const orderForm = h(
    "form",
    {
      class: "row",
      style: "align-items:flex-end",
      onsubmit: async (event) => {
        event.preventDefault();
        const body = { asset: asset.value, side: side.value, order_type: type.value, quantity: quantity.value };
        if (type.value === "limit") body.limit_price = limit.value;
        await guarded(submit, async () => {
          try {
            const order = await api("/trading/orders", { method: "POST", body });
            toast(order.status === "filled" ? `Filled at ${usd(order.fill_price)}` : "Limit order placed", "ok");
            quantity.value = "";
            await refresh();
            ctx.refreshBadge();
          } catch (err) {
            toast(err.message, "error");
          }
        });
      },
    },
    h("label", { class: "field" }, "Asset", asset),
    h("label", { class: "field" }, "Side", side),
    h("label", { class: "field" }, "Type", type),
    h("label", { class: "field" }, "Quantity", quantity),
    limitField,
    submit,
  );

  function table(headers, rows, empty) {
    if (!rows.length) return h("div", { class: "notice" }, empty);
    return h("div", { class: "table-wrap" }, h("table", {}, h("thead", {}, h("tr", {}, headers.map(([t, cls]) => h("th", { class: cls }, t)))), h("tbody", {}, rows)));
  }

  async function refresh() {
    const [prices, portfolio, orders, trades, board] = await Promise.all([
      api("/trading/prices"),
      api("/trading/portfolio"),
      api("/trading/orders", { query: { status: "open" } }),
      api("/trading/trades", { query: { limit: 20 } }),
      api("/trading/leaderboard", { query: { limit: 10 } }),
    ]);

    priceBox.replaceChildren(
      ...Object.entries(prices.prices).map(([sym, price]) =>
        h("div", { class: "card stat" }, h("div", { class: "label" }, `${sym} / USD`), h("div", { class: "value" }, usd(price))),
      ),
      h("div", { class: "card stat" }, h("div", { class: "label" }, "Cash"), h("div", { class: "value" }, usd(portfolio.usd_balance))),
      h("div", { class: "card stat" }, h("div", { class: "label" }, "Equity"), h("div", { class: "value" }, usd(portfolio.equity_usd)), h("div", { class: "sub" }, `${Number(portfolio.equity_usd) - 10000 >= 0 ? "+" : ""}${usd(Number(portfolio.equity_usd) - 10000)} vs start`)),
    );

    portfolioBox.replaceChildren(
      table(
        [["Asset"], ["Amount", "num"], ["Price", "num"], ["Value", "num"]],
        portfolio.positions.filter((p) => Number(p.amount) > 0).map((p) => h("tr", {}, h("td", {}, p.asset), h("td", { class: "num" }, num(p.amount, 8)), h("td", { class: "num" }, usd(p.price)), h("td", { class: "num" }, usd(p.value_usd)))),
        "No positions yet. Place your first order.",
      ),
    );

    openBox.replaceChildren(
      table(
        [["Order"], ["Side"], ["Qty", "num"], ["Limit", "num"], [""]],
        orders.map((o) =>
          h("tr", {}, h("td", {}, `#${o.id} ${o.asset}`), h("td", {}, h("span", { class: o.side === "buy" ? "pos" : "neg" }, o.side)), h("td", { class: "num" }, num(o.quantity, 8)), h("td", { class: "num" }, usd(o.limit_price)),
            h("td", { class: "num" }, h("button", { class: "small danger", onclick: async () => {
              try {
                await api(`/trading/orders/${o.id}`, { method: "DELETE" });
                toast("Order cancelled", "ok");
                refresh();
              } catch (err) {
                toast(err.message, "error");
              }
            } }, "Cancel"))),
        ),
        "No open limit orders",
      ),
    );

    tradesBox.replaceChildren(
      table(
        [["Time"], ["Asset"], ["Side"], ["Qty", "num"], ["Price", "num"]],
        trades.map((t) => h("tr", {}, h("td", {}, when(t.created_at)), h("td", {}, t.asset), h("td", {}, h("span", { class: t.side === "buy" ? "pos" : "neg" }, t.side)), h("td", { class: "num" }, num(t.quantity, 8)), h("td", { class: "num" }, usd(t.price)))),
        "No trades yet",
      ),
    );

    boardBox.replaceChildren(
      table(
        [["#"], ["Trader"], ["Equity", "num"]],
        board.map((r) => h("tr", {}, h("td", {}, r.rank), h("td", {}, r.username, r.username === ctx.me.username ? h("span", { class: "muted" }, " (you)") : null), h("td", { class: "num" }, usd(r.equity_usd)))),
        "No traders yet",
      ),
    );
  }

  root.replaceChildren(
    h("h1", {}, "Paper trading"),
    h("div", { class: "stack" },
      priceBox,
      h("div", { class: "card" }, h("h2", {}, "New order"), orderForm),
      h("div", { class: "grid cols-2" },
        h("div", { class: "card" }, h("h2", {}, "Positions"), portfolioBox),
        h("div", { class: "card" }, h("h2", {}, "Open limit orders"), openBox),
      ),
      h("div", { class: "grid cols-2" },
        h("div", { class: "card" }, h("h2", {}, "Recent trades"), tradesBox),
        h("div", { class: "card" }, h("h2", {}, "Leaderboard"), boardBox),
      ),
    ),
  );

  try {
    await refresh();
  } catch (err) {
    toast(err.message, "error");
  }
}
