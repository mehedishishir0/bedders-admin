"use client";

import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { Search, Eye, ChevronLeft, ChevronRight, X, Check, Ban, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const backendUrl = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8080/api/v1";
const PAGE_SIZE = 10;

/** Account types that need approval before they appear publicly. */
const ROLES: { value: string; label: string }[] = [
  { value: "", label: "All account types" },
  { value: "care_company", label: "Care Company" },
  { value: "agency", label: "Agency" },
  { value: "supplier", label: "Supplier" },
  { value: "service_provider", label: "Service Provider" },
  { value: "carer", label: "Carer" },
];
const ROLE_LABEL = Object.fromEntries(ROLES.filter((r) => r.value).map((r) => [r.value, r.label]));

const TABS: { value: string; label: string }[] = [
  { value: "pending", label: "Pending" },
  { value: "active", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "suspended", label: "Suspended" },
  { value: "", label: "All" },
];
const STATUS_LABEL: Record<string, string> = {
  pending: "Pending",
  active: "Approved",
  rejected: "Rejected",
  suspended: "Suspended",
  deleted: "Deleted",
};

interface ProfileRow {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  location: string;
  createdAt?: string;
}

const statusBadge = (status: string) => {
  switch (status) {
    case "active":
      return "border-emerald-200 bg-emerald-50 text-emerald-700";
    case "rejected":
    case "suspended":
      return "border-red-200 bg-red-50 text-red-600";
    default:
      return "border-amber-200 bg-amber-50 text-amber-700";
  }
};

/** Detail fields worth checking before approving, from the backing profile. */
const DETAIL_FIELDS: [string, string][] = [
  ["companyName", "Company name"],
  ["name", "Name"],
  ["organizationType", "Organisation type"],
  ["cqcRegistrationNumber", "CQC number"],
  ["registerNumber", "Registration number"],
  ["bussinessResgistrationNumber", "Registration number"],
  ["phone", "Phone"],
  ["phoneNumber", "Phone"],
  ["address", "Address"],
  ["postCode", "Postcode"],
  ["website", "Website"],
  ["websiteLink", "Website"],
];

export default function ApprovalsTable() {
  const { data: session } = useSession();
  const token = session?.user?.accessToken || "";
  const queryClient = useQueryClient();

  const [status, setStatus] = useState("pending");
  const [role, setRole] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [viewing, setViewing] = useState<ProfileRow | null>(null);

  // Debounce search typing.
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["approvals", status, role, search, page],
    enabled: !!token,
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
      if (status) params.set("status", status);
      if (role) params.set("role", role);
      if (search) params.set("search", search);
      const res = await fetch(`${backendUrl}/profiles/admin/get-profiles?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.message || "Failed to load approvals");
      return body as { data: ProfileRow[]; meta: { page: number; limit: number; total: number } };
    },
  });

  const rows = (data?.data || []).filter((r) => r.role !== "admin" && r.role !== "family");
  const total = data?.meta?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const detail = useQuery({
    queryKey: ["approval-detail", viewing?.id],
    enabled: !!token && !!viewing,
    queryFn: async () => {
      const res = await fetch(`${backendUrl}/profiles/admin/get-profile/${viewing!.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.message || "Failed to load profile");
      return body?.data as { user?: Record<string, any>; profile?: Record<string, any> };
    },
  });

  const action = useMutation({
    mutationFn: async ({ act, userId }: { act: "approve" | "reject" | "suspend" | "reactivate"; userId: string }) => {
      const res = await fetch(`${backendUrl}/profiles/admin/${act}-profile`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ userId, reason: `${act} from admin approvals` }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.message || `Could not ${act} this account`);
      return body;
    },
    onSuccess: (_d, v) => {
      toast.success(
        v.act === "approve" ? "Account approved" : v.act === "reject" ? "Account rejected" : `Account ${v.act}d`
      );
      setViewing(null);
      queryClient.invalidateQueries({ queryKey: ["approvals"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-home"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const actionsFor = (row: ProfileRow) => {
    const busy = action.isPending && action.variables?.userId === row.id;
    const btn = (act: "approve" | "reject" | "suspend" | "reactivate", label: string, tone: string, Icon: typeof Check) => (
      <button
        key={act}
        type="button"
        disabled={action.isPending}
        onClick={() => action.mutate({ act, userId: row.id })}
        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold disabled:opacity-50 ${tone}`}
      >
        {busy && action.variables?.act === act ? <Loader2 className="h-3 w-3 animate-spin" /> : <Icon className="h-3 w-3" />}
        {label}
      </button>
    );
    if (row.status === "pending")
      return [
        btn("approve", "Approve", "bg-emerald-600 text-white hover:bg-emerald-700", Check),
        btn("reject", "Reject", "border border-red-200 text-red-600 hover:bg-red-50", X),
      ];
    if (row.status === "active") return [btn("suspend", "Suspend", "border border-red-200 text-red-600 hover:bg-red-50", Ban)];
    if (row.status === "rejected" || row.status === "suspended")
      return [btn("reactivate", "Approve", "bg-emerald-600 text-white hover:bg-emerald-700", Check)];
    return [];
  };

  const formatValue = (v: unknown) =>
    v === undefined || v === null || v === "" ? null : typeof v === "object" ? null : String(v);

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="text-xl font-bold text-slate-800">Approvals</h1>
        <p className="text-xs text-slate-500">
          New business and carer accounts waiting for review. Approved accounts appear in public search.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <button
              key={t.label}
              type="button"
              onClick={() => {
                setStatus(t.value);
                setPage(1);
              }}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                status === t.value ? "bg-[#2B6CB0] text-white" : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-3">
          <select
            value={role}
            onChange={(e) => {
              setRole(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by account type"
            className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-600"
          >
            {ROLES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search name, email or location"
              aria-label="Search accounts"
              className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-xs outline-none focus:border-[#2B6CB0]"
            />
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#2B6CB0] font-semibold text-white">
              <tr>
                <th className="px-5 py-3.5">Name</th>
                <th className="px-5 py-3.5">Account type</th>
                <th className="px-5 py-3.5">Location</th>
                <th className="px-5 py-3.5">Joined</th>
                <th className="px-5 py-3.5 text-center">Status</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {isLoading || !token ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                  </td>
                </tr>
              ) : isError ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-red-500">Could not load accounts.</td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    {status === "pending" ? "Nothing waiting for approval." : "No accounts found."}
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-slate-800">{row.name || "—"}</div>
                      <div className="text-[11px] text-slate-400">{row.email}</div>
                    </td>
                    <td className="px-5 py-3.5">{ROLE_LABEL[row.role] || row.role}</td>
                    <td className="px-5 py-3.5 text-slate-500">{row.location || "—"}</td>
                    <td className="px-5 py-3.5 text-slate-500">
                      {row.createdAt ? new Date(row.createdAt).toLocaleDateString("en-GB") : "—"}
                    </td>
                    <td className="px-5 py-3.5 text-center">
                      <Badge variant="outline" className={statusBadge(row.status)}>
                        {STATUS_LABEL[row.status] || row.status}
                      </Badge>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setViewing(row)}
                          aria-label={`View ${row.name}`}
                          className="p-1 text-slate-400 hover:text-[#2B6CB0]"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        {actionsFor(row)}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>
          {total} account{total === 1 ? "" : "s"}
        </span>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label="Previous page">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span>
            Page {page} of {pages}
          </span>
          <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} aria-label="Next page">
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {viewing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div role="dialog" aria-modal="true" className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-start justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-800">{viewing.name || viewing.email}</h2>
                <p className="text-xs text-slate-500">
                  {ROLE_LABEL[viewing.role] || viewing.role} · {viewing.email}
                </p>
              </div>
              <button type="button" onClick={() => setViewing(null)} aria-label="Close" className="text-slate-400 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>
            {detail.isLoading ? (
              <Loader2 className="mx-auto my-6 h-5 w-5 animate-spin text-slate-400" />
            ) : detail.isError ? (
              <p className="text-sm text-red-500">Could not load profile details.</p>
            ) : (
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                {(() => {
                  const profile = { ...(detail.data?.user || {}), ...(detail.data?.profile || {}) };
                  const seen = new Set<string>();
                  const rowsOut = DETAIL_FIELDS.flatMap(([key, label]) => {
                    const value = formatValue(profile[key]);
                    if (!value || seen.has(label)) return [];
                    seen.add(label);
                    return [
                      <React.Fragment key={key}>
                        <dt className="text-slate-500">{label}</dt>
                        <dd className="break-words text-slate-800">
                          {key === "cqcRegistrationNumber" ? (
                            <a
                              href={`https://www.cqc.org.uk/search/all?query=${encodeURIComponent(value)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#2B6CB0] underline"
                            >
                              {value} ↗
                            </a>
                          ) : (
                            value
                          )}
                        </dd>
                      </React.Fragment>,
                    ];
                  });
                  return rowsOut.length ? rowsOut : <p className="col-span-2 text-slate-400">No profile details yet.</p>;
                })()}
              </dl>
            )}
            {!detail.isLoading && !detail.isError && (
              <div className="mt-5">
                <h3 className="mb-2 text-sm font-semibold text-slate-700">Documents</h3>
                {(() => {
                  const docs: { _id?: string; name: string; url: string; size?: number }[] =
                    detail.data?.user?.verificationDocuments || [];
                  if (!docs.length) return <p className="text-xs text-slate-400">No documents uploaded.</p>;
                  return (
                    <ul className="space-y-1.5">
                      {docs.map((d, i) => (
                        <li key={d._id || i} className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 text-xs">
                          <a href={d.url} target="_blank" rel="noopener noreferrer" className="truncate font-medium text-[#2B6CB0] underline">
                            {d.name}
                          </a>
                          {d.size ? <span className="ml-3 shrink-0 text-slate-400">{Math.max(1, Math.round(d.size / 1024))} KB</span> : null}
                        </li>
                      ))}
                    </ul>
                  );
                })()}
              </div>
            )}
            <div className="mt-6 flex justify-end gap-2">{actionsFor(viewing)}</div>
          </div>
        </div>
      )}
    </div>
  );
}
