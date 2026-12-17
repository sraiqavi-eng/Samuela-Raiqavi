import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Send,
  MessageCircle,
  Users,
  ShieldCheck,
  Sparkles,
  CheckCircle2,
  Trash2,
  LogOut,
  Plus,
  Clock,
  AlertCircle,
  ArrowLeft,
  X,
  ChevronDown,
} from 'lucide-react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  addDoc,
  deleteDoc,
  Timestamp,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleAuthProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { ALL_LISTINGS } from '../data/fijiData';
import { ListingItem } from '../types';

const ADMIN_EMAIL = 'sraiqavi@gmail.com';

export type CommunityRoomId =
  | 'general-fiji'
  | 'mamanucas-yasawas'
  | 'coral-coast-suva'
  | 'vanua-levu-taveuni';

const COMMUNITY_ROOMS: { id: CommunityRoomId; label: string; subtitle: string }[] = [
  {
    id: 'general-fiji',
    label: 'General Fiji',
    subtitle: 'Live tips, weather, kava nights & arrival questions',
  },
  {
    id: 'mamanucas-yasawas',
    label: 'Mamanucas & Yasawas',
    subtitle: 'Ferries, Cloud 9 conditions & island resorts',
  },
  {
    id: 'coral-coast-suva',
    label: 'Coral Coast & Suva',
    subtitle: 'Beqa diving, Navala trips, Suva markets & nightlife',
  },
  {
    id: 'vanua-levu-taveuni',
    label: 'Savusavu & Taveuni',
    subtitle: 'Rainbow Reef, Bouma waterfalls & local flights',
  },
];

const QUICK_PROMPTS = [
  'Bula! Are dates available for our stay?',
  'What is the boat/airport pickup schedule from Nadi?',
  'Can we customize a souvenir / local shop bundle?',
];

interface ChatThreadDoc {
  id: string;
  ownerUid: string;
  ownerName: string;
  listingId: string;
  listingName: string;
  listingCategory: string;
  status: 'open' | 'resolved';
  lastMessageText: string;
  lastSenderUid: string;
  lastSenderRole: 'traveler' | 'concierge';
  unreadByAdmin: boolean;
  unreadByTraveler: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

interface ThreadMessageDoc {
  id: string;
  threadId: string;
  senderUid: string;
  senderName: string;
  senderRole: 'traveler' | 'concierge';
  text: string;
  createdAt?: Timestamp | null;
}

interface CommunityMessageDoc {
  id: string;
  roomId: CommunityRoomId;
  senderUid: string;
  senderName: string;
  senderTag: string;
  text: string;
  createdAt?: Timestamp | null;
}

interface FloatingMessagesWidgetProps {
  isOpen: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  initialListing?: ListingItem | null;
  onClearInitialListing?: () => void;
}

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
}

