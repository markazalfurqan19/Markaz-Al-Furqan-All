# Al-Furqaan Markaz Management System — Security Specification

## 1. Security Invariants
1. **Default Deny**: Every Firestore path defaults to `false` unless explicitly permitted by role + record ownership + field validation.
2. **Email Verification & Role Lookup**: Roles are stored strictly in `/users/{uid}` and looked up server-side in Firestore Rules (`get(/databases/$(database)/documents/users/$(request.auth.uid)).data`). Only the bootstrapped Super Admin (`markazalfurqan19@gmail.com` with `email_verified == true`) can self-provision `super_admin`. Verified app-link users may select non-`super_admin` operational roles until an Admin updates/locks their role in System Settings (`roleAssignedByAdmin: true`).
3. **No `super_admin` Escalation or Post-Settings Override**: Non-admin users can never self-assign `super_admin`, `active`, `assignedHalaqahIds`, `linkedStudentIds`, or `roleAssignedByAdmin`, and cannot change their `role` once assigned/updated in System Settings (`roleAssignedByAdmin == true`).
4. **Halaqah & Guardian Scoped Reads**:
   - `muallim` reads/writes `hifzLogs` and `attendance` only for their assigned `halaqahIds`.
   - `guardian` reads only students in `linkedStudentIds`, published `exams`, approved `hifzLogs`, `attendance`, and `invoices`/`payments` belonging to their linked children.
5. **Financial Immutability & Separation**:
   - `payments` and `donations` cannot be deleted (`allow delete: if false`). Corrections use `reversalStatus == 'reversed'` with `reversalReason` and `reversedBy`.
   - `pledges` are strictly separated from `donations`.
6. **Public Portal Isolation**:
   - Unauthenticated users may `create` `/admissions` (`status == 'submitted'`, `consentAccepted == true`) and `/pledges` (`status == 'pledged'`), and may `read` `/campaigns` and minimal `/publicCertificates/{token}`.
   - Unauthenticated users can NEVER read `/students`, `/guardians`, `/admissions`, `/payments`, `/staff`, or `/auditLogs`.
7. **Immutable Audit Trail**: `/auditLogs` allows `create` with `actorUid == request.auth.uid`, and forbids `update` and `delete` for all roles including `super_admin`.

## 2. Adversarial Dirty Payloads Tested
1. Self-registration attempting `role: 'super_admin'` as non-bootstrapped email -> REJECTED.
2. User updating own `/users/{uid}` `role` or `linkedStudentIds` -> REJECTED.
3. Unauthenticated user reading `/students` or `/admissions` -> REJECTED.
4. Public admission payload injecting `status: 'accepted'` or missing `consentAccepted: true` -> REJECTED.
5. Mu'allim writing `hifzLogs` for a student in an unassigned `halaqahId` -> REJECTED.
6. Mu'allim attempting to create/modify `payments` or `exams` -> REJECTED.
7. Examiner attempting to create `payments` or delete `exams` -> REJECTED.
8. Guardian attempting to read another child's `students` or `hifzLogs` -> REJECTED.
9. Guardian attempting to read `exams` with `approvalStatus: 'marked'` (unpublished) -> REJECTED.
10. Accountant attempting to `delete` a `payments` receipt document -> REJECTED.
11. Any user attempting to `update` or `delete` `/auditLogs/{id}` -> REJECTED.
12. Oversized `fullName` (> 120 chars) or invalid `receiptNo` pattern in `payments` -> REJECTED.

## 3. IlmCore Cloud Multi-Tenant SaaS & Privacy Controls
1. **Tenant Isolation & Root Compatibility**: `/tenants/{tenantId}` stores institution SaaS settings (`slug`, `idPrefix`, `currency`, `calendarEngine`, `paymentGateways`). Scoped sub-collections `/tenants/{tenantId}/{subCol}/{docId}` enforce parent tenant validation and role checks while preserving root `alfurqaan` collections.
2. **2FA (AAL2) High-Privilege Enforcement**: `super_admin`, `accountant`, and `examiner` roles require `requires2FA: true` in `src/config/rolesConfig.ts` and session step-up tracking in `useUserRole.ts`.
3. **Two-Way Parent Engagement**: `/absenceExcusals`, `/ptcBookings`, and `/parentTeacherMessages` restrict guardians to `linkedStudentIds` and prevent message tampering (`update, delete: if false` on chat messages).
4. **SSRF & Gateway Secret Protection**: Payment secrets (`CHAPA_SECRET_KEY`, `STRIPE_SECRET_KEY`, `TELEBIRR_APP_KEY`, `PAYPAL_*`), WhatsApp tokens, and `WEBHOOK_SIGNING_SECRET` stay strictly server-side; `/api/v1/webhooks/dispatch` enforces HTTPS and blocks localhost/private/link-local hosts.
5. **GDPR / FERPA Export & Erasure**: `/gdprPrivacyActions` is append-only (`actorUid == request.auth.uid`) recording `gdpr_export_json` and `gdpr_right_to_be_forgotten` anonymization events.

