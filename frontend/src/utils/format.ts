export function formatINR(amount?: number | null): string {
  if (amount === undefined || amount === null) return '—';
  return `₹${amount.toLocaleString('en-IN')}`;
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function getAgentName(agentField: unknown): string {
  if (!agentField) return 'Unknown Agent';
  if (typeof agentField === 'string') return agentField.slice(-6);
  if (typeof agentField === 'object' && 'name' in agentField) {
    return String((agentField as { name: string }).name);
  }
  return 'Unknown Agent';
}
