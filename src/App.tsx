import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LoaderCircle, Plus, WifiOff } from 'lucide-react';
import type {
  Attachment,
  BootstrapData,
  ConversationSummary,
  Density,
  LocalMessage,
  Message,
  ReadUpdate,
  ThemeId,
  TypingUpdate,
  UserMe,
  UserPublic,
} from '@shared/types';
import { LOBBY_SLUG, SOCKET_EVENTS } from '@shared/constants';
import { api, ApiError } from '@/lib/api';
import { createChatSocket, emitAck, SocketRequestError, type ChatSocket } from '@/lib/socket';
import { applyAppearance, getStoredDensity, getStoredTheme } from '@/lib/themes';
import { loadLastConversation, loadOutbox, saveLastConversation, saveOutbox } from '@/lib/storage';
import { createNonce, messagePreviewText, previewFromMessage, replySnippet } from '@/lib/utils';
import { playNotificationChime } from '@/lib/sound';
import { AuthScreen } from '@/components/AuthScreen';
import { ChannelModal } from '@/components/ChannelModal';
import { ChangelogModal } from '@/components/ChangelogModal';
import { ChatHeader } from '@/components/ChatHeader';
import { CommandPalette } from '@/components/CommandPalette';
import { Composer, type ReplyTarget } from '@/components/Composer';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { DetailsPanel } from '@/components/DetailsPanel';
import { DiscoverModal } from '@/components/DiscoverModal';
import { ImageLightbox } from '@/components/ImageLightbox';
import { Logo } from '@/components/Logo';
import { MessageList } from '@/components/MessageList';
import { NewDmModal } from '@/components/NewDmModal';
import { ProfileModal } from '@/components/ProfileModal';
import { Sidebar } from '@/components/Sidebar';
import { ThemeGallery } from '@/components/ThemeGallery';
import { useToast } from '@/components/ToastProvider';

interface TypingEntry {
  userId: string;
  displayName: string;
  expiresAt: number;
}

interface ConfirmState {
  title: string;
  message: string;
  confirmLabel: string;
  tone?: 'danger' | 'primary';
  onConfirm: () => void | Promise<void>;
}

type ChannelModalState = { mode: 'create' } | { mode: 'edit'; conversation: ConversationSummary } | null;

function toPublicUser(user: UserMe): UserPublic {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    avatarEmoji: user.avatarEmoji,
    avatarColor: user.avatarColor,
    bio: user.bio,
    statusText: user.statusText,
    presence: user.presence,
    lastSeenAt: user.lastSeenAt,
    isGuest: user.isGuest,
  };
}

function compareMessages(a: LocalMessage, b: LocalMessage): number {
  return a.createdAt - b.createdAt || a.id.localeCompare(b.id);
}

function upsertServerMessage(list: LocalMessage[], message: Message): LocalMessage[] {
  const byId = list.findIndex((item) => item.id === message.id);
  if (byId >= 0) {
    const next = [...list];
    next[byId] = { ...message };
    return next.sort(compareMessages);
  }
  if (message.clientNonce) {
    const byNonce = list.findIndex((item) => item.localStatus && item.clientNonce === message.clientNonce);
    if (byNonce >= 0) {
      const next = [...list];
      next[byNonce] = { ...message };
      return next.sort(compareMessages);
    }
  }
  return [...list, { ...message }].sort(compareMessages);
}

function mergeUniqueMessages(existing: LocalMessage[], incoming: LocalMessage[]): LocalMessage[] {
  const map = new Map<string, LocalMessage>();
  for (const message of existing) map.set(message.id, message);
  for (const message of incoming) map.set(message.id, message);
  return Array.from(map.values()).sort(compareMessages);
}

