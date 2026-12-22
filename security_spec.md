# INotes Security Specification (Phase 0 — Payload-First TDD)

## 1. Data Invariants
1. **Strict Ownership**: A user can only read, create, update, or delete their own `/users/{userId}` document and `/users/{userId}/notes/{noteId}` subcollection documents where `request.auth.uid == userId` and `email_verified == true` for writes.
2. **Master Gate Relational Sync**: A note under `/users/{userId}/notes/{noteId}` can only be accessed or mutated if the parent `/users/{userId}` document exists and its `ownerId == request.auth.uid`.
3. **No Shadow Fields**: Both `UserSettings` and `Note` enforce exact key allowlists (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update).
4. **Temporal Integrity**: `createdAt` must equal `request.time` on create and is immutable on update; `updatedAt` must equal `request.time` on create and update.
5. **Volumetric & Structural Bounds**:
   - Table strictly capped at max 3 columns (`tableHeaders.size() <= 3`) and max 10 rows (`tableRows.size() <= 10`).
   - Strings have explicit `.size()` ceilings (`title <= 140`, `body <= 50000`).
   - Arrays strictly capped (`globalKeywords <= 30`, `keywordRules <= 30`, `listItems <= 150`, `todoItems <= 150`, `imageMeta <= 12`).
   - Document IDs validated via `isValidId()` (`^[a-zA-Z0-9_\-]+$`, `<= 128`).
6. **Zero PII**: No emails, phone numbers, or addresses are stored in `/users/{userId}` or `/users/{userId}/notes/{noteId}`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read**: `get /users/alice/notes/n1` with `auth = null` -> `PERMISSION_DENIED`.
2. **Cross-User Read**: `get /users/alice/notes/n1` as `bob` -> `PERMISSION_DENIED`.
3. **Cross-User List**: `list /users/alice/notes` as `bob` -> `PERMISSION_DENIED`.
4. **Unverified Email Write**: `create /users/alice/notes/n1` with `email_verified: false` -> `PERMISSION_DENIED`.
5. **Identity Spoofing**: `create /users/alice/notes/n1` with `ownerId: "bob"` -> `PERMISSION_DENIED`.
6. **Shadow Field Injection**: `create /users/alice` including ghost field `isAdmin: true` -> `PERMISSION_DENIED`.
7. **Immutable Field Tampering**: `update /users/alice/notes/n1` attempting to modify `createdAt` or `ownerId` -> `PERMISSION_DENIED`.
8. **Backdated Timestamp**: `create /users/alice/notes/n1` with client-forged `createdAt` != `request.time` -> `PERMISSION_DENIED`.
9. **Table Dimension Overflow**: `create /users/alice/notes/n1` with 4 columns (`tableHeaders.size() == 4`) or 11 rows (`tableRows.size() == 11`) -> `PERMISSION_DENIED`.
10. **ID Poisoning**: `create /users/alice/notes/bad..id!@#` -> `PERMISSION_DENIED`.
11. **Value Poisoning on Update**: `update /users/alice/notes/n1` with `title: 12345` or 500-char title -> `PERMISSION_DENIED`.
12. **Orphaned Subcollection Write**: `create /users/alice/notes/n1` when parent `/users/alice` does not exist -> `PERMISSION_DENIED`.
