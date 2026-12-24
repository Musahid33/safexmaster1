# Report pipeline — disconnected foundation

This code is not an operational report submission service. `REPORT_SENDER` remains null.
No HTTP route, storage adapter, database schema change, background worker, or SMS service is enabled.

## Flow
1. Existing form validates its fields and saves an entry, with its photo, to the device queue.
2. A future transport can use `createReportSender` to convert that entry into a versioned, allow-listed envelope. A queue item is deleted only when a transport returns a durable acknowledgement with the same tenant and request ID.
3. A future authenticated server adapter constructs `ReportAuthority` from trusted server context and calls `receiveReport`. Claimed tenant/site IDs and employee IDs are not proof of authorization. Private and safety report categories are classified separately.
4. A future repository must atomically save the report and any private attachment, enforce a unique `(company_id, request_id)` idempotency key, detect conflicting retries, and return only after durable acceptance. Administrative review and the public safety feed must each enforce server-side access rules.

## Required before connection
- Define authenticated/anonymous submission and anti-abuse policy; implement trusted tenant resolution, site authorization and reporter verification. An employee ID alone is not proof of identity.
- Add reviewed migrations mapping **all** form fields, including incident time, category, area, department, severity, immediate action, and reference/idempotency fields. Existing `reports` table alone does not preserve every field.
- Design private attachment upload (streaming size limits, MIME and content validation, malware scanning, private storage, cleanup and authorized access); reject or retain locally on failure. Never put attachment names or content in logs.
- Use a server-derived company ID, validate employee/site membership, restrict private reports and enforce authorization in every reader. Do not trust client-provided identity, tenant, status or timestamps.
- Enforce rate limits and request size limits; make retries idempotent and test cross-tab/concurrent sends. Protect transport via HTTPS; define retention and deletion.
- Validate user-facing statuses, offline failure/retry and acknowledgement behavior, migrate existing local queues if necessary, and test using staging before any production activation.

**Privacy:** queued reports/drafts currently reside on the device without application-level encryption. They can be read by other users of that browser and lost if browser storage is cleared. Do not use as a production privacy guarantee.
