import { api } from "../api.js";
import { h, num, when, toast, entityChip, chainChip, guarded } from "../dom.js";

function walletRow(wallet) {
  return h(
    "tr",
    {},
    h("td", {}, chainChip(wallet.chain)),
    h("td", {}, h("a", { class: "mono", href: `#/wallet/${wallet.id}` }, wallet.address)),
    h("td", {}, entityChip(wallet.entity), wallet.label ? h("div", { class: "muted" }, wallet.label) : null),
    h("td", { class: "num" }, wallet.last_synced_at ? `${num(wallet.balance, 6)} ${wallet.chain.toUpperCase()}` : h("span", { class: "muted" }, "syncing…")),
    h("td", { class: "num" }, num(wallet.tx_count, 0)),
  );
}

function walletTable(wallets, emptyText) {
  if (!wallets.length) return h("div", { class: "notice" }, emptyText);
  return h(
    "div",
    { class: "table-wrap" },
    h(
      "table",
      {},
      h("thead", {}, h("tr", {}, h("th", {}, "Chain"), h("th", {}, "Address"), h("th", {}, "Entity"), h("th", { class: "num" }, "Balance"), h("th", { class: "num" }, "Txs"))),
      h("tbody", {}, wallets.map(walletRow)),
    ),
  );
}

export async function explorerView(root) {
  const chain = h("select", { name: "chain" }, h("option", { value: "btc" }, "Bitcoin"), h("option", { value: "eth" }, "Ethereum"));
  const address = h("input", { name: "address", placeholder: "Paste a BTC or ETH address", style: "flex:1;min-width:280px", required: true });
  const label = h("input", { name: "label", placeholder: "Label (optional)", maxlength: 100 });
  const track = h("button", { type: "submit" }, "Track wallet");

  const addForm = h(
    "form",
    {
      class: "row",
      onsubmit: async (event) => {
        event.preventDefault();
        await guarded(track, async () => {
          try {
            const wallet = await api("/wallets", { method: "POST", body: { chain: chain.value, address: address.value.trim(), label: label.value.trim() || null } });
            toast("Wallet added, sync queued", "ok");
            location.hash = `#/wallet/${wallet.id}`;
          } catch (err) {
            toast(err.message, "error");
          }
        });
      },
    },
    chain,
    address,
    label,
    track,
  );

  const topChain = h("select", { onchange: loadTop }, h("option", { value: "btc" }, "Bitcoin"), h("option", { value: "eth" }, "Ethereum"));
  const topBox = h("div", {});
  const listBox = h("div", {});

  async function loadTop() {
    const wallets = await api("/wallets/top", { query: { chain: topChain.value, limit: 10 } });
    topBox.replaceChildren(walletTable(wallets, "No synced wallets yet"));
  }

  root.replaceChildren(
    h("h1", {}, "Explorer"),
    h("div", { class: "stack" },
      h("div", { class: "card" }, h("h2", {}, "Track an address"), addForm),
      h("div", { class: "card" }, h("div", { class: "row" }, h("h2", {}, "Top holders"), h("div", { class: "spacer" }), topChain), topBox),
      h("div", { class: "card" }, h("h2", {}, "All tracked wallets"), listBox),
    ),
  );

  try {
    const [, wallets] = await Promise.all([loadTop(), api("/wallets", { query: { limit: 200 } })]);
    listBox.replaceChildren(walletTable(wallets, "Nothing tracked yet"));
  } catch (err) {
    toast(err.message, "error");
  }
}

