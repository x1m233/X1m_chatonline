import { io, type Socket } from 'socket.io-client';
import type { AckResponse } from '@shared/types';

export type ChatSocket = Socket;

export class SocketRequestError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'SocketRequestError';
    this.code = code;
  }
}

export function createChatSocket(): ChatSocket {
  return io({
    autoConnect: false,
    withCredentials: true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 700,
    reconnectionDelayMax: 5000,
    timeout: 10000,
  });
}

export function emitAck<T>(
  socket: ChatSocket | null,
  event: string,
  payload: unknown,
  timeoutMs = 8000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    if (!socket || !socket.connected) {
      reject(new SocketRequestError('OFFLINE', '当前离线，消息将在联网后自动发送'));
      return;
    }
    let settled = false;
    const onDisconnect = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      reject(new SocketRequestError('OFFLINE', '网络已断开，消息会在恢复后自动发送'));
    };
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      socket.off('disconnect', onDisconnect);
      reject(new SocketRequestError('TIMEOUT', '请求超时，请稍后重试'));
    }, timeoutMs);
    socket.once('disconnect', onDisconnect);
    socket.emit(event, payload, (response: AckResponse<T> | undefined) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      socket.off('disconnect', onDisconnect);
      if (response?.ok) {
        resolve(response.data);
      } else {
        reject(new SocketRequestError(response?.error?.code ?? 'UNKNOWN', response?.error?.message ?? '操作失败'));
      }
    });
  });
}
