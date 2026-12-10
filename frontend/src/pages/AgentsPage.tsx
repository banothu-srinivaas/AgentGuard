import React, { useEffect, useState } from 'react';
import { Copy, KeyRound, Plus, ShieldOff, X } from 'lucide-react';
import { agentsApi, getErrorMessage } from '../api/client';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { StatusBadge } from '../components/StatusBadge';
import type { Agent } from '../types';
import { formatDateTime } from '../utils/format';

export function AgentsPage() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);

  const [createdApiKey, setCreatedApiKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [revokeTarget, setRevokeTarget] = useState<Agent | null>(null);
  const [revoking, setRevoking] = useState(false);

  const loadAgents = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await agentsApi.list();
      setAgents(data);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load agents'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAgents();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const res = await agentsApi.create(name.trim(), description.trim());
      setAgents((prev) => [res.agent, ...prev]);
      setCreatedApiKey(res.apiKey);
      setCreateOpen(false);
      setName('');
      setDescription('');
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to register agent'));
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async () => {
    if (!revokeTarget) return;
    setRevoking(true);
    setError(null);
    try {
      const updated = await agentsApi.revoke(revokeTarget._id);
      setAgents((prev) => prev.map((a) => (a._id === updated._id ? updated : a)));
      setRevokeTarget(null);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to revoke agent'));
    } finally {
      setRevoking(false);
    }
  };

  const copyKey = async () => {
    if (!createdApiKey) return;
    await navigator.clipboard.writeText(createdApiKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-slate-400">
          Register AI agents and manage API key lifecycle. Raw keys are displayed once at creation.
        </p>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500"
        >
          <Plus className="h-4 w-4" />
          <span>Register Agent</span>
        </button>
      </div>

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
                <th className="px-5 py-3 font-medium">Agent Name</th>
                <th className="px-5 py-3 font-medium">Key Prefix</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium">Last Used</th>
                <th className="px-5 py-3 font-medium">Created</th>
                <th className="px-5 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-slate-400">
                    Loading agents...
                  </td>
                </tr>
              ) : agents.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-slate-500">
                    No agents registered yet.
                  </td>
                </tr>
              ) : (
                agents.map((agent) => (
                  <tr key={agent._id} className="hover:bg-slate-800/30">
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-100">{agent.name}</div>
                      {agent.description && (
                        <div className="text-[11px] text-slate-400">{agent.description}</div>
                      )}
                    </td>
                    <td className="px-5 py-3 font-mono text-slate-300">{agent.keyPrefix}•••</td>
                    <td className="px-5 py-3">
                      <StatusBadge value={agent.status} />
                    </td>
                    <td className="px-5 py-3 text-slate-400">
                      {formatDateTime(agent.lastUsedAt)}
                    </td>
                    <td className="px-5 py-3 text-slate-400">{formatDateTime(agent.createdAt)}</td>
                    <td className="px-5 py-3 text-right">
                      {agent.status === 'ACTIVE' ? (
                        <button
                          type="button"
                          onClick={() => setRevokeTarget(agent)}
                          className="inline-flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
                        >
                          <ShieldOff className="h-3.5 w-3.5" />
                          <span>Revoke</span>
                        </button>
                      ) : (
                        <span className="text-slate-500">Revoked</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Register Agent Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-800 bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
              <h3 className="text-base font-semibold text-slate-100">Register New AI Agent</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Agent Name
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Support Refund Agent"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Description (optional)
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Handles customer support actions"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
                >
                  {creating ? 'Generating Key...' : 'Create Agent'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* One-time API Key Display Modal */}
      {createdApiKey && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-xl border border-amber-500/40 bg-slate-900 shadow-2xl p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-amber-400">
              <KeyRound className="h-5 w-5" />
              <h3 className="text-base font-semibold">Save Agent API Key Now</h3>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              This API key will only be shown once. AgentGuard stores only a cryptographic SHA-256
              hash and cannot recover this key after you close this dialog.
            </p>
            <div className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 p-3">
              <code className="flex-1 text-xs font-mono text-emerald-300 break-all">
                {createdApiKey}
              </code>
              <button
                type="button"
                onClick={copyKey}
                className="shrink-0 inline-flex items-center gap-1 rounded-md bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setCreatedApiKey(null)}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500"
              >
                I have saved the key
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={revokeTarget !== null}
        title="Revoke Agent API Key"
        description={`Immediately revoke "${revokeTarget?.name}" (${revokeTarget?.keyPrefix}•••)? All future requests using this key will be rejected.`}
        confirmLabel="Revoke Key"
        confirmTone="danger"
        loading={revoking}
        onConfirm={handleRevoke}
        onCancel={() => setRevokeTarget(null)}
      />
    </div>
  );
}