function formatMsgTime(ts?: Timestamp | null): string {
  if (!ts || typeof ts.toDate !== 'function') return 'Sending...';
  try {
    return ts.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export const FloatingMessagesWidget: React.FC<FloatingMessagesWidgetProps> = ({
  isOpen,
  onToggleOpen,
  onClose,
  initialListing,
  onClearInitialListing,
}) => {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const [mode, setMode] = useState<'direct' | 'lounge'>('direct');
  const [threads, setThreads] = useState<ChatThreadDoc[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [draftListing, setDraftListing] = useState<{
    id: string;
    name: string;
    category: string;
  } | null>(null);
  const [selectedNewListingId, setSelectedNewListingId] = useState<string>('concierge');
  const [threadMessages, setThreadMessages] = useState<ThreadMessageDoc[]>([]);

  const [activeRoomId, setActiveRoomId] = useState<CommunityRoomId>('general-fiji');
  const [communityMessages, setCommunityMessages] = useState<CommunityMessageDoc[]>([]);

  const [composerText, setComposerText] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const isAdmin = Boolean(user?.emailVerified && user?.email === ADMIN_EMAIL);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!initialListing) return;
    setMode('direct');
    setChatError(null);
    const existing = threads.find((t) => t.listingId === initialListing.id);
    if (existing) {
      setActiveThreadId(existing.id);
      setDraftListing(null);
    } else {
      setActiveThreadId(null);
      setDraftListing({
        id: initialListing.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64),
        name: initialListing.name.slice(0, 120),
        category: initialListing.category.slice(0, 40),
      });
    }
  }, [initialListing, threads]);

  // Listen to user's direct threads while signed in so the floating corner badge stays accurate
  useEffect(() => {
    if (!authReady || !user?.uid || !user.emailVerified) {
      setThreads([]);
      return;
    }

    const q = isAdmin
      ? query(collection(db, 'chat_threads'), limit(40))
      : query(collection(db, 'chat_threads'), where('ownerUid', '==', user.uid), limit(30));

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const rows: ChatThreadDoc[] = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ChatThreadDoc, 'id'>),
          }))
          .sort((a, b) => {
            const ta = a.updatedAt?.toMillis?.() ?? 0;
            const tb = b.updatedAt?.toMillis?.() ?? 0;
            return tb - ta;
          });
        setThreads(rows);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'chat_threads');
      }
    );

    return unsubscribe;
  }, [authReady, user?.uid, user?.emailVerified, isAdmin]);

  // Active thread messages subscription (only when floating popup is open)
  useEffect(() => {
    if (!isOpen || mode !== 'direct' || !authReady || !user?.uid || !user.emailVerified || !activeThreadId) {
      setThreadMessages([]);
      return;
    }

    const path = `chat_threads/${activeThreadId}/messages`;
    const q = query(collection(db, path), orderBy('createdAt', 'asc'), limit(100));

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const msgs: ThreadMessageDoc[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ThreadMessageDoc, 'id'>),
        }));
        setThreadMessages(msgs);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );

    return unsubscribe;
  }, [isOpen, mode, authReady, user?.uid, user?.emailVerified, activeThreadId]);

  // Travelers Lounge live messages subscription (only when floating popup is open)
  useEffect(() => {
    if (!isOpen || mode !== 'lounge' || !authReady || !user?.uid || !user.emailVerified) {
      setCommunityMessages([]);
      return;
    }

    const q = query(
      collection(db, 'community_messages'),
      where('roomId', '==', activeRoomId),
      limit(80)
    );

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const msgs: CommunityMessageDoc[] = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<CommunityMessageDoc, 'id'>),
          }))
          .sort((a, b) => {
            const ta = a.createdAt?.toMillis?.() ?? 0;
            const tb = b.createdAt?.toMillis?.() ?? 0;
            return ta - tb;
          });
        setCommunityMessages(msgs);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'community_messages');
      }
    );

    return unsubscribe;
  }, [isOpen, mode, authReady, user?.uid, user?.emailVerified, activeRoomId]);

  useEffect(() => {
    if (!isOpen) return;
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [isOpen, threadMessages.length, communityMessages.length, mode, activeThreadId, activeRoomId]);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) || null,
    [threads, activeThreadId]
  );

  const unreadCount = useMemo(
    () => threads.filter((t) => (isAdmin ? t.unreadByAdmin : t.unreadByTraveler)).length,
    [threads, isAdmin]
  );

  const hostSelectOptions = useMemo(() => {
    return ALL_LISTINGS.filter(
      (item) =>
        item.category === 'accommodation' ||
        item.category === 'food' ||
        item.category === 'shopping' ||
        item.category === 'activities' ||
        item.category === 'transport' ||
        item.category === 'village'
    );
  }, []);

  const handleSelectThread = async (thread: ChatThreadDoc) => {
    setActiveThreadId(thread.id);
    setDraftListing(null);
    onClearInitialListing?.();
    setChatError(null);

    if (user?.uid && user.emailVerified) {
      const needsClear = isAdmin ? thread.unreadByAdmin : thread.unreadByTraveler;
      if (needsClear) {
        try {
          await updateDoc(doc(db, 'chat_threads', thread.id), {
            unreadByAdmin: isAdmin ? false : thread.unreadByAdmin,
            unreadByTraveler: isAdmin ? thread.unreadByTraveler : false,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Non-critical read-receipt update
        }
      }
    }
  };

  const handleBackToThreads = () => {
    setActiveThreadId(null);
    setDraftListing(null);
    onClearInitialListing?.();
    setChatError(null);
  };

  const handleStartHostChat = (listingId: string) => {
    onClearInitialListing?.();
    setChatError(null);
    if (listingId === 'concierge') {
      const existing = threads.find((t) => t.listingId === 'concierge' && t.status === 'open');
      if (existing) {
        setActiveThreadId(existing.id);
        setDraftListing(null);
      } else {
        setActiveThreadId(null);
        setDraftListing({
          id: 'concierge',
          name: 'FijiHaps Concierge Desk',
          category: 'service',
        });
      }
      return;
    }

    const found = ALL_LISTINGS.find((l) => l.id === listingId);
    if (!found) return;
    const existing = threads.find((t) => t.listingId === found.id && t.status === 'open');
    if (existing) {
      setActiveThreadId(existing.id);
      setDraftListing(null);
    } else {
      setActiveThreadId(null);
      setDraftListing({
        id: found.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64),
        name: found.name.slice(0, 120),
        category: found.category.slice(0, 40),
      });
    }
  };

  const handleGoogleLogin = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unable to sign in right now.';
      setAuthError(message);
    } finally {
      setSigningIn(false);
    }
  };

  const handleSendDirect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid || !user.emailVerified || sending) return;
    const cleanText = composerText.trim().slice(0, 1000);
    if (!cleanText) return;

    const senderDisplayName = (user.displayName || user.email?.split('@')[0] || 'Fiji Traveler')
      .trim()
      .slice(0, 80);

    setSending(true);
    setChatError(null);

    try {
      const batch = writeBatch(db);
      const preview = cleanText.slice(0, 300);

      if (activeThread) {
        if (activeThread.status === 'resolved' && !isAdmin) {
          setChatError('This thread is resolved. Start a new chat for another question.');
          setSending(false);
          return;
        }
        const role: 'traveler' | 'concierge' =
          isAdmin && activeThread.ownerUid !== user.uid ? 'concierge' : 'traveler';

        const threadRef = doc(db, 'chat_threads', activeThread.id);
        const msgId = makeSafeId('msg');
        const msgRef = doc(db, 'chat_threads', activeThread.id, 'messages', msgId);

        batch.update(threadRef, {
          lastMessageText: preview,
          lastSenderUid: user.uid,
          lastSenderRole: role,
          unreadByAdmin: role === 'traveler',
          unreadByTraveler: role === 'concierge',
          updatedAt: serverTimestamp(),
        });

        batch.set(msgRef, {
          threadId: activeThread.id,
          senderUid: user.uid,
          senderName: senderDisplayName,
          senderRole: role,
          text: cleanText,
          createdAt: serverTimestamp(),
        });

        await batch.commit();
      } else {
        const target = draftListing || {
          id: 'concierge',
          name: 'FijiHaps Concierge Desk',
          category: 'service',
        };
        const newThreadId = makeSafeId('thr');
        const newMsgId = makeSafeId('msg');
        const threadRef = doc(db, 'chat_threads', newThreadId);
        const msgRef = doc(db, 'chat_threads', newThreadId, 'messages', newMsgId);

        batch.set(threadRef, {
          ownerUid: user.uid,
          ownerName: senderDisplayName,
          listingId: target.id,
          listingName: target.name,
          listingCategory: target.category,
          status: 'open',
          lastMessageText: preview,
          lastSenderUid: user.uid,
          lastSenderRole: 'traveler',
          unreadByAdmin: true,
          unreadByTraveler: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        batch.set(msgRef, {
          threadId: newThreadId,
          senderUid: user.uid,
          senderName: senderDisplayName,
          senderRole: 'traveler',
          text: cleanText,
          createdAt: serverTimestamp(),
        });

        await batch.commit();
        setActiveThreadId(newThreadId);
        setDraftListing(null);
        onClearInitialListing?.();
      }

      setComposerText('');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'chat_threads');
    } finally {
      setSending(false);
    }
  };

  const handleSendCommunity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid || !user.emailVerified || sending) return;
    const cleanText = composerText.trim().slice(0, 1000);
    if (!cleanText) return;

    const senderDisplayName = (user.displayName || user.email?.split('@')[0] || 'Fiji Traveler')
      .trim()
      .slice(0, 80);

    setSending(true);
    setChatError(null);

    try {
      await addDoc(collection(db, 'community_messages'), {
        roomId: activeRoomId,
        senderUid: user.uid,
        senderName: senderDisplayName,
        senderTag: isAdmin ? 'FijiHaps Concierge' : 'Traveler',
        text: cleanText,
        createdAt: serverTimestamp(),
      });
      setComposerText('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'community_messages');
    } finally {
      setSending(false);
    }
  };

  const handleDeleteCommunityMessage = async (msgId: string) => {
    try {
      await deleteDoc(doc(db, 'community_messages', msgId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `community_messages/${msgId}`);
    }
  };

  const handleToggleThreadStatus = async (thread: ChatThreadDoc) => {
    if (!isAdmin) return;
    const nextStatus = thread.status === 'open' ? 'resolved' : 'open';
    try {
      await updateDoc(doc(db, 'chat_threads', thread.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `chat_threads/${thread.id}`);
    }
  };

  const inDirectConversation = Boolean(activeThread || draftListing);

  return (
    <>
      {/* Floating Corner Instant Messaging Window */}
      {isOpen && (
        <section
          role="dialog"
          aria-label="Instant Messaging"
          className="fixed bottom-[144px] right-3 left-3 sm:left-auto sm:right-6 sm:w-[400px] md:w-[420px] h-[490px] max-h-[calc(100vh-11rem)] z-50 bg-white rounded-2xl border border-slate-200 shadow-2xl shadow-[#051E26]/20 flex flex-col overflow-hidden"
        >
          {/* Compact Floating Window Header */}
          <div className="px-4 py-3 bg-gradient-to-r from-[#051E26] via-[#072B36] to-[#0A5D6F] text-white flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-[#1DE4C4]/20 border border-[#1DE4C4]/35 flex items-center justify-center shrink-0">
                <MessageCircle className="w-4 h-4 text-[#1DE4C4]" />
              </div>
              <div className="min-w-0">
                <h2 className="font-heading font-bold text-sm text-white truncate">
                  Instant Messaging
                </h2>
                <p className="text-[11px] text-cyan-100/80 truncate">
                  Fiji hosts, concierge &amp; travelers
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {user && (
                <button
                  type="button"
                  onClick={() => signOut(auth)}
                  title="Sign Out"
                  aria-label="Sign Out"
                  className="w-9 h-9 rounded-lg hover:bg-white/15 text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                title="Close Instant Messaging"
                aria-label="Close Instant Messaging"
                className="w-9 h-9 rounded-lg hover:bg-white/15 text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Floating Window Content */}
          {!authReady ? (
            <div className="flex-1 flex items-center justify-center p-6 text-xs text-slate-500">
              Connecting to Instant Messaging...
            </div>
          ) : !user || !user.emailVerified ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4 bg-slate-50">
              <div className="w-11 h-11 rounded-2xl bg-[#E6FAF8] text-[#0A5D6F] flex items-center justify-center">
                <MessageCircle className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-heading font-bold text-base text-slate-900">
                  Sign in to Message Live
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed max-w-xs">
                  Sign in with Google to chat instantly with resorts, local shops, tour guides, and travelers across Fiji.
                </p>
              </div>

              {authError && (
                <div className="w-full p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2 text-left">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{authError}</span>
                </div>
              )}

              <button
                type="button"
                disabled={signingIn}
                onClick={handleGoogleLogin}
                className="w-full py-2.5 px-4 rounded-xl bg-fiji-gradient text-white font-bold text-xs shadow-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 min-h-[44px]"
              >
                <ShieldCheck className="w-4 h-4 text-[#5EEAD4]" />
                <span>{signingIn ? 'Signing in...' : 'Continue with Google'}</span>
              </button>
            </div>
          ) : (
            <div className="flex-1 flex flex-col min-h-0">
              {/* Channel Mode Switcher */}
              <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 shrink-0">
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-200/70 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setMode('direct')}
                    className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer min-h-[34px] ${
                      mode === 'direct'
                        ? 'bg-white text-[#051E26] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>Hosts &amp; Desk</span>
                    {threads.length > 0 && (
                      <span className="text-[10px] font-bold text-[#0A5D6F] tabular-nums">
                        ({threads.length})
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('lounge')}
                    className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer min-h-[34px] ${
                      mode === 'lounge'
                        ? 'bg-white text-[#051E26] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5 shrink-0" />
                    <span>Travelers Lounge</span>
                  </button>
                </div>
              </div>

              {mode === 'direct' ? (
                inDirectConversation ? (
                  /* Active Direct Chat Thread View */
                  <div className="flex-1 flex flex-col min-h-0 bg-white">
                    <div className="px-3 py-2.5 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0 bg-white">
                      <div className="flex items-center gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={handleBackToThreads}
                          aria-label="Back to conversations"
                          className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-600 flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          <ArrowLeft className="w-4 h-4" />
                        </button>
                        <div className="min-w-0">
                          <h3 className="font-heading font-bold text-xs sm:text-sm text-slate-900 truncate">
                            {activeThread ? activeThread.listingName : draftListing?.name}
                          </h3>
                          <span className="text-[10px] text-slate-500 block truncate">
                            {activeThread
                              ? activeThread.status === 'resolved'
                                ? 'Resolved conversation'
                                : isAdmin
                                  ? `Guest: ${activeThread.ownerName}`
                                  : 'Live direct thread'
                              : 'Send your first message below'}
                          </span>
                        </div>
                      </div>

                      {activeThread && isAdmin && (
                        <button
                          type="button"
                          onClick={() => handleToggleThreadStatus(activeThread)}
                          className={`px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 shrink-0 cursor-pointer ${
                            activeThread.status === 'resolved'
                              ? 'bg-slate-100 text-slate-700'
                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          }`}
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{activeThread.status === 'resolved' ? 'Reopen' : 'Resolve'}</span>
                        </button>
                      )}
                    </div>

                    <div className="flex-1 overflow-y-auto p-3 space-y-2.5 bg-slate-50/60">
                      {threadMessages.length === 0 ? (
                        <div className="text-center py-6 px-2 text-xs text-slate-500 space-y-2.5">
                          <Sparkles className="w-5 h-5 text-[#02B9A7] mx-auto" />
                          <p className="leading-relaxed">
                            Ask about room upgrades, Denarau boat timing, dietary needs, or local Fiji shop orders.
                          </p>
                          <div className="flex flex-col gap-1.5 pt-1">
                            {QUICK_PROMPTS.map((prompt) => (
                              <button
                                key={prompt}
                                type="button"
                                onClick={() => setComposerText(prompt)}
                                className="px-3 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#05758C] text-[11px] font-medium text-slate-700 text-left cursor-pointer"
                              >
                                {prompt}
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : (
                        threadMessages.map((m) => {
                          const isMe = m.senderUid === user.uid;
                          return (
                            <div
                              key={m.id}
                              className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                            >
                              <div className="text-[10px] text-slate-500 mb-0.5 px-1">
                                <span className="font-semibold text-slate-700">{m.senderName}</span>
                                {m.senderRole === 'concierge' && (
                                  <span className="ml-1 text-[#0A5D6F] font-bold">· Host Desk</span>
                                )}
                                <span className="ml-1.5">{formatMsgTime(m.createdAt)}</span>
                              </div>
                              <div
                                className={`max-w-[85%] px-3 py-2 rounded-2xl text-xs leading-relaxed shadow-2xs ${
                                  isMe
                                    ? 'bg-[#0A5D6F] text-white rounded-br-sm'
                                    : 'bg-white text-slate-800 border border-slate-200 rounded-bl-sm'
                                }`}
                              >
                                {m.text}
                              </div>
                            </div>
                          );
                        })
                      )}
                      <div ref={messagesEndRef} />
                    </div>

                    {chatError && (
                      <div className="px-3 py-1.5 bg-rose-50 text-rose-700 text-[11px] border-t border-rose-200">
                        {chatError}
                      </div>
                    )}

                    <form
                      onSubmit={handleSendDirect}
                      className="p-2.5 border-t border-slate-200 bg-white flex items-center gap-2 shrink-0"
                    >
                      <input
                        type="text"
                        value={composerText}
                        onChange={(e) => setComposerText(e.target.value)}
                        maxLength={1000}
                        placeholder="Type an instant message..."
                        className="flex-1 bg-slate-100 px-3 py-2 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#05758C] min-h-[40px]"
                      />
                      <button
                        type="submit"
                        disabled={sending || !composerText.trim()}
                        aria-label="Send message"
                        className="w-10 h-10 rounded-xl bg-fiji-gradient text-white flex items-center justify-center disabled:opacity-50 cursor-pointer shrink-0"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    </form>
                  </div>
                ) : (
                  /* Direct Inbox & New Chat Selector */
                  <div className="flex-1 flex flex-col min-h-0 bg-white">
                    <div className="p-3 border-b border-slate-200 bg-slate-50/70 space-y-2 shrink-0">
                      <div className="flex items-center justify-between text-[11px] text-slate-600">
                        <span className="font-bold text-slate-800">Start New Instant Chat</span>
                        {isAdmin && (
                          <span className="font-bold text-[#0A5D6F]">Admin Host Desk</span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <select
                          value={selectedNewListingId}
                          onChange={(e) => setSelectedNewListingId(e.target.value)}
                          aria-label="Choose a host or concierge to message"
                          className="flex-1 min-w-0 bg-white text-xs text-slate-800 font-medium px-2.5 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-[#05758C] min-h-[40px]"
                        >
                          <option value="concierge">FijiHaps Concierge Desk</option>
                          {hostSelectOptions.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => handleStartHostChat(selectedNewListingId)}
                          className="px-3 py-2 rounded-xl bg-[#0A5D6F] hover:bg-[#05758C] text-white text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer min-h-[40px]"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Chat</span>
                        </button>
                      </div>
                    </div>

                    <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                      {threads.length === 0 ? (
                        <div className="p-6 text-center space-y-3">
                          <MessageCircle className="w-8 h-8 text-slate-300 mx-auto" />
                          <div className="text-xs text-slate-500 leading-relaxed">
                            No messages yet. Pick any resort, shop, or FijiHaps Concierge above to start a live chat.
                          </div>
                          <button
                            type="button"
                            onClick={() => handleStartHostChat('concierge')}
                            className="px-4 py-2 rounded-xl bg-fiji-gradient text-white text-xs font-bold cursor-pointer min-h-[40px]"
                          >
                            Message Concierge Desk
                          </button>
                        </div>
                      ) : (
                        threads.map((t) => {
                          const unread = isAdmin ? t.unreadByAdmin : t.unreadByTraveler;
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => handleSelectThread(t)}
                              className="w-full text-left px-3.5 py-3 hover:bg-slate-50 transition-colors cursor-pointer flex items-start justify-between gap-2"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-xs font-bold text-slate-900 truncate">
                                    {t.listingName}
                                  </span>
                                  {t.status === 'resolved' && (
                                    <span className="text-[10px] text-slate-400 shrink-0">
                                      · Resolved
                                    </span>
                                  )}
                                </div>
                                {isAdmin && (
                                  <div className="text-[10px] font-semibold text-[#0A5D6F] truncate mt-0.5">
                                    Guest: {t.ownerName}
                                  </div>
                                )}
                                <p className="text-[11px] text-slate-500 truncate mt-0.5">
                                  {t.lastMessageText}
                                </p>
                              </div>
                              {unread && (
                                <span className="mt-1 px-1.5 py-0.5 rounded bg-[#E6FAF8] text-[#0A5D6F] text-[10px] font-bold shrink-0">
                                  New
                                </span>
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )
              ) : (
                /* Travelers Lounge Live Room View */
                <div className="flex-1 flex flex-col min-h-0 bg-white">
                  <div className="px-2.5 py-2 border-b border-slate-200 bg-slate-50/70 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
                    {COMMUNITY_ROOMS.map((room) => {
                      const active = activeRoomId === room.id;
                      return (
                        <button
                          key={room.id}
                          type="button"
                          onClick={() => setActiveRoomId(room.id)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#0A5D6F] text-white'
                              : 'bg-white text-slate-600 border border-slate-200 hover:bg-[#E6FAF8]'
                          }`}
                        >
                          {room.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex-1 overflow-y-auto p-3 space-y-2.5 bg-slate-50/60">
                    {communityMessages.length === 0 ? (
                      <div className="text-center py-8 text-xs text-slate-500 max-w-xs mx-auto">
                        <Clock className="w-5 h-5 text-[#02B9A7] mx-auto mb-2" />
                        No messages in <strong>{COMMUNITY_ROOMS.find((r) => r.id === activeRoomId)?.label}</strong> yet. Say Bula and share a live tip!
                      </div>
                    ) : (
                      communityMessages.map((msg) => {
                        const isMine = msg.senderUid === user.uid;
                        return (
                          <div
                            key={msg.id}
                            className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                          >
                            <div className="flex items-center gap-1 text-[10px] text-slate-500 mb-0.5 px-1">
                              <span className="font-bold text-slate-700">{msg.senderName}</span>
                              <span>· {msg.senderTag}</span>
                              <span>· {formatMsgTime(msg.createdAt)}</span>
                              {(isMine || isAdmin) && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteCommunityMessage(msg.id)}
                                  title="Delete message"
                                  aria-label="Delete message"
                                  className="text-slate-400 hover:text-rose-600 ml-1 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                            <div
                              className={`max-w-[85%] px-3 py-2 rounded-2xl text-xs leading-relaxed shadow-2xs ${
                                isMine
                                  ? 'bg-[#0A5D6F] text-white rounded-br-sm'
                                  : 'bg-white text-slate-800 border border-slate-200 rounded-bl-sm'
                              }`}
                            >
                              {msg.text}
                            </div>
                          </div>
                        );
                      })
                    )}
                    <div ref={messagesEndRef} />
                  </div>

                  <form
                    onSubmit={handleSendCommunity}
                    className="p-2.5 border-t border-slate-200 bg-white flex items-center gap-2 shrink-0"
                  >
                    <input
                      type="text"
                      value={composerText}
                      onChange={(e) => setComposerText(e.target.value)}
                      maxLength={1000}
                      placeholder="Message everyone in this room..."
                      className="flex-1 bg-slate-100 px-3 py-2 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#05758C] min-h-[40px]"
                    />
                    <button
                      type="submit"
                      disabled={sending || !composerText.trim()}
                      aria-label="Send message"
                      className="w-10 h-10 rounded-xl bg-fiji-gradient text-white flex items-center justify-center disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Floating Corner Launcher Icon */}
      <button
        type="button"
        onClick={onToggleOpen}
        aria-label={isOpen ? 'Minimize Instant Messaging' : 'Open Instant Messaging'}
        title="Instant Messaging"
        className="fixed bottom-20 right-4 sm:right-6 z-50 w-14 h-14 rounded-full bg-fiji-gradient text-white shadow-xl shadow-[#051E26]/30 border border-white/25 hover:scale-105 active:scale-95 transition-transform flex items-center justify-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1DE4C4]"
      >
        {isOpen ? (
          <ChevronDown className="w-6 h-6" />
        ) : (
          <MessageCircle className="w-6 h-6" />
        )}
        {!isOpen && unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-rose-500 text-white text-[10px] font-extrabold flex items-center justify-center tabular-nums shadow-sm border-2 border-white">
            {unreadCount}
          </span>
        )}
      </button>
    </>
  );
};
