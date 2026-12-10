import axios from 'axios';
import type {
  ActionRequest,
  AdminUser,
  Agent,
  AuditLog,
  DashboardData,
  Pagination,
  Policy,
  PolicyEffect,
} from '../types';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

const SESSION_TOKEN_KEY = 'ag_admin_session';
let inMemoryToken: string | null = null;

function readSessionToken(): string | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage.getItem(SESSION_TOKEN_KEY) : null;
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null) {
  inMemoryToken = token;
  try {
    if (typeof window !== 'undefined') {
      if (token) {
        window.sessionStorage.setItem(SESSION_TOKEN_KEY, token);
      } else {
        window.sessionStorage.removeItem(SESSION_TOKEN_KEY);
      }
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export function getAuthToken(): string | null {
  if (!inMemoryToken) {
    inMemoryToken = readSessionToken();
  }
  return inMemoryToken;
}

apiClient.interceptors.request.use((config) => {
  const token = getAuthToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      setAuthToken(null);
    }
    return Promise.reject(error);
  }
);

export function getErrorMessage(err: unknown, fallback = 'Something went wrong'): string {
  if (axios.isAxiosError(err)) {
    return err.response?.data?.error?.message || err.message || fallback;
  }
  if (err instanceof Error) return err.message;
  return fallback;
}

export const authApi = {
  login: async (email: string, password: string) => {
    const res = await apiClient.post<{ success: true; data: { token: string; admin: AdminUser } }>(
      '/auth/login',
      { email, password }
    );
    setAuthToken(res.data.data.token);
    return res.data.data;
  },
  logout: async () => {
    try {
      await apiClient.post('/auth/logout');
    } finally {
      setAuthToken(null);
    }
  },
  me: async () => {
    const res = await apiClient.get<{ success: true; data: AdminUser }>('/auth/me');
    return res.data.data;
  },
};

export const dashboardApi = {
  getOverview: async () => {
    const res = await apiClient.get<{ success: true; data: DashboardData }>('/admin/dashboard');
    return res.data.data;
  },
};

export const requestsApi = {
  list: async (params: {
    page?: number;
    limit?: number;
    status?: string;
    action?: string;
    search?: string;
  }) => {
    const res = await apiClient.get<{
      success: true;
      data: { requests: ActionRequest[]; pagination: Pagination };
    }>('/admin/requests', { params });
    return res.data.data;
  },
  getById: async (id: string) => {
    const res = await apiClient.get<{
      success: true;
      data: { request: ActionRequest; auditHistory: AuditLog[] };
    }>(`/admin/requests/${id}`);
    return res.data.data;
  },
  approve: async (id: string, note?: string) => {
    const res = await apiClient.post<{ success: true; data: { request: ActionRequest } }>(
      `/admin/requests/${id}/approve`,
      note ? { note } : {}
    );
    return res.data.data.request;
  },
  reject: async (id: string, note?: string) => {
    const res = await apiClient.post<{ success: true; data: { request: ActionRequest } }>(
      `/admin/requests/${id}/reject`,
      note ? { note } : {}
    );
    return res.data.data.request;
  },
};

export const policiesApi = {
  list: async () => {
    const res = await apiClient.get<{ success: true; data: { policies: Policy[] } }>(
      '/admin/policies'
    );
    return res.data.data.policies;
  },
  update: async (
    id: string,
    payload: {
      effect?: PolicyEffect;
      autoApproveLimit?: number;
      enabled?: boolean;
      description?: string;
    }
  ) => {
    const res = await apiClient.patch<{ success: true; data: { policy: Policy } }>(
      `/admin/policies/${id}`,
      payload
    );
    return res.data.data.policy;
  },
};

export const agentsApi = {
  list: async () => {
    const res = await apiClient.get<{ success: true; data: { agents: Agent[] } }>('/agents');
    return res.data.data.agents;
  },
  create: async (name: string, description: string) => {
    const res = await apiClient.post<{ success: true; data: { agent: Agent; apiKey: string } }>(
      '/agents',
      { name, description }
    );
    return res.data.data;
  },
  revoke: async (id: string) => {
    const res = await apiClient.patch<{ success: true; data: { agent: Agent } }>(
      `/agents/${id}/revoke`
    );
    return res.data.data.agent;
  },
};

export const auditLogsApi = {
  list: async (params: {
    page?: number;
    limit?: number;
    event?: string;
    actorType?: string;
    search?: string;
  }) => {
    const res = await apiClient.get<{
      success: true;
      data: { logs: AuditLog[]; pagination: Pagination };
    }>('/admin/audit-logs', { params });
    return res.data.data;
  },
};
