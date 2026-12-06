import { api } from "../api.js";
import { h, num, short, toast, entityChip, guarded, catClass } from "../dom.js";
import { renderGraph, LEGEND } from "../graph.js";

export async function traceView(root, ctx, chainArg, addressArg) {
  const chain = h("select", { name: "chain" }, h("option", { value: "btc" }, "Bitcoin"), h("option", { value: "eth" }, "Ethereum"));
  const address = h("input", { name: "address", placeholder: "Address to trace", style: "flex:1;min-width:300px", required: true });
  const depth = h("select", {}, [1, 2, 3].map((d) => h("option", { value: d }, `Depth ${d}`)));
  const breadth = h("select", {}, [3, 5, 8, 10].map((b) => h("option", { value: b, selected: b === 5 }, `${b} per node`)));
  const run = h("button", { type: "submit" }, "Trace");
  const output = h("div", {});

  if (chainArg) chain.value = chainArg;
  if (addressArg) address.value = addressArg;

  async function trace() {
    output.replaceChildren(h("div", { class: "notice" }, "Tracing counterparties…"));
    history.replaceState(null, "", `#/trace/${chain.value}/${address.value.trim()}`);
    try {
      const graph = await api("/trace", { query: { chain: chain.value, address: address.value.trim(), depth: depth.value, breadth: breadth.value } });
      show(graph);
    } catch (err) {
      output.replaceChildren(h("div", { class: "notice" }, err.message));
      toast(err.message, "error");
    }
  }

  function show(graph) {
    const panel = h("div", { class: "card" }, h("div", { class: "muted" }, "Select a node to inspect it"));
    const select = (node) => {
      const related = graph.edges.filter((e) => e.source === node.address || e.target === node.address);
      panel.replaceChildren(
        h("h2", {}, node.entity || node.label || short(node.address, 10, 8)),
        h("div", { class: "mono", style: "word-break:break-all" }, node.address),
        h("div", { class: "row", style: "margin:10px 0" }, entityChip(node.entity ? { name: node.entity, category: node.category } : null), h("span", { class: "chip" }, `depth ${node.depth}`)),
        h("div", { class: "row" },
          h("button", { class: "small", onclick: () => {
            chain.value = graph.chain;
            address.value = node.address;
            trace();
          } }, "Trace from here"),
          h("button", { class: "small secondary", onclick: async () => {
            try {
              const wallet = await api("/wallets", { method: "POST", body: { chain: graph.chain, address: node.address } });
              location.hash = `#/wallet/${wallet.id}`;
            } catch (err) {
              toast(err.message, "error");
            }
          } }, "Track wallet"),
        ),
        h("div", { class: "muted", style: "margin-top:12px" }, `${related.length} connection${related.length === 1 ? "" : "s"} in this graph`),
      );
    };

    const edgeRows = [...graph.edges]
      .sort((a, b) => Number(b.value) - Number(a.value))
      .map((e) =>
        h("tr", {}, h("td", { class: "mono", title: e.source }, short(e.source, 10, 6)), h("td", { class: "mono", title: e.target }, short(e.target, 10, 6)), h("td", { class: "num" }, num(e.value, 8)), h("td", { class: "num" }, e.tx_count)),
      );

    output.replaceChildren(
      h("div", { class: "stack" },
        h("div", { class: "row" },
          h("div", { class: "legend" }, LEGEND.map(([key, name]) => h("span", {}, h("span", { class: catClass(key) }), name))),
          h("div", { class: "spacer" }),
          h("span", { class: "muted" }, `${graph.nodes.length} nodes · ${graph.edges.length} edges${graph.truncated ? " · truncated" : ""}`),
        ),
        h("div", { class: "grid", style: "grid-template-columns:minmax(0,3fr) minmax(0,1fr)" }, renderGraph(graph, { onSelect: select }), panel),
        h("div", { class: "card" }, h("h2", {}, "Flows"), h("div", { class: "table-wrap" }, h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "From"), h("th", {}, "To"), h("th", { class: "num" }, "Value"), h("th", { class: "num" }, "Txs"))), h("tbody", {}, edgeRows)))),
      ),
    );
  }

  const form = h(
    "form",
    {
      class: "row",
      onsubmit: async (event) => {
        event.preventDefault();
        await guarded(run, trace);
      },
    },
    chain,
    address,
    depth,
    breadth,
    run,
  );

  root.replaceChildren(h("h1", {}, "Trace"), h("div", { class: "stack" }, h("div", { class: "card" }, form), output));
  if (addressArg) await trace();
  else output.replaceChildren(h("div", { class: "notice" }, "Enter an address to map who it transacts with"));
}