export async function walletView(root, ctx, id) {
  root.replaceChildren(h("div", { class: "muted" }, "Loading…"));
  let wallet;
  try {
    wallet = await api(`/wallets/${id}`);
  } catch (err) {
    root.replaceChildren(h("div", { class: "notice" }, err.message));
    return;
  }
  const symbol = wallet.chain.toUpperCase();

  const syncBtn = h(
    "button",
    {
      class: "secondary",
      onclick: async (event) => {
        await guarded(event.currentTarget, async () => {
          try {
            await api(`/wallets/${id}/sync`, { method: "POST" });
            toast("Sync queued, refreshing shortly", "ok");
            setTimeout(() => walletView(root, ctx, id), 2500);
          } catch (err) {
            toast(err.message, "error");
          }
        });
      },
    },
    "Sync now",
  );

  const header = h(
    "div",
    { class: "card" },
    h("div", { class: "row" }, chainChip(wallet.chain), entityChip(wallet.entity), wallet.label ? h("span", { class: "muted" }, wallet.label) : null, h("div", { class: "spacer" }), syncBtn, h("a", { href: `#/trace/${wallet.chain}/${wallet.address}` }, h("button", { class: "secondary", type: "button" }, "Trace"))),
    h("div", { class: "mono", style: "margin-top:10px;word-break:break-all" }, wallet.address),
  );

  const stats = h(
    "div",
    { class: "grid cols-3" },
    h("div", { class: "card stat" }, h("div", { class: "label" }, "Balance"), h("div", { class: "value" }, `${num(wallet.balance, 8)} ${symbol}`)),
    h("div", { class: "card stat" }, h("div", { class: "label" }, "Transactions"), h("div", { class: "value" }, num(wallet.tx_count, 0))),
    h("div", { class: "card stat" }, h("div", { class: "label" }, "Last synced"), h("div", { class: "value", style: "font-size:16px" }, when(wallet.last_synced_at))),
  );

  const chartBox = h("div", {});
  const txBox = h("div", {});

  const threshold = h("input", { type: "number", step: "any", min: "0", placeholder: `Threshold, ${symbol}`, required: true });
  const watchBtn = h("button", { type: "submit" }, "Watch");
  const watchForm = h(
    "form",
    {
      class: "row",
      onsubmit: async (event) => {
        event.preventDefault();
        await guarded(watchBtn, async () => {
          try {
            await api("/watches", { method: "POST", body: { wallet_id: Number(id), threshold: threshold.value } });
            toast("You will be notified about movements above the threshold", "ok");
            threshold.value = "";
          } catch (err) {
            toast(err.message, "error");
          }
        });
      },
    },
    threshold,
    watchBtn,
  );

  const caseSelect = h("select", {});
  const caseBtn = h("button", { type: "submit", class: "secondary" }, "Add to case");
  const caseForm = h(
    "form",
    {
      class: "row",
      onsubmit: async (event) => {
        event.preventDefault();
        if (!caseSelect.value) return;
        await guarded(caseBtn, async () => {
          try {
            await api(`/investigations/${caseSelect.value}/wallets/${id}`, { method: "PUT" });
            toast("Added to investigation", "ok");
          } catch (err) {
            toast(err.message, "error");
          }
        });
      },
    },
    caseSelect,
    caseBtn,
  );

  root.replaceChildren(
    h("div", { class: "row" }, h("a", { href: "#/explorer" }, "← Explorer")),
    h("div", { class: "stack", style: "margin-top:12px" },
      header,
      stats,
      h("div", { class: "grid cols-2" },
        h("div", { class: "card" }, h("h2", {}, "Watch for movements"), watchForm),
        h("div", { class: "card" }, h("h2", {}, "Investigation"), caseForm),
      ),
      h("div", { class: "card" }, h("h2", {}, "Balance history"), chartBox),
      h("div", { class: "card" }, h("h2", {}, "Recent transactions"), txBox),
    ),
  );

  api("/investigations", { query: { limit: 100 } }).then((cases) => {
    if (!cases.length) {
      caseSelect.replaceChildren(h("option", { value: "" }, "No investigations yet"));
      caseBtn.disabled = true;
      return;
    }
    caseSelect.replaceChildren(...cases.map((c) => h("option", { value: c.id }, c.title)));
  });

  const { lineChart } = await import("../charts.js");
  api(`/wallets/${id}/snapshots`, { query: { limit: 200 } })
    .then((snapshots) => {
      const points = snapshots.map((s) => ({ t: new Date(s.taken_at), v: Number(s.balance) })).reverse();
      if (!points.length) chartBox.replaceChildren(h("div", { class: "notice" }, "No snapshots yet"));
      else chartBox.replaceChildren(lineChart(points, { unit: symbol }));
    })
    .catch((err) => chartBox.replaceChildren(h("div", { class: "notice" }, err.message)));

  api(`/wallets/${id}/transactions`, { query: { limit: 25 } })
    .then((transfers) => {
      if (!transfers.length) {
        txBox.replaceChildren(h("div", { class: "notice" }, "No transactions"));
        return;
      }
      const rows = transfers.map((t) => {
        const outgoing = Object.hasOwn(t.sources, wallet.address);
        const peers = Object.entries(outgoing ? t.targets : t.sources).filter(([a]) => a !== wallet.address);
        const amount = outgoing
          ? peers.reduce((sum, [, v]) => sum + Number(v), 0)
          : Number(t.targets[wallet.address] || 0);
        return h(
          "tr",
          {},
          h("td", {}, t.timestamp ? when(t.timestamp) : "pending"),
          h("td", {}, h("span", { class: outgoing ? "neg" : "pos" }, outgoing ? "out" : "in")),
          h("td", {}, peers.slice(0, 2).map(([a]) => h("a", { class: "mono", href: `#/trace/${wallet.chain}/${a}`, title: a, style: "margin-right:8px" }, a.length > 18 ? `${a.slice(0, 8)}…${a.slice(-6)}` : a))),
          h("td", { class: "num" }, `${num(amount, 8)} ${symbol}`),
          h("td", { class: "mono" }, `${t.txid.slice(0, 10)}…`),
        );
      });
      txBox.replaceChildren(
        h("div", { class: "table-wrap" }, h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "Time"), h("th", {}, "Dir"), h("th", {}, "Counterparty"), h("th", { class: "num" }, "Amount"), h("th", {}, "Tx"))), h("tbody", {}, rows))),
      );
    })
    .catch((err) => txBox.replaceChildren(h("div", { class: "notice" }, err.message)));
}
