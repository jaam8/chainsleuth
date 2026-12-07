import { useState } from "react";
import { Navigate } from "react-router-dom";
import clsx from "clsx";
import { Badge, Button, Card, ChainBadge, EntityBadge, Input, PageHeader, Select, Skeleton, Tabs, TableWrap, Td, Th } from "../components/ui";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatDateTime, shortAddress } from "../lib/format";
import { keys, useAction, useEntities, useUsers, useWallets } from "../lib/queries";
import type { Category, Role } from "../lib/types";

const CATEGORIES: Category[] = ["founder", "exchange", "whale", "contract", "other"];

function Switch({ checked, onChange, disabled }: { checked: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={clsx("relative h-5 w-9 cursor-pointer rounded-full transition disabled:cursor-not-allowed disabled:opacity-40", checked ? "bg-up" : "bg-line")}
    >
      <span className={clsx("absolute top-0.5 size-4 rounded-full bg-white transition", checked ? "left-[18px]" : "left-0.5")} />
    </button>
  );
}

function UsersTab() {
  const { user: me } = useAuth();
  const users = useUsers();
  const update = useAction((vars: { id: number; role?: Role; is_active?: boolean }) => api(`/users/${vars.id}`, { method: "PATCH", body: { role: vars.role, is_active: vars.is_active } }), {
    invalidate: [keys.users],
    success: "User updated",
  });
  if (users.isLoading) return <Skeleton className="m-4 h-40" />;
  return (
    <TableWrap>
      <thead>
        <tr>
          <Th>User</Th>
          <Th>Role</Th>
          <Th>Joined</Th>
          <Th align="right">Active</Th>
        </tr>
      </thead>
      <tbody>
        {(users.data ?? []).map((u) => (
          <tr key={u.id} className="border-t border-line">
            <Td>
              <span className="block text-sm font-medium">{u.username}</span>
              <span className="block text-xs text-muted">{u.email}</span>
            </Td>
            <Td>
              <div className="w-28">
                <Select aria-label="Role" value={u.role} disabled={u.id === me?.id} onChange={(e) => update.mutate({ id: u.id, role: e.target.value as Role })}>
                  <option value="user">user</option>
                  <option value="admin">admin</option>
                </Select>
              </div>
            </Td>
            <Td className="text-muted">{formatDateTime(u.created_at)}</Td>
            <Td align="right">
              <Switch checked={u.is_active} disabled={u.id === me?.id} onChange={(value) => update.mutate({ id: u.id, is_active: value })} />
            </Td>
          </tr>
        ))}
      </tbody>
    </TableWrap>
  );
}

function EntitiesTab() {
  const entities = useEntities();
  const [name, setName] = useState("");
  const [category, setCategory] = useState<Category>("exchange");
  const [description, setDescription] = useState("");
  const create = useAction(() => api("/entities", { method: "POST", body: { name, category, description: description || null } }), {
    invalidate: [keys.entities],
    success: "Entity added",
    onSuccess: () => {
      setName("");
      setDescription("");
    },
  });
  const remove = useAction((id: number) => api(`/entities/${id}`, { method: "DELETE" }), { invalidate: [keys.entities, ["wallets"], ["wallets-top"]], success: "Entity deleted" });

  return (
    <>
      <form
        className="grid gap-3 border-b border-line p-4 md:grid-cols-[1fr_160px_2fr_auto] md:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          create.mutate(undefined);
        }}
      >
        <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Binance" required maxLength={100} />
        <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value as Category)}>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
        <Input label="Description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional" />
        <Button type="submit" variant="primary" loading={create.isPending} disabled={!name.trim()}>
          Add entity
        </Button>
      </form>
      {entities.isLoading ? (
        <Skeleton className="m-4 h-40" />
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <Th>Entity</Th>
              <Th>Description</Th>
              <Th align="right">Wallets</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {(entities.data ?? []).map((e) => (
              <tr key={e.id} className="border-t border-line">
                <Td>
                  <EntityBadge entity={e} />
                </Td>
                <Td className="text-muted">{e.description}</Td>
                <Td align="right">{e.wallets_count}</Td>
                <Td align="right">
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => {
                      if (confirm(`Delete “${e.name}”? Its wallets will become unlabelled.`)) remove.mutate(e.id);
                    }}
                  >
                    Delete
                  </Button>
                </Td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
    </>
  );
}

function LabelsTab() {
  const wallets = useWallets();
  const entities = useEntities();
  const [walletId, setWalletId] = useState("");
  const [entityId, setEntityId] = useState("");
  const assign = useAction((vars: { wallet: number; entity: number | null }) => api(`/wallets/${vars.wallet}`, { method: "PATCH", body: { entity_id: vars.entity } }), {
    invalidate: [["wallets"], ["wallets-top"], keys.entities],
    success: "Wallet label updated",
  });
  return (
    <>
      <form
        className="grid gap-3 border-b border-line p-4 md:grid-cols-[2fr_1fr_auto] md:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          assign.mutate({ wallet: Number(walletId), entity: entityId ? Number(entityId) : null });
        }}
      >
        <Select label="Wallet" value={walletId} onChange={(e) => setWalletId(e.target.value)} required>
          <option value="">Choose a wallet…</option>
          {(wallets.data ?? []).map((w) => (
            <option key={w.id} value={w.id}>
              {w.chain.toUpperCase()} · {shortAddress(w.address, 10, 8)}
              {w.entity ? ` (${w.entity.name})` : ""}
            </option>
          ))}
        </Select>
        <Select label="Entity" value={entityId} onChange={(e) => setEntityId(e.target.value)}>
          <option value="">— none —</option>
          {(entities.data ?? []).map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </Select>
        <Button type="submit" variant="primary" loading={assign.isPending} disabled={!walletId}>
          Assign
        </Button>
      </form>
      <TableWrap>
        <thead>
          <tr>
            <Th>Wallet</Th>
            <Th>Entity</Th>
          </tr>
        </thead>
        <tbody>
          {(wallets.data ?? []).map((w) => (
            <tr key={w.id} className="border-t border-line">
              <Td>
                <span className="flex items-center gap-3">
                  <ChainBadge chain={w.chain} />
                  <span className="font-mono text-xs">{shortAddress(w.address, 12, 8)}</span>
                </span>
              </Td>
              <Td>{w.entity ? <Badge tone="neutral">{w.entity.name}</Badge> : <span className="text-xs text-muted">Unlabelled</span>}</Td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
    </>
  );
}

export default function AdminPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<"users" | "entities" | "labels">("users");
  if (user && user.role !== "admin") return <Navigate to="/trade/BTC" replace />;
  return (
    <div className="mx-auto max-w-5xl p-6">
      <PageHeader title="Admin" subtitle="Manage users and the directory of known entities" />
      <Card>
        <Tabs
          className="px-2"
          value={tab}
          onChange={setTab}
          items={[
            { value: "users", label: "Users" },
            { value: "entities", label: "Known entities" },
            { value: "labels", label: "Wallet labels" },
          ]}
        />
        {tab === "users" && <UsersTab />}
        {tab === "entities" && <EntitiesTab />}
        {tab === "labels" && <LabelsTab />}
      </Card>
    </div>
  );
}
