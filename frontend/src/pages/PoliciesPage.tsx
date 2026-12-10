import React, { useEffect, useState } from 'react';
import { Edit2, X } from 'lucide-react';
import { getErrorMessage, policiesApi } from '../api/client';
import { StatusBadge } from '../components/StatusBadge';
import type { Policy, PolicyEffect } from '../types';
import { formatDateTime, formatINR } from '../utils/format';

export function PoliciesPage() {
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [editing, setEditing] = useState<Policy | null>(null);
  const [effect, setEffect] = useState<PolicyEffect>('BLOCK');
  const [autoApproveLimit, setAutoApproveLimit] = useState('0');
  const [enabled, setEnabled] = useState(true);
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const loadPolicies = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await policiesApi.list();
      setPolicies(data);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load policies'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPolicies();
  }, []);

  const openEdit = (policy: Policy) => {
    setEditing(policy);
    setEffect(policy.effect);
    setAutoApproveLimit(String(policy.autoApproveLimit));
    setEnabled(policy.enabled);
    setDescription(policy.description);
    setError(null);
    setFeedback(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;

    const limitNum = Number(autoApproveLimit);
    if (!Number.isFinite(limitNum) || limitNum < 0) {
      setError('Auto-approve limit must be a non-negative finite number.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const updated = await policiesApi.update(editing._id, {
        effect,
        autoApproveLimit: limitNum,
        enabled,
        description: description.trim(),
      });
      setPolicies((prev) => prev.map((p) => (p._id === updated._id ? updated : p)));
      setFeedback(`Updated policy for "${updated.action}".`);
      setEditing(null);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to update policy'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <p className="text-sm text-slate-400">
        Deterministic authorization policies evaluated in MongoDB on every agent action request.
      </p>

      {feedback && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
          {feedback}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/60 text-slate-400 uppercase tracking-wider">
              <tr>
                <th className="px-5 py-3 font-medium">Action</th>
                <th className="px-5 py-3 font-medium">Effect</th>
                <th className="px-5 py-3 font-medium">Auto-Approve Limit</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium">Description</th>
                <th className="px-5 py-3 font-medium">Updated</th>
                <th className="px-5 py-3 font-medium text-right">Edit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-slate-400">
                    Loading policies...
                  </td>
                </tr>
              ) : (
                policies.map((pol) => (
                  <tr key={pol._id} className="hover:bg-slate-800/30">
                    <td className="px-5 py-3 font-mono font-semibold text-blue-300">
                      {pol.action}
                    </td>
                    <td className="px-5 py-3">
                      <StatusBadge value={pol.effect} />
                    </td>
                    <td className="px-5 py-3 text-slate-200">
                      {pol.effect === 'APPROVAL' && pol.autoApproveLimit > 0
                        ? formatINR(pol.autoApproveLimit)
                        : '—'}
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium ${
                          pol.enabled
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : 'bg-slate-700/50 text-slate-400'
                        }`}
                      >
                        {pol.enabled ? 'Enabled' : 'Disabled (Fail-Closed)'}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-slate-300 max-w-xs">{pol.description}</td>
                    <td className="px-5 py-3 text-slate-400">
                      <div>{pol.updatedBy}</div>
                      <div className="text-[11px] text-slate-500">
                        {formatDateTime(pol.updatedAt)}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openEdit(pol)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                        <span>Edit</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-800 bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
              <h3 className="text-base font-semibold text-slate-100">
                Edit Policy: <span className="font-mono text-blue-400">{editing.action}</span>
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Effect</label>
                <select
                  value={effect}
                  onChange={(e) => setEffect(e.target.value as PolicyEffect)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  <option value="ALLOW">ALLOW</option>
                  <option value="APPROVAL">APPROVAL</option>
                  <option value="BLOCK">BLOCK</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Auto-Approve Limit (₹ INR)
                </label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={autoApproveLimit}
                  onChange={(e) => setAutoApproveLimit(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Used when effect is APPROVAL (0 means all requests require approval).
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Description
                </label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={2}
                  required
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950 text-blue-600"
                />
                <span>Policy Enabled (disabled policies fail closed)</span>
              </label>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Policy'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
