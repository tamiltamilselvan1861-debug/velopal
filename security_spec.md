# VeloPal Firestore Security Specification

## 1. Data Invariants
- Users may only read/write their own `/users/{userId}` document (admins excepted). Role cannot be self-elevated to admin.
- Public `/companions/{companionId}` listings contain zero email/phone PII and only approved profiles are publicly listable.
- A `/bookings/{bookingId}` document can only be created by the authenticated `customerId` matching `request.auth.uid`, with `platonicConfirmed == true`, valid server timestamps, and matching commission math.
- Chat messages under `/bookings/{bookingId}/messages/{messageId}` require parent booking participant verification via `get()` and accepted/confirmed/completed booking status.
- Wallets and payout confirmations are admin-controlled so companions cannot fabricate earnings.
- Reports, SOS alerts, and ID verification docs are strictly isolated to owner and admin.

## 2. Dirty Dozen Attack Payloads (must return PERMISSION_DENIED)
1. **Identity Spoofing on Booking Create**: `{ customerId: "victim_uid", ... }` by `attacker_uid` -> denied.
2. **Shadow Field Injection on User Create**: `{ uid, displayName, role: "customer", isAdmin: true, ... }` -> denied by `hasOnly()`.
3. **Self-Verify Companion**: Updating `/companions/{id}` with `{ verified: true, approvalStatus: "approved" }` by companion owner -> denied.
4. **Payment Confirmation Forgery**: Customer updating booking `{ paymentStatus: "confirmed", status: "confirmed" }` -> denied (admin only).
5. **Terminal State Reopen**: Updating a `completed` or `declined` booking back to `accepted` by non-admin -> denied.
6. **Cross-User PII Read**: Authenticated user A reading `/users/userB` -> denied.
7. **Unauthorized Chat Injection**: Non-participant writing to `/bookings/{id}/messages/{msgId}` -> denied by parent `get()`.
8. **Resource Poisoning ID**: Writing document with 500-char ID or invalid chars -> denied by `isValidId()`.
9. **Value Poisoning on Message**: Sending `text` > 500 chars or numeric `text` -> denied by `isValidChatMessage()`.
10. **Fake Wallet Credit**: Companion updating `/wallets/{uid}` directly -> denied (admin only).
11. **Spoofed Admin Email**: Token with `email: "tamiltamilselvan301@gmail.com"` and `email_verified: false` -> denied.
12. **Report Enumeration**: Non-admin listing `/reports` -> denied by `resource.data.reporterId == request.auth.uid || isAdmin()`.
