-- Enforce invoice-number uniqueness case-insensitively per authenticated workspace.
-- Existing duplicates (if any) must be reviewed before applying this migration.
CREATE UNIQUE INDEX IF NOT EXISTS invoices_user_invoice_casefold_unique
  ON invoices(user_id, lower(trim(invoice_number)));
