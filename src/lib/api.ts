import type {
  AckResponse,
  Attachment,
  BootstrapData,
  ConversationSummary,
  CreateConversationPayload,
  DiscoverableChannel,
  MessagesPage,
  SearchResult,
  UpdateChannelPayload,
  UpdateMePayload,
  UserMe,
  UserPublic,
} from '@shared/types';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      ...options,
      headers,
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', '网络连接失败，请检查网络后重试');
  }
  let data: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!response.ok) {
    const errorBody = (data as { error?: { code?: string; message?: string } } | null)?.error;
    throw new ApiError(response.status, errorBody?.code ?? `HTTP_${response.status}`, errorBody?.message ?? '请求失败，请稍后重试');
  }
  return data as T;
}

export const api = {
  bootstrap: () => request<BootstrapData>('/bootstrap'),
  session: () => request<{ authenticated: boolean; user: UserMe | null }>('/auth/session'),
  me: () => request<{ user: UserMe }>('/auth/me'),
  login: (payload: { username: string; password: string }) =>
    request<{ user: UserMe }>('/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  register: (payload: { username: string; displayName: string; password: string }) =>
    request<{ user: UserMe }>('/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  guest: () => request<{ user: UserMe }>('/auth/guest', { method: 'POST' }),
  logout: () => request<{ ok: true }>('/auth/logout', { method: 'POST' }),
  updateMe: (payload: UpdateMePayload) =>
    request<{ user: UserMe }>('/me', { method: 'PATCH', body: JSON.stringify(payload) }),
  createConversation: (payload: CreateConversationPayload) =>
    request<{ conversation: ConversationSummary }>('/conversations', { method: 'POST', body: JSON.stringify(payload) }),
  updateConversation: (id: string, payload: UpdateChannelPayload) =>
    request<{ conversation: ConversationSummary }>(`/conversations/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteConversation: (id: string) =>
    request<{ ok: true }>(`/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  joinConversation: (id: string) =>
    request<{ conversation: ConversationSummary }>(`/conversations/${encodeURIComponent(id)}/join`, { method: 'POST' }),
  leaveConversation: (id: string) =>
    request<{ ok: true }>(`/conversations/${encodeURIComponent(id)}/leave`, { method: 'POST' }),
  messages: (id: string, cursor?: string | null, limit = 40) => {
    const params = new URLSearchParams({ limit: String(limit) });
    if (cursor) params.set('cursor', cursor);
    return request<MessagesPage>(`/conversations/${encodeURIComponent(id)}/messages?${params.toString()}`);
  },
  search: (query: string) => request<{ results: SearchResult[] }>(`/search?q=${encodeURIComponent(query)}`),
  discover: () => request<{ channels: DiscoverableChannel[] }>('/discover'),
  users: () => request<{ users: UserPublic[] }>('/users'),
};

export function uploadAttachment(file: File, onProgress?: (percent: number) => void): Promise<Attachment> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/uploads');
    xhr.withCredentials = true;
    xhr.responseType = 'text';
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onerror = () => reject(new ApiError(0, 'NETWORK_ERROR', '上传失败，请检查网络连接'));
    xhr.onload = () => {
      let payload: (AckResponse<never> & { attachment?: Attachment }) | { attachment?: Attachment; error?: { code?: string; message?: string } } | null = null;
      try {
        payload = JSON.parse(xhr.responseText);
      } catch {
        payload = null;
      }
      if (xhr.status >= 200 && xhr.status < 300 && payload && 'attachment' in payload && payload.attachment) {
        resolve(payload.attachment);
        return;
      }
      const error = payload && 'error' in payload && payload.error ? payload.error : undefined;
      reject(new ApiError(xhr.status, error?.code ?? 'UPLOAD_FAILED', error?.message ?? '上传失败，请稍后重试'));
    };
    const form = new FormData();
    form.append('file', file);
    xhr.send(form);
  });
}
