import { useEffect, useState } from 'react';
import { Check, Clock, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { getErrorMessage, requestsApi } from '../api/client';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { StatusBadge } from '../components/StatusBadge';
import type { ActionRequest } from '../types';
import { formatDateTime, formatINR, getAgentName } from '../utils/format';

export function ApprovalsPage() {
  const [requests, setRequests] = useState<ActionRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const [dialogState, setDialogState] = useState<{
    open: boolean;
    type: 'approve' | 'reject';
    request: ActionRequest | null;
  }>({ open: false, type: 'approve', request: null });

  const loadPending = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await requestsApi.list({ status: 'PENDING', limit: 50 });
      setRequests(data.requests);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load pending approvals'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPending();
  }, []);

  const handleConfirmAction = async (note?: string) => {
    if (!dialogState.request) return;
    const target = dialogState.request;
    setProcessingId(target._id);
    setError(null);
    setFeedback(null);

    try {
      if (dialogState.type === 'approve') {
        const updated = await requestsApi.approve(target._id, note);
        setFeedback(
          `Approved and executed (simulated): ${updated.action} on ${updated.resource} -> status ${updated.status}`
        );
      } else {
        const updated = await requestsApi.reject(target._id, note);
        setFeedback(`Rejected request: ${updated.action} on ${updated.resource}`);
      }
      setDialogState({ open: false, type: 'approve', request: null });
      await loadPending();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to process approval decision'));
      setDialogState({ open: false, type: 'approve', request: null });
      await loadPending();
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm text-slate-400">
            Review high-risk agent actions before any simulated execution occurs.
          </p>
        </div>
        <button
          type="button"
          onClick={loadPending}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Queue</span>
        </button>
      </div>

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

      {loading && requests.length === 0 ? (
        <div className="py-12 text-center text-sm text-slate-400">Loading approval queue...</div>
      ) : requests.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-12 text-center">
          <ShieldAlert className="h-8 w-8 text-slate-600 mx-auto mb-3" />
          <h3 className="text-sm font-semibold text-slate-200">Approval queue is clear</h3>
          <p className="text-xs text-slate-400 mt-1">
            All pending high-risk requests have been reviewed.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {requests.map((req) => {
            const isBusy = processingId === req._id;
            return (
              <div
                key={req._id}
                className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5"
              >
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-base font-semibold text-slate-100">{req.action}</span>
                    <StatusBadge value={req.status} />
                    <StatusBadge value={req.riskLevel} />
                    {req.amount !== undefined && (
                      <span className="rounded-md bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-xs font-semibold text-amber-300">
                        {formatINR(req.amount)}
                      </span>
                    )}
                  </div>

                  <div className="text-xs text-slate-300 space-y-1">
                    <p>
                      <span className="text-slate-500">Agent:</span> {getAgentName(req.agentId)}{' '}
                      <span className="text-slate-600 mx-1.5">•</span>
                      <span className="text-slate-500">Resource:</span>{' '}
                      <code className="text-blue-300">{req.resource}</code>
                    </p>
                    <p>
                      <span className="text-slate-500">Agent Reason:</span> {req.reason}
                    </p>
                    <p className="text-amber-300/90">
                      <span className="text-slate-500">Policy Explanation:</span>{' '}
                      {req.decisionReason}
                    </p>
                  </div>

                  <div className="flex items-center gap-4 text-[11px] text-slate-500 pt-1">
                    <span>Submitted: {formatDateTime(req.createdAt)}</span>
                    {req.expiresAt && (
                      <span className="inline-flex items-center gap-1 text-amber-400/80">
                        <Clock className="h-3 w-3" />
                        Expires: {formatDateTime(req.expiresAt)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setDialogState({ open: true, type: 'reject', request: req })}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                  >
                    <X className="h-4 w-4" />
                    <span>Reject</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setDialogState({ open: true, type: 'approve', request: req })}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    <Check className="h-4 w-4" />
                    <span>Approve &amp; Execute</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={dialogState.open}
        title={
          dialogState.type === 'approve'
            ? 'Confirm Approval & Simulated Execution'
            : 'Confirm Request Rejection'
        }
        description={
          dialogState.type === 'approve'
            ? `Approve "${dialogState.request?.action}" on "${dialogState.request?.resource}"${
                dialogState.request?.amount !== undefined
                  ? ` for ${formatINR(dialogState.request.amount)}`
                  : ''
              }? This will trigger the safe simulator once.`
            : `Reject "${dialogState.request?.action}" on "${dialogState.request?.resource}"? No execution will occur.`
        }
        confirmLabel={dialogState.type === 'approve' ? 'Approve & Execute' : 'Reject Request'}
        confirmTone={dialogState.type === 'approve' ? 'primary' : 'danger'}
        showNoteInput
        loading={processingId !== null}
        onConfirm={handleConfirmAction}
        onCancel={() => setDialogState({ open: false, type: 'approve', request: null })}
      />
    </div>
  );
}
