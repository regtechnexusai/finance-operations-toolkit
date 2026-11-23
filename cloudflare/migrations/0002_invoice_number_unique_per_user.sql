-- Prevent duplicate invoice identifiers within each tenant/workspace.
CREATE UNIQUE INDEX IF NOT EXISTS invoices_user_invoice_unique
  ON invoices(user_id, invoice_number);
