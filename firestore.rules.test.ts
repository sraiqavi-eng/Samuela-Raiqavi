// Phase 0 Security Specification Matrix for FijiHaps Firestore Rules
// Evaluates the Dirty Dozen payloads against rules invariants without external emulator dependencies at compile time.

export interface DirtyDozenCase {
  id: number;
  name: string;
  targetPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  enforcedBy: string;
}

export const DIRTY_DOZEN_SECURITY_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated community write',
    targetPath: 'community_messages/msg1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isSignedIn() && isVerifiedUser()',
  },
  {
    id: 2,
    name: 'Unverified admin email spoof',
    targetPath: 'chat_threads/t1',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isVerifiedUser() requires request.auth.token.email_verified == true',
  },
  {
    id: 3,
    name: 'Thread ownerUid spoofing on create',
    targetPath: 'chat_threads/t1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'incoming().ownerUid == request.auth.uid',
  },
  {
    id: 4,
    name: 'Shadow PII field injection on community message',
    targetPath: 'community_messages/msg2',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcedBy: "data.keys().hasOnly(['roomId', 'senderUid', 'senderName', 'senderTag', 'text', 'createdAt'])",
  },
  {
    id: 5,
    name: 'Oversized message Denial-of-Wallet payload',
    targetPath: 'community_messages/msg3',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'data.text.size() >= 1 && data.text.size() <= 1000',
  },
  {
    id: 6,
    name: 'Document ID poisoning (>128 chars or invalid regex)',
    targetPath: 'chat_threads/invalid$id',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcedBy: "isValidId(threadId) matches '^[a-zA-Z0-9_\\\\-]+$'",
  },
  {
    id: 7,
    name: 'Non-admin concierge role escalation',
    targetPath: 'chat_threads/t1/messages/m1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcedBy: "incoming().senderRole == 'traveler' || isAdmin()",
  },
  {
    id: 8,
    name: 'Cross-user private thread snooping',
    targetPath: 'chat_threads/otherUserThread',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'existing().ownerUid == request.auth.uid || isAdmin()',
  },
  {
    id: 9,
    name: 'Non-atomic orphan message creation',
    targetPath: 'chat_threads/t1/messages/m2',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'getAfter(/databases/$(database)/documents/chat_threads/$(threadId)).data.updatedAt == request.time',
  },
  {
    id: 10,
    name: 'Reopening resolved thread by non-admin',
    targetPath: 'chat_threads/t1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    enforcedBy: "existing().status != 'resolved' || isAdmin()",
  },
  {
    id: 11,
    name: 'Backdated createdAt timestamp spoofing',
    targetPath: 'community_messages/msg4',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'incoming().createdAt == request.time',
  },
  {
    id: 12,
    name: 'Arbitrary unallowlisted community roomId',
    targetPath: 'community_messages/msg5',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcedBy: "data.roomId in ['general-fiji', 'mamanucas-yasawas', 'coral-coast-suva', 'vanua-levu-taveuni']",
  },
];
