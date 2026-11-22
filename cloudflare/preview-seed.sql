-- SYNTHETIC QA DATA ONLY.
-- Apply ONLY to the isolated finance-operations-preview-db after schema.sql.
-- Replace REPLACE_WITH_TEST_GOOGLE_EMAIL with the email of your test OAuth account.
-- This script is additive and idempotent; it does not delete or overwrite records.

INSERT OR IGNORE INTO tenants (id, name)
VALUES
  ('qa-preview-tenant-a', 'Synthetic Preview QA Tenant A'),
  ('qa-preview-tenant-b', 'Synthetic Preview QA Tenant B');

INSERT OR IGNORE INTO user_roles (email, tenant_id, role, active)
VALUES
  ('REPLACE_WITH_TEST_GOOGLE_EMAIL', 'qa-preview-tenant-a', 'viewer', 1);

INSERT OR IGNORE INTO invoices
  (id, tenant_id, invoice_number, customer, invoice_date, due_date, amount_minor, paid_minor, collection_status, follow_up_date, notes, created_by)
VALUES
  ('qa-preview-invoice-a1', 'qa-preview-tenant-a', 'QA-INV-A-001', 'Synthetic QA Customer A', '2026-10-10', '2026-11-10', 1250000, 250000, 'In progress', '2026-11-23', 'Synthetic QA fixture; no real customer data.', 'preview-qa-seed'),
  ('qa-preview-invoice-a2', 'qa-preview-tenant-a', 'QA-INV-A-002', 'Synthetic QA Customer B', '2026-11-15', '2026-12-10', 500000, 0, 'Not contacted', '2026-12-01', 'Synthetic QA fixture; no real customer data.', 'preview-qa-seed'),
  ('qa-preview-invoice-b1', 'qa-preview-tenant-b', 'QA-INV-B-001', 'Synthetic QA Customer C', '2026-09-30', '2026-10-30', 750000, 500000, 'In progress', '2026-11-24', 'Synthetic QA fixture; no real customer data.', 'preview-qa-seed');
