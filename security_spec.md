# Gateway Arena — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default-Deny Catch-All**: Any path not explicitly matched is denied for all reads and writes.
2. **PII Isolation (Split Collection)**: `playerProfiles/{uid}` contains zero PII (no `email`, `phone`, `address`) and is publicly readable only when `isPublic == true`. Email addresses live exclusively in `playerPrivate/{uid}`, readable only by `request.auth.uid == uid` with `email_verified == true`.
3. **Verified Gmail Writes Only**: All Firestore writes require `request.auth != null && request.auth.token.email_verified == true`. Free guest users read the public leaderboard (`where('isPublic', '==', true)`) and play via WebSocket without writing directly to Firestore.
4. **Strict Ownership & Immutability**: Users may only create/update their own `playerProfiles/{uid}` and `playerPrivate/{uid}`, and create their own `matchRecords/{matchId}` (only when their parent `playerProfiles/{uid}` exists). `uid`, `accountTier`, `isPublic`, `email`, and `createdAt` are immutable after creation.
5. **Terminal State Locking**: `matchRecords/{matchId}` is created with `status == 'completed'` and forbids all updates and deletes.
6. **Strict Schema & Bounds**: Every string validates `.size()` and pattern where applicable; every write enforces `hasAll` + `hasOnly` (on create) and `affectedKeys().hasOnly(...)` + full `isValid*` blueprint (on update); timestamps strictly equal `request.time`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Shadow Field Injection on Profile Create**: Creating `playerProfiles/{uid}` with extra ghost field `isAdmin: true`.
2. **Identity Spoofing on Profile Create**: User A attempting to create `playerProfiles/userB` or setting `data.uid = 'userB'`.
3. **Unverified Email Bypass**: Authenticated user with `email_verified: false` attempting to create `playerProfiles/{uid}`.
4. **PII Blanket Read Attack**: User B attempting `get` on `playerPrivate/userA`.
5. **PII List Scraping Attack**: Any user attempting `list` on `playerPrivate`.
6. **Email Spoofing in Private Doc**: User A attempting to write `email: 'boss@acme.de'` when `request.auth.token.email` is `'userA@gmail.com'`.
7. **Immutable Field Tampering**: User A attempting to change `createdAt` or `accountTier` during `playerProfiles/{uid}` update.
8. **Value Poisoning on Update**: User A attempting to update `displayName` to a 500-character string or `rating` to `999999` or a boolean.
9. **Client Timestamp Forgery**: Creating `playerProfiles/{uid}` with a backdated timestamp instead of `request.time`.
10. **ID Poisoning Attack**: Writing to `matchRecords/` with a 200-char junk ID containing special characters (`../../etc/passwd`).
11. **Orphaned Match Record Attack**: Creating a `matchRecords/{matchId}` when `playerProfiles/{uid}` does not exist.
12. **Terminal State Tampering**: Attempting to `update` or `delete` a completed `matchRecords/{matchId}` to inflate `score` or change `placement` from `4` to `1`.
