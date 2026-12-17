# FijiHaps Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default Deny**: Any unmatched Firestore path (`/test/connection` or unlisted collections) must return `PERMISSION_DENIED`.
2. **Verified Identity**: All chat reads and writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Thread Ownership & Master Gate**: Only the `ownerUid` traveler who created `chat_threads/{threadId}` or a verified platform admin (`isAdmin()`) may read or post to `/chat_threads/{threadId}` or `/chat_threads/{threadId}/messages/{messageId}`.
4. **Atomic Thread Sync**: Creating a message under `/chat_threads/{threadId}/messages/{messageId}` must atomically update the parent thread's `updatedAt` to `request.time` (`getAfter`).
5. **Channel & Payload Boundaries**: `community_messages` only allows the four curated room IDs (`general-fiji`, `mamanucas-yasawas`, `coral-coast-suva`, `vanua-levu-taveuni`), enforces `senderUid == request.auth.uid`, forbids PII fields (`email`, `phone`, `address`), and bounds all text fields (`<= 1000` chars).
6. **Terminal Lock**: Once a `chat_threads/{threadId}` document reaches `status == 'resolved'`, non-admins cannot reopen or mutate it.
7. **Admin Escalation Lock**: Non-admins cannot create/update `/admins/{userId}` and cannot set `senderRole: 'concierge'`.

## 2. The Dirty Dozen Adversarial Payloads
1. **Unauthenticated read/write** to `chat_threads` or `community_messages` -> `PERMISSION_DENIED`.
2. **Unverified email token** (`email_verified: false`) writing with spoofed admin email -> `PERMISSION_DENIED`.
3. **Identity spoofing**: Traveler A creates `chat_threads/t1` with `ownerUid: "travelerB"` -> `PERMISSION_DENIED`.
4. **Ghost/Shadow field injection**: Payload adds `isVerified: true` or `email: "leak@example.com"` to `community_messages` -> `PERMISSION_DENIED`.
5. **Oversized message payload** (`text.length > 1000`) -> `PERMISSION_DENIED`.
6. **Invalid document ID poisoning** (`threadId` with `/` or `.` or `length > 128`) -> `PERMISSION_DENIED`.
7. **Privilege escalation**: Non-admin sends `senderRole: "concierge"` in `chat_threads/{threadId}/messages` -> `PERMISSION_DENIED`.
8. **Cross-user thread snooping**: Traveler B performs `get` or `list` on Traveler A's `chat_threads` -> `PERMISSION_DENIED`.
9. **Orphan message write**: Creating `chat_threads/{threadId}/messages/{messageId}` without atomically updating parent `updatedAt` -> `PERMISSION_DENIED`.
10. **Terminal state mutation**: Non-admin tries to update `status` back to `'open'` on a `'resolved'` thread -> `PERMISSION_DENIED`.
11. **Timestamp spoofing**: Client supplies manual past `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
12. **Arbitrary room injection**: Posting `roomId: "private-admin-leak"` to `community_messages` -> `PERMISSION_DENIED`.
