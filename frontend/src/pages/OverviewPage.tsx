import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertOctagon,
  ArrowRight,
  Bot,
  CheckCircle2,
  Clock,
  RefreshCw,
} from 'lucide-react';
import { dashboardApi, getErrorMessage } from '../api/client';
import { StatusBadge } from '../components/StatusBadge';
import type { DashboardData } from '../types';
import { formatDateTime, formatINR, getAgentName } from '../utils/format';

export function OverviewPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await dashboardApi.getOverview();
      setData(res);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load dashboard metrics'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  if (loading && !data) {
    return <div className="text-sm text-slate-400 py-12 text-center">Loading overview...</div>;
  }

  if (error && !data) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-300 text-sm">
        {error}
      </div>
    );
  }

  if (!data) return null;

  const { metrics, decisionBreakdown, recentActivity, pendingQueue } = data;
  const totalDecisions =
    decisionBreakdown.ALLOW + decisionBreakdown.REQUIRES_APPROVAL + decisionBreakdown.BLOCK;

  const pct = (count: number) =>
    totalDecisions > 0 ? Math.round((count / totalDecisions) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-400">
          Real-time authorization metrics computed from MongoDB.
        </p>
        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
            <span>Total Requests</span>
            <Activity className="h-4 w-4 text-blue-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-100">{metrics.totalRequests}</div>
          <div className="mt-1 text-xs text-slate-500">{metrics.approvalRate}% executed</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
            <span>Pending Approvals</span>
            <Clock className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-amber-400">{metrics.pendingCount}</div>
          <div className="mt-1 text-xs text-slate-500">Awaiting admin review</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
            <span>Executed (Simulated)</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-400">{metrics.executedCount}</div>
          <div className="mt-1 text-xs text-slate-500">Safe mock execution</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
            <span>Blocked</span>
            <AlertOctagon className="h-4 w-4 text-rose-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-rose-400">{metrics.blockedCount}</div>
          <div className="mt-1 text-xs text-slate-500">{metrics.rejectedCount} rejected</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
            <span>Active Agents</span>
            <Bot className="h-4 w-4 text-indigo-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-100">{metrics.activeAgentsCount}</div>
          <div className="mt-1 text-xs text-slate-500">
            {metrics.activePoliciesCount} active policies
          </div>
        </div>
      </div>

      {/* Decision Distribution + Pending High-Risk Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-100">Decision Distribution</h2>
          {totalDecisions === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              No action requests recorded yet.
            </p>
          ) : (
            <div className="space-y-4">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-emerald-400 font-medium">ALLOW</span>
                  <span className="text-slate-300">
                    {decisionBreakdown.ALLOW} ({pct(decisionBreakdown.ALLOW)}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-emerald-500"
                    style={{ width: `${pct(decisionBreakdown.ALLOW)}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-amber-400 font-medium">REQUIRES_APPROVAL</span>
                  <span className="text-slate-300">
                    {decisionBreakdown.REQUIRES_APPROVAL} ({pct(decisionBreakdown.REQUIRES_APPROVAL)}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-amber-500"
                    style={{ width: `${pct(decisionBreakdown.REQUIRES_APPROVAL)}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-rose-400 font-medium">BLOCK</span>
                  <span className="text-slate-300">
                    {decisionBreakdown.BLOCK} ({pct(decisionBreakdown.BLOCK)}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-rose-500"
                    style={{ width: `${pct(decisionBreakdown.BLOCK)}%` }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-2 rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-100">High-Risk Approval Queue</h2>
            <Link
              to="/approvals"
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-400 hover:text-blue-300"
            >
              <span>Open Approval Center</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {pendingQueue.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              No pending requests awaiting approval.
            </div>
          ) : (
            <div className="divide-y divide-slate-800">
              {pendingQueue.map((req) => (
                <div key={req._id} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-100">{req.action}</span>
                      <StatusBadge value={req.status} />
                      {req.amount !== undefined && (
                        <span className="text-xs font-semibold text-amber-300">
                          {formatINR(req.amount)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 truncate mt-0.5">
                      {getAgentName(req.agentId)} • {req.resource} — {req.reason}
                    </p>
                  </div>
                  <Link
                    to="/approvals"
                    className="shrink-0 rounded-lg bg-blue-600/20 border border-blue-500/30 px-3 py-1.5 text-xs font-medium text-blue-300 hover:bg-blue-600/30"
                  >
                    Review
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Activity */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <h2 className="text-sm font-semibold text-slate-100">Recent Action Requests</h2>
          <Link
            to="/requests"
            className="text-xs font-medium text-blue-400 hover:text-blue-300 inline-flex items-center gap-1"
          >
            <span>View all</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/60 text-slate-400 uppercase tracking-wider">
              <tr>
                <th className="px-5 py-3 font-medium">Action</th>
                <th className="px-5 py-3 font-medium">Agent</th>
                <th className="px-5 py-3 font-medium">Resource</th>
                <th className="px-5 py-3 font-medium">Amount</th>
                <th className="px-5 py-3 font-medium">Decision</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {recentActivity.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-slate-500">
                    No activity yet.
                  </td>
                </tr>
              ) : (
                recentActivity.map((req) => (
                  <tr key={req._id} className="hover:bg-slate-800/30">
                    <td className="px-5 py-3 font-medium text-slate-100">{req.action}</td>
                    <td className="px-5 py-3 text-slate-300">{getAgentName(req.agentId)}</td>
                    <td className="px-5 py-3 text-slate-300">{req.resource}</td>
                    <td className="px-5 py-3 text-slate-200">{formatINR(req.amount)}</td>
                    <td className="px-5 py-3">
                      <StatusBadge value={req.decision} />
                    </td>
                    <td className="px-5 py-3">
                      <StatusBadge value={req.status} />
                    </td>
                    <td className="px-5 py-3 text-slate-400">{formatDateTime(req.createdAt)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
