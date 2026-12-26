# NightReel Security Specification (Phase 0)

## 1. Data Invariants
1. A room can only be created by an authenticated, email-verified user where `ownerUid == request.auth.uid` and `createdAt == request.time`.
2. Every subcollection under `/rooms/{roomId}` (`members`, `profiles`, `items`, `collections`, `customEntries`, `settings`) inherits access from the parent `/rooms/{roomId}` document and `/rooms/{roomId}/members/{request.auth.uid}` existence check (Master Gate).
3. All document IDs (`roomId`, `profileId`, `itemId`, `entryId`, `snapshotId`) must satisfy `^[a-zA-Z0-9_\-]+$` and `size() <= 128`.
4. `ownerUid`, `roomId`, `id`, and `createdAt` are immutable after creation; `updatedAt` must equal `request.time`.
5. Every string and array enforces explicit `.size()` bounds to prevent Denial-of-Wallet resource exhaustion.
6. Public `/snapshots/{snapshotId}` allows direct `get` only by exact ID; `allow list` is denied to prevent scraping.
7. Zero PII (`email`, `phone`, `address`) is stored in shared rooms or snapshots.

## 2. The "Dirty Dozen" Attack Payloads
1. Unauthenticated write to `/rooms/r1`
2. Room creation with spoofed `ownerUid: "someone-else"`
3. Room creation with oversized `id` (>128 chars) or invalid characters (`../evil`)
4. Room creation with client-forged `createdAt` timestamp (not `request.time`)
5. Room update injecting shadow ghost field `isAdmin: true`
6. Non-member reading `/rooms/r1/profiles/p1`
7. Non-member listing `/rooms/r1/profiles/p1/items`
8. Item update changing `ownerUid` or `createdAt`
9. Item creation with `notes` > 4000 characters
10. Item creation with `vibeTags` array > 12 items or non-string first element
11. Unauthenticated or non-owner deleting `/snapshots/snap1`
12. Blanket `list` query against `/snapshots`