export default function App() {
  const { pushToast } = useToast();
  const [authStatus, setAuthStatus] = useState<'loading' | 'guest' | 'ready'>('loading');
  const [user, setUser] = useState<UserMe | null>(null);
  const [users, setUsers] = useState<UserPublic[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messagesByConv, setMessagesByConv] = useState<Record<string, LocalMessage[]>>({});
  const [hasMoreByConv, setHasMoreByConv] = useState<Record<string, boolean>>({});
  const [cursorsByConv, setCursorsByConv] = useState<Record<string, string | null>>({});
  const [loadingConvId, setLoadingConvId] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [typingByConv, setTypingByConv] = useState<Record<string, TypingEntry[]>>({});
  const [connection, setConnection] = useState<'online' | 'offline' | 'reconnecting'>('online');
  const [outbox, setOutbox] = useState<LocalMessage[]>([]);
  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null);
  const [highlightMessageId, setHighlightMessageId] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [theme, setTheme] = useState<ThemeId>(getStoredTheme);
  const [density, setDensity] = useState<Density>(getStoredDensity);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(() => (typeof window !== 'undefined' ? window.innerWidth >= 1360 : false));
  const [themesOpen, setThemesOpen] = useState(false);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [channelModal, setChannelModal] = useState<ChannelModalState>(null);
  const [discoverOpen, setDiscoverOpen] = useState(false);
  const [newDmOpen, setNewDmOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [lightbox, setLightbox] = useState<Attachment | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);

  const socketRef = useRef<ChatSocket | null>(null);
  const userRef = useRef<UserMe | null>(null);
  const usersRef = useRef<UserPublic[]>([]);
  const conversationsRef = useRef<ConversationSummary[]>([]);
  const activeIdRef = useRef<string | null>(null);
  const messagesByConvRef = useRef<Record<string, LocalMessage[]>>({});
  const outboxRef = useRef<LocalMessage[]>([]);
  const hadConnectedRef = useRef(false);
  const handleUnauthorizedRef = useRef<() => void>(() => undefined);
  const refreshAfterReconnectRef = useRef<() => Promise<void>>(async () => undefined);
  const flushOutboxRef = useRef<() => Promise<void>>(async () => undefined);
  const refreshAfterMutationRef = useRef<(preferredId?: string) => Promise<void>>(async () => undefined);

  userRef.current = user;
  usersRef.current = users;
  conversationsRef.current = conversations;
  activeIdRef.current = activeId;
  messagesByConvRef.current = messagesByConv;
  outboxRef.current = outbox;

  const updateOutbox = useCallback((updater: (previous: LocalMessage[]) => LocalMessage[]) => {
    setOutbox((previous) => {
      const next = updater(previous);
      outboxRef.current = next;
      const uid = userRef.current?.id;
      if (uid) saveOutbox(uid, next);
      return next;
    });
  }, []);

  const reconcileFromServer = useCallback(
    (message: Message) => {
      setMessagesByConv((previous) => {
        const list = previous[message.conversationId] ?? [];
        return { ...previous, [message.conversationId]: upsertServerMessage(list, message) };
      });
      setConversations((previous) =>
        previous.map((conversation) => {
          if (conversation.id !== message.conversationId) return conversation;
          const current = conversation.lastMessage;
          const isLatest =
            !current ||
            current.id === message.id ||
            (current.clientNonce && current.clientNonce === message.clientNonce) ||
            message.createdAt >= current.createdAt;
          return { ...conversation, lastMessage: isLatest ? message : current };
        }),
      );
      updateOutbox((previous) =>
        previous.filter(
          (item) =>
            item.id !== message.id &&
            !(item.clientNonce && message.clientNonce && item.clientNonce === message.clientNonce),
        ),
      );
    },
    [updateOutbox],
  );

  const updateLocalStatus = useCallback(
    (id: string, status: LocalMessage['localStatus'], error?: string) => {
      const item = outboxRef.current.find((entry) => entry.id === id);
      if (!item) return;
      setMessagesByConv((previous) => {
        const list = previous[item.conversationId];
        if (!list) return previous;
        return {
          ...previous,
          [item.conversationId]: list.map((message) =>
            message.id === id ? { ...message, localStatus: status, localError: error } : message,
          ),
        };
      });
      updateOutbox((previous) =>
        previous.map((entry) =>
          entry.id === id ? { ...entry, localStatus: status, localError: error } : entry,
        ),
      );
    },
    [updateOutbox],
  );

  const attemptSend = useCallback(
    async (item: LocalMessage) => {
      const socket = socketRef.current;
      if (!socket?.connected) {
        updateLocalStatus(item.id, 'queued');
        return;
      }
      updateLocalStatus(item.id, 'sending');
      try {
        const message = await emitAck<Message>(socket, SOCKET_EVENTS.MESSAGE_SEND, {
          conversationId: item.conversationId,
          content: item.content,
          attachmentId: item.attachment?.id ?? null,
          replyToId: item.replyTo?.id ?? null,
          clientNonce: item.clientNonce,
        });
        reconcileFromServer(message);
      } catch (error) {
        if (error instanceof SocketRequestError && (error.code === 'OFFLINE' || error.code === 'TIMEOUT')) {
          updateLocalStatus(item.id, 'queued');
          return;
        }
        const reason = error instanceof Error ? error.message : '消息发送失败';
        updateLocalStatus(item.id, 'failed', reason);
        pushToast(reason, 'error');
      }
    },
    [pushToast, reconcileFromServer, updateLocalStatus],
  );

  const flushOutbox = useCallback(async () => {
    const pending = outboxRef.current.filter((item) => item.localStatus !== 'failed');
    for (const item of pending) {
      if (!socketRef.current?.connected) break;
      await attemptSend(item);
    }
  }, [attemptSend]);
  flushOutboxRef.current = flushOutbox;

  const markRead = useCallback((conversationId: string) => {
    if (activeIdRef.current !== conversationId) return;
    const currentUser = userRef.current;
    if (!currentUser) return;
    const now = Date.now();
    setConversations((previous) =>
      previous.map((conversation) => {
        if (conversation.id !== conversationId) return conversation;
        return {
          ...conversation,
          unreadCount: 0,
          lastReadAt: Math.max(conversation.lastReadAt, now),
          members: conversation.members.map((member) =>
            member.id === currentUser.id ? { ...member, lastReadAt: Math.max(member.lastReadAt, now) } : member,
          ),
        };
      }),
    );
    const socket = socketRef.current;
    if (socket?.connected) {
      socket.emit(SOCKET_EVENTS.CONVERSATION_READ, { conversationId }, () => undefined);
    }
  }, []);

  const loadInitial = useCallback(
    async (conversationId: string, silent = false) => {
      const cached = messagesByConvRef.current[conversationId] ?? [];
      const hasServerCache = cached.some((message) => !message.localStatus);
      if (!silent || !hasServerCache) setLoadingConvId(conversationId);
      try {
        const page = await api.messages(conversationId);
        setMessagesByConv((previous) => {
          const existing = previous[conversationId] ?? [];
          const pageIds = new Set(page.messages.map((message) => message.id));
          const pageNonces = new Set(page.messages.map((message) => message.clientNonce).filter(Boolean));
          const newestPageTime = page.messages[page.messages.length - 1]?.createdAt ?? 0;
          const localPending = existing.filter((message) => {
            if (!message.localStatus) return false;
            if (pageIds.has(message.id)) return false;
            if (message.clientNonce && pageNonces.has(message.clientNonce)) return false;
            return true;
          });
          const liveExtras = existing.filter(
            (message) =>
              !message.localStatus &&
              !pageIds.has(message.id) &&
              message.createdAt >= newestPageTime &&
              page.messages.length > 0,
          );
          return {
            ...previous,
            [conversationId]: mergeUniqueMessages(page.messages, [...liveExtras, ...localPending]),
          };
        });
        setHasMoreByConv((previous) => ({ ...previous, [conversationId]: page.hasMore }));
        setCursorsByConv((previous) => ({ ...previous, [conversationId]: page.nextCursor }));
        const pageIds = new Set(page.messages.map((message) => message.id));
        const pageNonces = new Set(page.messages.map((message) => message.clientNonce).filter(Boolean));
        updateOutbox((previous) =>
          previous.filter(
            (item) =>
              !pageIds.has(item.id) &&
              !(item.clientNonce && pageNonces.has(item.clientNonce)),
          ),
        );
        if (activeIdRef.current === conversationId) markRead(conversationId);
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          handleUnauthorizedRef.current();
          return;
        }
        if (!silent || !hasServerCache) {
          pushToast(error instanceof Error ? error.message : '加载消息失败', 'error');
        }
      } finally {
        setLoadingConvId((current) => (current === conversationId ? null : current));
      }
    },
    [markRead, pushToast, updateOutbox],
  );

  const handleUnauthorized = useCallback(() => {
    socketRef.current?.disconnect();
    setAuthStatus('guest');
    setUser(null);
    userRef.current = null;
    setUsers([]);
    setConversations([]);
    setMessagesByConv({});
    messagesByConvRef.current = {};
    setOutbox([]);
    outboxRef.current = [];
    setActiveId(null);
    activeIdRef.current = null;
    setProfileOpen(false);
    setPaletteOpen(false);
    setChannelModal(null);
    setDetailsOpen(false);
    pushToast('登录状态已失效，请重新登录', 'info');
  }, [pushToast]);
  handleUnauthorizedRef.current = handleUnauthorized;

  const applyBootstrapData = useCallback(
    (data: BootstrapData, preferredId?: string | null, preserveOutbox = false) => {
      setUser(data.user);
      userRef.current = data.user;
      setUsers(data.users);
      setConversations(data.conversations);
      setTheme(data.user.theme);
      setDensity(data.user.density);
      const items = preserveOutbox ? outboxRef.current : loadOutbox(data.user.id);
      if (!preserveOutbox) {
        outboxRef.current = items;
        setOutbox(items);
      }
      const seed: Record<string, LocalMessage[]> = {};
      for (const item of items) {
        const list = seed[item.conversationId] ?? [];
        list.push(item);
        seed[item.conversationId] = list;
      }
      messagesByConvRef.current = seed;
      setMessagesByConv(seed);
      setHasMoreByConv({});
      setCursorsByConv({});
      const preferred = preferredId ?? loadLastConversation(data.user.id);
      const next =
        data.conversations.find((conversation) => conversation.id === preferred) ??
        data.conversations.find((conversation) => conversation.slug === LOBBY_SLUG) ??
        data.conversations[0] ??
        null;
      activeIdRef.current = next?.id ?? null;
      setActiveId(next?.id ?? null);
      setReplyTarget(null);
      setRefreshTick((tick) => tick + 1);
      setAuthStatus('ready');
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;
    api
      .session()
      .then(async (session) => {
        if (cancelled) return;
        if (!session.authenticated) {
          setAuthStatus('guest');
          return;
        }
        const data = await api.bootstrap();
        if (!cancelled) applyBootstrapData(data);
      })
      .catch(() => {
        if (!cancelled) setAuthStatus('guest');
      });
    return () => {
      cancelled = true;
    };
  }, [applyBootstrapData]);

  useEffect(() => {
    applyAppearance(theme, density);
  }, [theme, density]);

  const refreshAfterReconnect = useCallback(async () => {
    try {
      const data = await api.bootstrap();
      applyBootstrapData(data, activeIdRef.current, true);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) handleUnauthorizedRef.current();
    }
  }, [applyBootstrapData]);
  refreshAfterReconnectRef.current = refreshAfterReconnect;

  const refreshAfterMutation = useCallback(async (preferredId?: string) => {
    const data = await api.bootstrap();
    setUser(data.user);
    userRef.current = data.user;
    setUsers(data.users);
    setConversations(data.conversations);
    const target = preferredId ?? activeIdRef.current;
    const next = target ? data.conversations.find((conversation) => conversation.id === target) : null;
    if (preferredId && next) {
      activeIdRef.current = preferredId;
      setActiveId(preferredId);
      saveLastConversation(data.user.id, preferredId);
    } else if (!next) {
      const fallback =
        data.conversations.find((conversation) => conversation.slug === LOBBY_SLUG) ?? data.conversations[0] ?? null;
      activeIdRef.current = fallback?.id ?? null;
      setActiveId(fallback?.id ?? null);
      setRefreshTick((tick) => tick + 1);
    }
  }, []);
  refreshAfterMutationRef.current = refreshAfterMutation;

  const notifyIncoming = useCallback((conversation: ConversationSummary, message: Message) => {
    const currentUser = userRef.current;
    if (!currentUser) return;
    if (currentUser.soundEnabled) playNotificationChime();
    if (
      currentUser.notificationsEnabled &&
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted' &&
      (document.hidden || activeIdRef.current !== conversation.id)
    ) {
      try {
        const notification = new Notification(
          conversation.type === 'dm' ? message.sender.displayName : `${conversation.emoji} ${conversation.name}`,
          {
            body: `${message.sender.displayName}：${messagePreviewText(message, currentUser.id)}`,
            tag: `x1m-${conversation.id}`,
            icon: '/icons/icon-192.png',
          },
        );
        notification.onclick = () => {
          window.focus();
          notification.close();
        };
      } catch {
        // Some browsers only allow notifications from a service worker.
      }
    }
  }, []);

  // ---------------------------------------------------------------------------
  // Socket lifecycle & realtime reconciliation
  // ---------------------------------------------------------------------------

  useEffect(() => {
    if (authStatus !== 'ready' || !user?.id) return;
    const socket = createChatSocket();
    socketRef.current = socket;
    hadConnectedRef.current = false;

    const onConnect = () => {
      const isReconnect = hadConnectedRef.current;
      hadConnectedRef.current = true;
      setConnection('online');
      if (isReconnect) {
        void refreshAfterReconnectRef.current().finally(() => void flushOutboxRef.current());
      } else {
        void flushOutboxRef.current();
      }
    };

    const onDisconnect = () => {
      setConnection(navigator.onLine ? 'reconnecting' : 'offline');
    };

    const onConnectError = (error: Error) => {
      if (error.message === 'UNAUTHENTICATED') {
        handleUnauthorizedRef.current();
        return;
      }
      setConnection(navigator.onLine ? 'reconnecting' : 'offline');
    };

    const onMessageNew = (message: Message) => {
      const currentUserId = userRef.current?.id;
      const known = conversationsRef.current.some((conversation) => conversation.id === message.conversationId);
      reconcileFromServer(message);
      setTypingByConv((previous) => {
        const list = previous[message.conversationId];
        if (!list?.some((entry) => entry.userId === message.senderId)) return previous;
        return {
          ...previous,
          [message.conversationId]: list.filter((entry) => entry.userId !== message.senderId),
        };
      });
      if (!known) {
        void refreshAfterMutationRef.current();
      }
      if (message.senderId === currentUserId) return;
      const viewing = activeIdRef.current === message.conversationId && document.visibilityState === 'visible';
      if (viewing) {
        markRead(message.conversationId);
      } else {
        const conversation = conversationsRef.current.find((item) => item.id === message.conversationId);
        if (conversation && message.kind !== 'system') {
          setConversations((previous) =>
            previous.map((item) =>
              item.id === message.conversationId
                ? { ...item, unreadCount: item.unreadCount + (message.createdAt > item.lastReadAt ? 1 : 0) }
                : item,
            ),
          );
        }
        if (conversation) notifyIncoming(conversation, message);
      }
    };

    const onMessageUpdated = (message: Message) => {
      reconcileFromServer(message);
    };

    const onReadUpdate = (update: ReadUpdate) => {
      const currentUserId = userRef.current?.id;
      setConversations((previous) =>
        previous.map((conversation) => {
          if (conversation.id !== update.conversationId) return conversation;
          const members = conversation.members.map((member) =>
            member.id === update.userId
              ? { ...member, lastReadAt: Math.max(member.lastReadAt, update.lastReadAt) }
              : member,
          );
          return {
            ...conversation,
            members,
            lastReadAt:
              update.userId === currentUserId
                ? Math.max(conversation.lastReadAt, update.lastReadAt)
                : conversation.lastReadAt,
            unreadCount: update.userId === currentUserId ? 0 : conversation.unreadCount,
          };
        }),
      );
    };

    const onConversationSync = (summaries: ConversationSummary[]) => {
      setConversations(summaries);
      const active = activeIdRef.current;
      if (active && !summaries.some((conversation) => conversation.id === active)) {
        const fallback = summaries.find((conversation) => conversation.slug === LOBBY_SLUG) ?? summaries[0] ?? null;
        activeIdRef.current = fallback?.id ?? null;
        setActiveId(fallback?.id ?? null);
        setReplyTarget(null);
        setRefreshTick((tick) => tick + 1);
      } else if (!active && summaries.length > 0) {
        const fallback = summaries.find((conversation) => conversation.slug === LOBBY_SLUG) ?? summaries[0]!;
        activeIdRef.current = fallback.id;
        setActiveId(fallback.id);
        setRefreshTick((tick) => tick + 1);
      }
    };

    const onConversationRemoved = ({ conversationId }: { conversationId: string }) => {
      const next = conversationsRef.current.filter((conversation) => conversation.id !== conversationId);
      conversationsRef.current = next;
      setConversations(next);
      setMessagesByConv((previous) => {
        const copy = { ...previous };
        delete copy[conversationId];
        return copy;
      });
      if (activeIdRef.current === conversationId) {
        const fallback = next.find((conversation) => conversation.slug === LOBBY_SLUG) ?? next[0] ?? null;
        activeIdRef.current = fallback?.id ?? null;
        setActiveId(fallback?.id ?? null);
        setReplyTarget(null);
        setRefreshTick((tick) => tick + 1);
      }
    };

    const onTyping = (update: TypingUpdate) => {
      setTypingByConv((previous) => {
        const list = previous[update.conversationId] ?? [];
        const filtered = list.filter((entry) => entry.userId !== update.userId);
        if (!update.typing) {
          return { ...previous, [update.conversationId]: filtered };
        }
        return {
          ...previous,
          [update.conversationId]: [
            ...filtered,
            { userId: update.userId, displayName: update.displayName, expiresAt: Date.now() + 4500 },
          ],
        };
      });
    };

    const onUserUpdated = (updated: UserPublic) => {
      setUsers((previous) => previous.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)));
      setConversations((previous) =>
        previous.map((conversation) => {
          const peerChanged = conversation.peer?.id === updated.id;
          return {
            ...conversation,
            name: peerChanged && conversation.type === 'dm' ? updated.displayName : conversation.name,
            emoji: peerChanged && conversation.type === 'dm' ? updated.avatarEmoji : conversation.emoji,
            accent: peerChanged && conversation.type === 'dm' ? updated.avatarColor : conversation.accent,
            description: peerChanged && conversation.type === 'dm' ? updated.bio : conversation.description,
            peer: peerChanged ? { ...conversation.peer!, ...updated } : conversation.peer,
            members: conversation.members.map((member) =>
              member.id === updated.id ? { ...member, ...updated } : member,
            ),
          };
        }),
      );
      setMessagesByConv((previous) => {
        let anyChanged = false;
        const next: Record<string, LocalMessage[]> = {};
        for (const [conversationId, list] of Object.entries(previous)) {
          if (!list.some((message) => message.senderId === updated.id)) {
            next[conversationId] = list;
            continue;
          }
          anyChanged = true;
          next[conversationId] = list.map((message) =>
            message.senderId === updated.id ? { ...message, sender: { ...message.sender, ...updated } } : message,
          );
        }
        return anyChanged ? next : previous;
      });
      if (userRef.current?.id === updated.id) {
        const merged = { ...userRef.current, ...updated };
        userRef.current = merged;
        setUser(merged);
      }
    };

    const onOnline = () => {
      if (!socketRef.current) return;
      if (socketRef.current.connected) setConnection('online');
      else {
        setConnection('reconnecting');
        socketRef.current.connect();
      }
    };
    const onOffline = () => setConnection('offline');

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);
    socket.on(SOCKET_EVENTS.MESSAGE_NEW, onMessageNew);
    socket.on(SOCKET_EVENTS.MESSAGE_UPDATED, onMessageUpdated);
    socket.on(SOCKET_EVENTS.READ_UPDATE, onReadUpdate);
    socket.on(SOCKET_EVENTS.CONVERSATION_SYNC, onConversationSync);
    socket.on(SOCKET_EVENTS.CONVERSATION_REMOVED, onConversationRemoved);
    socket.on(SOCKET_EVENTS.TYPING_UPDATE, onTyping);
    socket.on(SOCKET_EVENTS.USER_UPDATED, onUserUpdated);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    socket.connect();

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      socket.removeAllListeners();
      socket.disconnect();
      if (socketRef.current === socket) socketRef.current = null;
    };
    // Recreate the socket only when identity changes; realtime helpers use refs or stable callbacks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authStatus, user?.id]);

  // Load/refresh active conversation after login, switch, or reconnect.
  useEffect(() => {
    if (authStatus !== 'ready' || !user?.id || !activeId) return;
    saveLastConversation(user.id, activeId);
    const cached = messagesByConvRef.current[activeId];
    void loadInitial(activeId, Boolean(cached?.some((message) => !message.localStatus)));
  }, [activeId, user?.id, authStatus, refreshTick, loadInitial]);

  useEffect(() => {
    const totalUnread = conversations.reduce((total, conversation) => total + conversation.unreadCount, 0);
    document.title = totalUnread > 0 ? `(${totalUnread}) X1M Chat` : 'X1M Chat · 让每一次对话都有回声';
  }, [conversations]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setTypingByConv((previous) => {
        let changed = false;
        const now = Date.now();
        const next: Record<string, TypingEntry[]> = {};
        for (const [conversationId, list] of Object.entries(previous)) {
          const active = list.filter((entry) => entry.expiresAt > now);
          if (active.length !== list.length) changed = true;
          if (active.length > 0) next[conversationId] = active;
        }
        return changed ? next : previous;
      });
    }, 1200);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!highlightMessageId) return;
    const timer = window.setTimeout(() => setHighlightMessageId(null), 3200);
    return () => window.clearTimeout(timer);
  }, [highlightMessageId]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && activeIdRef.current) markRead(activeIdRef.current);
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleVisibility);
    };
  }, [markRead]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (authStatus === 'ready') setPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [authStatus]);

  // ---------------------------------------------------------------------------
  // Actions
  // ---------------------------------------------------------------------------

  const changeTheme = useCallback(
    (next: ThemeId) => {
      setTheme(next);
      const current = userRef.current;
      if (current) {
        const updated = { ...current, theme: next };
        userRef.current = updated;
        setUser(updated);
        void api.updateMe({ theme: next }).catch(() => undefined);
      }
    },
    [],
  );

  const changeDensity = useCallback(
    (next: Density) => {
      setDensity(next);
      const current = userRef.current;
      if (current) {
        const updated = { ...current, density: next };
        userRef.current = updated;
        setUser(updated);
        void api.updateMe({ density: next }).catch(() => undefined);
      }
    },
    [],
  );

  const selectConversation = useCallback((conversationId: string, messageId?: string) => {
    if (!conversationsRef.current.some((conversation) => conversation.id === conversationId)) return;
    const previousId = activeIdRef.current;
    if (previousId && previousId !== conversationId && socketRef.current?.connected) {
      socketRef.current.emit(SOCKET_EVENTS.TYPING_STOP, { conversationId: previousId });
    }
    if (previousId !== conversationId) {
      activeIdRef.current = conversationId;
      setActiveId(conversationId);
      setReplyTarget(null);
      setSidebarOpen(false);
      if (userRef.current) saveLastConversation(userRef.current.id, conversationId);
      if (window.innerWidth < 1360) setDetailsOpen(false);
    }
    if (messageId) setHighlightMessageId(messageId);
  }, []);

  const sendMessage = useCallback(
    (content: string, attachment: Attachment | null, replyToId: string | null) => {
      const currentUser = userRef.current;
      const conversationId = activeIdRef.current;
      if (!currentUser || !conversationId) return;
      const nonce = createNonce();
      const now = Date.now();
      const localList = messagesByConvRef.current[conversationId] ?? [];
      const replied = replyToId ? localList.find((message) => message.id === replyToId) : null;
      const kind: LocalMessage['kind'] = attachment ? attachment.kind : 'text';
      const local: LocalMessage = {
        id: `local:${nonce}`,
        conversationId,
        senderId: currentUser.id,
        sender: toPublicUser(currentUser),
        kind,
        content,
        attachment,
        replyTo: replied
          ? {
              ...previewFromMessage(replied, replied.senderId === currentUser.id ? '你' : replied.sender.displayName),
            }
          : null,
        reactions: [],
        createdAt: now,
        editedAt: null,
        recalledAt: null,
        clientNonce: nonce,
        localStatus: socketRef.current?.connected ? 'sending' : 'queued',
      };
      setMessagesByConv((previous) => {
        const nextList = [...(previous[conversationId] ?? []), local];
        return { ...previous, [conversationId]: nextList };
      });
      setConversations((previous) =>
        previous.map((conversation) =>
          conversation.id === conversationId ? { ...conversation, lastMessage: local } : conversation,
        ),
      );
      updateOutbox((previous) => [...previous, local]);
      setReplyTarget(null);
      if (socketRef.current?.connected) void attemptSend(local);
    },
    [attemptSend, updateOutbox],
  );

  const handleLoadOlder = async () => {
    const conversationId = activeIdRef.current;
    if (!conversationId || loadingOlder) return;
    const cursor = cursorsByConv[conversationId];
    if (!cursor) return;
    setLoadingOlder(true);
    try {
      const page = await api.messages(conversationId, cursor);
      setMessagesByConv((previous) => ({
        ...previous,
        [conversationId]: mergeUniqueMessages(previous[conversationId] ?? [], page.messages),
      }));
      setHasMoreByConv((previous) => ({ ...previous, [conversationId]: page.hasMore }));
      setCursorsByConv((previous) => ({ ...previous, [conversationId]: page.nextCursor }));
    } catch (error) {
      pushToast(error instanceof Error ? error.message : '加载更早的消息失败', 'error');
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleTyping = useCallback((typing: boolean) => {
    const conversationId = activeIdRef.current;
    const socket = socketRef.current;
    if (!conversationId || !socket?.connected) return;
    socket.emit(typing ? SOCKET_EVENTS.TYPING_START : SOCKET_EVENTS.TYPING_STOP, { conversationId });
  }, []);

  const handleReact = useCallback(
    async (message: LocalMessage, emoji: string) => {
      if (message.localStatus) {
        pushToast('消息发送成功后就可以添加回应了', 'info');
        return;
      }
      try {
        const updated = await emitAck<Message>(socketRef.current, SOCKET_EVENTS.REACTION_TOGGLE, {
          messageId: message.id,
          emoji,
        });
        reconcileFromServer(updated);
      } catch (error) {
        pushToast(error instanceof Error ? error.message : '添加回应失败', 'error');
      }
    },
    [pushToast, reconcileFromServer],
  );

  const handleReply = useCallback((message: LocalMessage) => {
    setReplyTarget({
      messageId: message.id,
      senderName: message.senderId === userRef.current?.id ? '自己' : message.sender.displayName,
      snippet: replySnippet(message),
    });
    window.setTimeout(() => document.querySelector<HTMLTextAreaElement>('.composer-input')?.focus(), 30);
  }, []);

  const handleEdit = useCallback(
    async (message: LocalMessage, content: string) => {
      const updated = await emitAck<Message>(socketRef.current, SOCKET_EVENTS.MESSAGE_EDIT, {
        messageId: message.id,
        content,
      });
      reconcileFromServer(updated);
    },
    [reconcileFromServer],
  );

  const requestRecall = useCallback(
    (message: LocalMessage) => {
      setConfirmState({
        title: '撤回这条消息？',
        message: '撤回后，所有成员都会看到「消息已撤回」，原内容将无法恢复。只能在发送后 2 分钟内撤回。',
        confirmLabel: '撤回消息',
        tone: 'danger',
        onConfirm: async () => {
          const updated = await emitAck<Message>(socketRef.current, SOCKET_EVENTS.MESSAGE_RECALL, {
            messageId: message.id,
          });
          reconcileFromServer(updated);
          pushToast('消息已撤回', 'success');
        },
      });
    },
    [pushToast, reconcileFromServer],
  );

  const retryMessage = useCallback(
    (message: LocalMessage) => {
      const item = outboxRef.current.find((entry) => entry.id === message.id);
      if (!item) return;
      const next = { ...item, localStatus: 'sending' as const, localError: undefined };
      updateOutbox((previous) => previous.map((entry) => (entry.id === item.id ? next : entry)));
      setMessagesByConv((previous) => ({
        ...previous,
        [item.conversationId]: (previous[item.conversationId] ?? []).map((entry) =>
          entry.id === item.id ? { ...entry, localStatus: 'sending', localError: undefined } : entry,
        ),
      }));
      void attemptSend(next);
    },
    [attemptSend, updateOutbox],
  );

  const dismissMessage = useCallback(
    (message: LocalMessage) => {
      updateOutbox((previous) => previous.filter((item) => item.id !== message.id));
      setMessagesByConv((previous) => {
        const list = (previous[message.conversationId] ?? []).filter((item) => item.id !== message.id);
        return { ...previous, [message.conversationId]: list };
      });
      setConversations((previous) =>
        previous.map((conversation) => {
          if (conversation.id !== message.conversationId || conversation.lastMessage?.id !== message.id) {
            return conversation;
          }
          const remaining = (messagesByConvRef.current[message.conversationId] ?? []).filter(
            (item) => item.id !== message.id,
          );
          return { ...conversation, lastMessage: remaining[remaining.length - 1] ?? null };
        }),
      );
    },
    [updateOutbox],
  );

  const startDmWithUser = useCallback(
    async (target: UserPublic) => {
      if (target.id === userRef.current?.id) return;
      try {
        const { conversation } = await api.createConversation({ type: 'dm', userId: target.id });
        await refreshAfterMutation(conversation.id);
        setPaletteOpen(false);
      } catch (error) {
        pushToast(error instanceof Error ? error.message : '发起私信失败', 'error');
        throw error;
      }
    },
    [pushToast, refreshAfterMutation],
  );

  const handleLogout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Even if the session already expired, clear the client state.
    }
    socketRef.current?.disconnect();
    setProfileOpen(false);
    setAuthStatus('guest');
    setUser(null);
    userRef.current = null;
    setUsers([]);
    setConversations([]);
    setMessagesByConv({});
    messagesByConvRef.current = {};
    setOutbox([]);
    outboxRef.current = [];
    setActiveId(null);
    activeIdRef.current = null;
    setReplyTarget(null);
    setDetailsOpen(false);
    pushToast('已安全退出，期待下次再见', 'info');
  }, [pushToast]);

  const handleDeleteChannel = useCallback(
    (conversation: ConversationSummary) => {
      setConfirmState({
        title: `删除频道「${conversation.name}」？`,
        message: '频道内的全部消息与文件都将被移除，所有成员都会立即失去访问权限。此操作不可恢复。',
        confirmLabel: '删除频道',
        tone: 'danger',
        onConfirm: async () => {
          await api.deleteConversation(conversation.id);
          pushToast(`频道「${conversation.name}」已删除`, 'success');
          setDetailsOpen(false);
          await refreshAfterMutationRef.current();
        },
      });
    },
    [pushToast],
  );

  const handleLeaveChannel = useCallback(
    (conversation: ConversationSummary) => {
      setConfirmState({
        title: `退出「${conversation.name}」？`,
        message: '退出后将不再收到这个频道的新消息，但可以随时在「探索公开频道」中重新加入。',
        confirmLabel: '退出频道',
        tone: 'danger',
        onConfirm: async () => {
          await api.leaveConversation(conversation.id);
          pushToast(`已退出「${conversation.name}」`, 'success');
          const remaining = conversationsRef.current.filter((item) => item.id !== conversation.id);
          setConversations(remaining);
          if (activeIdRef.current === conversation.id) {
            const fallback = remaining.find((item) => item.slug === LOBBY_SLUG) ?? remaining[0] ?? null;
            activeIdRef.current = fallback?.id ?? null;
            setActiveId(fallback?.id ?? null);
            setRefreshTick((tick) => tick + 1);
          }
          await refreshAfterMutationRef.current();
        },
      });
    },
    [pushToast],
  );

  const activeConversation = useMemo(
    () => conversations.find((conversation) => conversation.id === activeId) ?? null,
    [conversations, activeId],
  );
  const activeMessages = activeId ? (messagesByConv[activeId] ?? []) : [];
  const typingUsers = activeId
    ? (typingByConv[activeId] ?? []).filter((entry) => entry.userId !== user?.id)
    : [];
  const typingNames = Array.from(new Set(typingUsers.map((entry) => entry.displayName)));
  const queuedCount = outbox.filter((item) => item.localStatus === 'queued' || item.localStatus === 'sending').length;

  const authenticated = authStatus === 'ready' && user !== null;

  return (
    <>
      {authStatus === 'loading' && (
        <div className="app-loading">
          <div className="app-loading-mark">
            <Logo compact />
          </div>
          <span className="app-loading-name">X1M Chat</span>
          <LoaderCircle size={20} className="spin" />
          <p>正在准备你的聊天空间…</p>
        </div>
      )}

      {authStatus === 'guest' && (
        <AuthScreen
          onAuthenticated={async () => {
            const data = await api.bootstrap();
            applyBootstrapData(data);
          }}
          onOpenThemes={() => setThemesOpen(true)}
          onOpenChangelog={() => setChangelogOpen(true)}
        />
      )}

      {authenticated && (
        <div className={`app-shell ${detailsOpen && activeConversation ? 'with-details' : ''}`}>
          <Sidebar
            user={user}
            conversations={conversations}
            activeId={activeId}
            onSelect={selectConversation}
            onNewChannel={() => setChannelModal({ mode: 'create' })}
            onNewDm={() => setNewDmOpen(true)}
            onOpenThemes={() => setThemesOpen(true)}
            onOpenProfile={() => setProfileOpen(true)}
            onOpenDiscover={() => setDiscoverOpen(true)}
            onOpenPalette={() => setPaletteOpen(true)}
            mobileOpen={sidebarOpen}
            onCloseMobile={() => setSidebarOpen(false)}
          />

          <main className="panel chat-panel">
            {activeConversation ? (
              <>
                <ChatHeader
                  conversation={activeConversation}
                  typingNames={typingNames}
                  detailsOpen={detailsOpen}
                  onToggleSidebar={() => setSidebarOpen(true)}
                  onToggleDetails={() => setDetailsOpen((value) => !value)}
                  onOpenPalette={() => setPaletteOpen(true)}
                  onOpenThemes={() => setThemesOpen(true)}
                  onOpenChangelog={() => setChangelogOpen(true)}
                />
                {connection !== 'online' && (
                  <div className={`connection-banner ${connection}`} role="status">
                    {connection === 'offline' ? <WifiOff size={15} /> : <LoaderCircle size={15} className="spin" />}
                    <span>
                      {connection === 'offline'
                        ? `网络已断开${queuedCount > 0 ? `，${queuedCount} 条消息正在本地等待发送` : '，发出的消息会先保存在本地'}`
                        : '连接有些波动，正在自动重新连接…'}
                    </span>
                    {connection === 'offline' && (
                      <button type="button" onClick={() => socketRef.current?.connect()}>
                        立即重连
                      </button>
                    )}
                  </div>
                )}
                <MessageList
                  conversation={activeConversation}
                  messages={activeMessages}
                  currentUser={user}
                  loading={loadingConvId === activeConversation.id}
                  hasMore={hasMoreByConv[activeConversation.id] ?? false}
                  loadingOlder={loadingOlder}
                  onLoadOlder={() => void handleLoadOlder()}
                  highlightMessageId={highlightMessageId}
                  onReact={(message, emoji) => void handleReact(message, emoji)}
                  onReply={handleReply}
                  onEdit={handleEdit}
                  onRecall={requestRecall}
                  onRetry={retryMessage}
                  onDismiss={dismissMessage}
                  onOpenImage={setLightbox}
                />
                <Composer
                  key={activeConversation.id}
                  conversationId={activeConversation.id}
                  conversationName={activeConversation.name}
                  replyTarget={replyTarget}
                  onCancelReply={() => setReplyTarget(null)}
                  onSend={sendMessage}
                  onTyping={handleTyping}
                />
              </>
            ) : (
              <div className="no-conversation">
                <span>
                  <Plus size={28} />
                </span>
                <h2>开始一段新的对话</h2>
                <p>创建或加入一个频道，或者找一位成员发私信。</p>
                <div>
                  <button type="button" className="btn btn-primary" onClick={() => setChannelModal({ mode: 'create' })}>
                    <Plus size={16} /> 新建频道
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={() => setDiscoverOpen(true)}>
                    探索公开频道
                  </button>
                </div>
              </div>
            )}
          </main>

          {detailsOpen && activeConversation && (
            <>
              <button type="button" className="details-scrim" onClick={() => setDetailsOpen(false)} aria-label="收起详情" />
              <DetailsPanel
                conversation={activeConversation}
                currentUser={user}
                messages={activeMessages}
                onClose={() => setDetailsOpen(false)}
                onStartDm={(target) => void startDmWithUser(target)}
                onEditChannel={() => setChannelModal({ mode: 'edit', conversation: activeConversation })}
                onDeleteChannel={() => handleDeleteChannel(activeConversation)}
                onLeaveChannel={() => handleLeaveChannel(activeConversation)}
                onOpenImage={setLightbox}
              />
            </>
          )}
        </div>
      )}

      {themesOpen && (
        <ThemeGallery
          currentTheme={theme}
          currentDensity={density}
          onSelectTheme={changeTheme}
          onSelectDensity={changeDensity}
          onClose={() => setThemesOpen(false)}
        />
      )}

      {changelogOpen && <ChangelogModal onClose={() => setChangelogOpen(false)} />}

      {authenticated && profileOpen && (
        <ProfileModal
          user={user}
          onUpdated={(updated) => {
            userRef.current = updated;
            setUser(updated);
          }}
          onLogout={handleLogout}
          onClose={() => setProfileOpen(false)}
        />
      )}

      {authenticated && channelModal && (
        <ChannelModal
          mode={channelModal.mode}
          conversation={channelModal.mode === 'edit' ? channelModal.conversation : undefined}
          users={users}
          currentUserId={user.id}
          onSaved={async (conversationId) => {
            await refreshAfterMutation(conversationId);
          }}
          onClose={() => setChannelModal(null)}
        />
      )}

      {authenticated && discoverOpen && (
        <DiscoverModal
          onJoined={async (conversationId) => {
            await refreshAfterMutation(conversationId);
          }}
          onClose={() => setDiscoverOpen(false)}
        />
      )}

      {authenticated && newDmOpen && (
        <NewDmModal
          users={users}
          currentUser={user}
          onStartDm={startDmWithUser}
          onClose={() => setNewDmOpen(false)}
        />
      )}

      {authenticated && paletteOpen && (
        <CommandPalette
          conversations={conversations}
          users={users}
          currentUser={user}
          onSelectConversation={selectConversation}
          onStartDm={startDmWithUser}
          onClose={() => setPaletteOpen(false)}
        />
      )}

      {lightbox && <ImageLightbox attachment={lightbox} onClose={() => setLightbox(null)} />}

      {confirmState && (
        <ConfirmDialog
          title={confirmState.title}
          message={confirmState.message}
          confirmLabel={confirmState.confirmLabel}
          tone={confirmState.tone}
          onConfirm={confirmState.onConfirm}
          onClose={() => setConfirmState(null)}
        />
      )}
    </>
  );
}
