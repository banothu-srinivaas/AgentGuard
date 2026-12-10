import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, Search, X } from 'lucide-react';
import { getErrorMessage, requestsApi } from '../api/client';
import { StatusBadge } from '../components/StatusBadge';
import type { ActionRequest, AuditLog, Pagination } from '../types';
import { formatDateTime, formatINR, getAgentName } from '../utils/format';

export function RequestsPage() {
  const [requests, setRequests] = useState<ActionRequest[]>([]);
  const [pagination, setPagination] = useState<Pagination>({
    page: 1,
    limit: 15,
    total: 0,
    totalPages: 1,
  });
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedDetail, setSelectedDetail] = useState<{
    request: ActionRequest;
    auditHistory: AuditLog[];
  } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadRequests = async (page = 1) => {
    setLoading(true);
    setError(null);
    try {
      const data = await requestsApi.list({
        page,
        limit: 15,
        status: statusFilter || undefined,
        search: search.trim() || undefined,
      });
      setRequests(data.requests);
      setPagination(data.pagination);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load action requests'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRequests(1);
  }, [statusFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadRequests(1);
  };

  const openDetail = async (id: string) => {
    setDetailLoading(true);
    try {
      const data = await requestsApi.getById(id);
      setSelectedDetail(data);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load request details'));
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <form onSubmit={handleSearchSubmit} className="flex gap-2 flex-1 max-w-md">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search action, resource, or reason..."
              className="w-full rounded-lg border border-slate-700 bg-slate-900 pl-9 pr-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-blue-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            Search
          </button>
        </form>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
        >
          <option value="">All Statuses</option>
          <option value="PENDING">PENDING</option>
          <option value="EXECUTED">EXECUTED</option>
          <option value="BLOCKED">BLOCKED</option>
          <option value="REJECTED">REJECTED</option>
          <option value="EXPIRED">EXPIRED</option>
          <option value="FAILED">FAILED</option>
        </select>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {/* Table */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/60 text-slate-400 uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3 font-medium">Action</th>
                <th className="px-4 py-3 font-medium">Agent</th>
                <th className="px-4 py-3 font-medium">Resource</th>
                <th className="px-4 py-3 font-medium">Amount</th>
                <th className="px-4 py-3 font-medium">Decision</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Created</th>
                <th className="px-4 py-3 font-medium text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                    Loading requests...
                  </td>
                </tr>
              ) : requests.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    No matching action requests found.
                  </td>
                </tr>
              ) : (
                requests.map((req) => (
                  <tr key={req._id} className="hover:bg-slate-800/30">
                    <td className="px-4 py-3 font-medium text-slate-100">{req.action}</td>
                    <td className="px-4 py-3 text-slate-300">{getAgentName(req.agentId)}</td>
                    <td className="px-4 py-3 text-slate-300">{req.resource}</td>
                    <td className="px-4 py-3 text-slate-200">{formatINR(req.amount)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge value={req.decision} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge value={req.status} />
                    </td>
                    <td className="px-4 py-3 text-slate-400">{formatDateTime(req.createdAt)}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openDetail(req._id)}
                        disabled={detailLoading}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Inspect</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-slate-800 text-xs text-slate-400">
          <span>
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => loadRequests(pagination.page - 1)}
              className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => loadRequests(pagination.page + 1)}
              className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700 disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Request Detail Drawer */}
      {selectedDetail && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs">
          <div className="w-full max-w-xl bg-slate-900 border-l border-slate-800 h-full overflow-y-auto p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-100">
                  Request: {selectedDetail.request.action}
                </h3>
                <p className="text-xs text-slate-400 font-mono mt-0.5">
                  ID: {selectedDetail.request._id}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDetail(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <span className="text-slate-500 block">Status</span>
                <div className="mt-1">
                  <StatusBadge value={selectedDetail.request.status} />
                </div>
              </div>
              <div>
                <span className="text-slate-500 block">Policy Decision</span>
                <div className="mt-1">
                  <StatusBadge value={selectedDetail.request.decision} />
                </div>
              </div>
              <div>
                <span className="text-slate-500 block">Agent</span>
                <span className="text-slate-200 font-medium mt-1 block">
                  {getAgentName(selectedDetail.request.agentId)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Amount</span>
                <span className="text-slate-200 font-medium mt-1 block">
                  {formatINR(selectedDetail.request.amount)}
                </span>
              </div>
              <div className="col-span-2">
                <span className="text-slate-500 block">Policy Explanation</span>
                <p className="text-slate-200 mt-1">{selectedDetail.request.decisionReason}</p>
              </div>
              <div className="col-span-2">
                <span className="text-slate-500 block">Agent Reason</span>
                <p className="text-slate-300 mt-1">{selectedDetail.request.reason}</p>
              </div>
              {selectedDetail.request.reviewedBy && (
                <div className="col-span-2">
                  <span className="text-slate-500 block">Reviewed By</span>
                  <p className="text-slate-200 mt-1">
                    {selectedDetail.request.reviewedBy} at{' '}
                    {formatDateTime(selectedDetail.request.reviewedAt)}
                  </p>
                </div>
              )}
            </div>

            {selectedDetail.request.executionResult && (
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Simulated Execution Result
                </h4>
                <pre className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs text-emerald-300 overflow-x-auto">
                  {JSON.stringify(selectedDetail.request.executionResult, null, 2)}
                </pre>
              </div>
            )}

            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Payload Metadata
              </h4>
              <pre className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs text-slate-300 overflow-x-auto">
                {JSON.stringify(selectedDetail.request.payload || {}, null, 2)}
              </pre>
            </div>

            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
                Audit Trail ({selectedDetail.auditHistory.length})
              </h4>
              <div className="space-y-2.5">
                {selectedDetail.auditHistory.map((log) => (
                  <div
                    key={log._id}
                    className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-blue-400">{log.event}</span>
                      <span className="text-slate-500">{formatDateTime(log.createdAt)}</span>
                    </div>
                    <div className="text-slate-400 mt-1">
                      Actor: {log.actorType} ({log.actorId})
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
