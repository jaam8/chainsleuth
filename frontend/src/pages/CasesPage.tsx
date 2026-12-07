import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { FolderSearch, Plus, Trash2 } from "lucide-react";
import clsx from "clsx";
import { CaseConnections } from "../components/CaseConnections";
import { Badge, Button, Card, CardHeader, ChainBadge, EmptyState, EntityBadge, Input, Modal, PageHeader, Select, Skeleton, TableWrap, Td, Th } from "../components/ui";
import { api } from "../lib/api";
import { formatNumber, shortAddress, timeAgo } from "../lib/format";
import { keys, useAction, useCases, useWallets } from "../lib/queries";
import type { Investigation } from "../lib/types";

function NewCaseModal({ onClose, onCreated }: { onClose: () => void; onCreated: (id: number) => void }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const create = useAction(() => api<Investigation>("/investigations", { method: "POST", body: { title, description: description || null } }), {
    invalidate: [keys.cases],
    success: "Case created",
    onSuccess: (created) => onCreated(created.id),
  });
  return (
    <Modal open onClose={onClose} title="New case">
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          create.mutate(undefined);
        }}
      >
        <Input label="Title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="e.g. Early Satoshi coins" required autoFocus />
        <Input label="Notes (optional)" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What are you investigating?" />
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={create.isPending} disabled={!title.trim()}>
            Create case
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function CaseDetail({ item, onDeleted }: { item: Investigation; onDeleted: () => void }) {
  const wallets = useWallets();
  const [walletId, setWalletId] = useState("");
  const [confirm, setConfirm] = useState(false);

  const add = useAction(() => api(`/investigations/${item.id}/wallets/${walletId}`, { method: "PUT" }), { invalidate: [keys.cases], success: "Wallet added", onSuccess: () => setWalletId("") });
  const remove = useAction((id: number) => api(`/investigations/${item.id}/wallets/${id}`, { method: "DELETE" }), { invalidate: [keys.cases], success: "Wallet removed" });
  const toggle = useAction(() => api(`/investigations/${item.id}`, { method: "PATCH", body: { status: item.status === "open" ? "closed" : "open" } }), { invalidate: [keys.cases] });
  const del = useAction(() => api(`/investigations/${item.id}`, { method: "DELETE" }), { invalidate: [keys.cases], success: "Case deleted", onSuccess: onDeleted });

  const available = (wallets.data ?? []).filter((w) => !item.wallets.some((x) => x.id === w.id));

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold">{item.title}</h2>
            <Badge tone={item.status === "open" ? "up" : "neutral"}>{item.status}</Badge>
          </div>
          <p className="mt-1 text-sm text-muted">{item.description || "No notes"}</p>
          <p className="mt-1 text-xs text-muted">Created {timeAgo(item.created_at)}</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => toggle.mutate(undefined)} loading={toggle.isPending}>
            {item.status === "open" ? "Close case" : "Reopen"}
          </Button>
          <Button variant="danger" onClick={() => setConfirm(true)} aria-label="Delete case">
            <Trash2 className="size-4" />
          </Button>
        </div>
      </div>

      <CardHeader title={`Wallets (${item.wallets.length})`} />
      {item.wallets.length === 0 ? (
        <EmptyState title="No wallets in this case" hint="Add tracked wallets below, or use “Add to case” on any wallet page." />
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <Th>Wallet</Th>
              <Th align="right">Balance</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {item.wallets.map((w) => (
              <tr key={w.id} className="border-t border-line">
                <Td>
                  <Link to={`/wallets/${w.id}`} className="flex items-center gap-3">
                    <ChainBadge chain={w.chain} />
                    <span>
                      <span className="block text-sm">{w.entity ? <EntityBadge entity={w.entity} /> : w.label ?? "Wallet"}</span>
                      <span className="block font-mono text-xs text-muted">{shortAddress(w.address, 10, 8)}</span>
                    </span>
                  </Link>
                </Td>
                <Td align="right">
                  {formatNumber(w.balance, 6)} {w.native_asset}
                </Td>
                <Td align="right">
                  <Button size="sm" variant="ghost" onClick={() => remove.mutate(w.id)} aria-label="Remove">
                    Remove
                  </Button>
                </Td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}

      <form
        className="flex gap-2 border-t border-line p-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (walletId) add.mutate(undefined);
        }}
      >
        <div className="flex-1">
          <Select aria-label="Wallet to add" value={walletId} onChange={(e) => setWalletId(e.target.value)}>
            <option value="">{available.length ? "Add a tracked wallet…" : "No more wallets to add"}</option>
            {available.map((w) => (
              <option key={w.id} value={w.id}>
                {w.chain.toUpperCase()} · {w.entity?.name ?? w.label ?? shortAddress(w.address, 10, 6)}
              </option>
            ))}
          </Select>
        </div>
        <Button type="submit" variant="primary" disabled={!walletId} loading={add.isPending}>
          <Plus className="size-4" /> Add
        </Button>
      </form>

      <Modal open={confirm} onClose={() => setConfirm(false)} title="Delete this case?">
        <p className="text-sm text-muted">“{item.title}” will be removed. The wallets themselves stay tracked.</p>
        <div className="mt-4 flex justify-end gap-2">
          <Button onClick={() => setConfirm(false)}>Cancel</Button>
          <Button variant="danger" loading={del.isPending} onClick={() => del.mutate(undefined)}>
            Delete
          </Button>
        </div>
      </Modal>
    </Card>
  );
}

export default function CasesPage() {
  const params = useParams();
  const navigate = useNavigate();
  const cases = useCases();
  const [creating, setCreating] = useState(false);
  const items = cases.data ?? [];
  const selected = items.find((c) => String(c.id) === params.id) ?? (params.id ? undefined : items[0]);

  return (
    <div className="mx-auto max-w-7xl p-6">
      <PageHeader
        title="Cases"
        subtitle="Group wallets into investigations and keep your notes together"
        actions={
          <Button variant="primary" onClick={() => setCreating(true)}>
            <Plus className="size-4" /> New case
          </Button>
        }
      />
      {cases.isLoading ? (
        <Skeleton className="h-64" />
      ) : items.length === 0 ? (
        <Card>
          <EmptyState
            icon={<FolderSearch className="size-8" />}
            title="No cases yet"
            hint="A case is a folder for the wallets you are investigating."
            action={
              <Button variant="primary" onClick={() => setCreating(true)}>
                Create your first case
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
          <Card className="h-fit overflow-hidden">
            <ul>
              {items.map((c) => (
                <li key={c.id}>
                  <button
                    onClick={() => navigate(`/cases/${c.id}`)}
                    className={clsx("w-full cursor-pointer border-b border-line px-4 py-3 text-left transition last:border-b-0 hover:bg-panel2/60", selected?.id === c.id && "bg-panel2")}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium">{c.title}</span>
                      <Badge tone={c.status === "open" ? "up" : "neutral"}>{c.status}</Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-muted">
                      {c.wallets.length} wallet{c.wallets.length === 1 ? "" : "s"}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
          {selected ? (
            <div className="min-w-0 space-y-4">
              <CaseDetail key={selected.id} item={selected} onDeleted={() => navigate("/cases")} />
              <CaseConnections key={`links-${selected.id}`} item={selected} />
            </div>
          ) : (
            <Card>
              <EmptyState title="Case not found" />
            </Card>
          )}
        </div>
      )}
      {creating && (
        <NewCaseModal
          onClose={() => setCreating(false)}
          onCreated={(id) => {
            setCreating(false);
            navigate(`/cases/${id}`);
          }}
        />
      )}
    </div>
  );
}
