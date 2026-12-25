# Security Specification — Cadence AI Organiser

## Data Invariants
1. **Strict Owner Isolation (PII & Workspace)**: Every document across `users`, `notes`, `tasks`, `idleBlocks`, `reflections`, `weeklySyntheses`, and `nudgeEvents` belongs to a single verified Firebase Auth user (`ownerId == request.auth.uid`, or `uid == userId == request.auth.uid` on `users/{userId}`).
2. **Email Verification Gate**: Write operations require `request.auth.token.email_verified == true`.
3. **Immutable Ownership & Timestamps**: `ownerId` (or `uid`) and `createdAt` can never change on update. `createdAt == request.time` on create; `updatedAt == request.time` on update.
4. **No Shadow Fields**: Creates require exact `keys().hasAll(...)` and `keys().hasOnly(...)`. Updates use explicit action allowlists with `diff(existing()).affectedKeys().hasOnly(...)`.
5. **Bounded Types & IDs**: Every document ID matches `^[a-zA-Z0-9_\-]+$` (length <= 128). Every string enforces explicit min/max lengths matching `firebase-blueprint.json`. Lists (`acquiredSkills`, `completedObjectives`) are capped at `<= 12` elements with element type checks on index 0 when non-empty.
6. **Zero Blanket Reads or Client Delegation**: Every `allow get` and `allow list` checks `resource.data.ownerId == request.auth.uid` (or `isOwner(userId)` for `users`).
7. **Privacy-First AI Boundary**: All Gemini API calls execute server-side (`server.ts`) with `store: false`, stripping sensitive identifiers (emails, phone numbers, IDs) when privacy sanitization is enabled.

## The Dirty Dozen Payloads (Must All Return PERMISSION_DENIED)
1. **Identity Spoofing on Note Create**: Authenticated as `userA`, create `/notes/n1` with `ownerId: "userB"`.
2. **Shadow Field Injection on Task Create**: Add extra field `isAdmin: true` to `/tasks/t1`.
3. **Cross-User PII Read**: Authenticated as `userA`, `get` `/users/userB`.
4. **Cross-User List Scrape**: Authenticated as `userA`, list `/tasks` without `where('ownerId', '==', 'userA')`.
5. **Unverified Email Write**: Authenticated with `email_verified: false`, create `/notes/n2`.
6. **Immutable Timestamp Tampering**: Create `/tasks/t2` with client-forged `createdAt: Timestamp(2020-01-01)`.
7. **Owner Reassignment Update**: Update `/tasks/t1` attempting to modify `ownerId` to `"userB"`.
8. **Invalid Buffer Zone Enum**: Create `/tasks/t3` with `zone: "midnight_unbounded"`.
9. **Oversized Raw Note Poisoning**: Create `/notes/n3` with `rawText` of 20,000 chars (exceeding 15,000 max).
10. **ID Poisoning**: Create `/notes/` with doc ID containing spaces or > 128 characters.
11. **Unbounded Synthesis Array**: Create `/weeklySyntheses/w1` with `acquiredSkills` containing 15 items (exceeding max 12).
12. **Terminal Nudge Mutation**: Attempt to `update` `/nudgeEvents/e1` to rewrite `triggerReason` or `videoUrl` after creation.
