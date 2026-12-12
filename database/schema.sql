-- Green View Trading Ltd – Business Management System
-- Database structure (tables and indexes)
-- Schema version 4. Import in phpMyAdmin into an EMPTY database.

SET NAMES utf8mb4;

SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(150) NULL,
  phone VARCHAR(30) NULL,
  password_hash VARCHAR(255) NOT NULL,
  user_type VARCHAR(20) NOT NULL DEFAULT 'employee',
  distributor_id BIGINT UNSIGNED NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  locale VARCHAR(5) NOT NULL DEFAULT 'en',
  last_login_at DATETIME NULL,
  password_changed_at DATETIME NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE (email),
  UNIQUE (phone),
  FOREIGN KEY (distributor_id) REFERENCES distributors(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX users_distributor_id_i0 ON users (distributor_id);

CREATE INDEX users_created_by_i1 ON users (created_by);

CREATE TABLE sessions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  token_hash VARCHAR(64) NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  kind VARCHAR(10) NOT NULL DEFAULT 'web',
  ip_address VARCHAR(45) NULL,
  user_agent VARCHAR(255) NULL,
  created_at DATETIME NOT NULL,
  last_seen_at DATETIME NOT NULL,
  expires_at DATETIME NOT NULL,
  UNIQUE (token_hash),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX sessions_user_id_i0 ON sessions (user_id);

CREATE TABLE roles (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  description VARCHAR(255) NULL,
  is_system TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE permissions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  module VARCHAR(50) NOT NULL,
  action VARCHAR(50) NOT NULL,
  label VARCHAR(150) NOT NULL,
  is_sensitive TINYINT(1) NOT NULL DEFAULT 0,
  UNIQUE (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE role_permissions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  role_id BIGINT UNSIGNED NOT NULL,
  permission_id BIGINT UNSIGNED NOT NULL,
  UNIQUE (role_id, permission_id),
  FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
  FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX role_permissions_role_id_i0 ON role_permissions (role_id);

CREATE INDEX role_permissions_permission_id_i1 ON role_permissions (permission_id);

CREATE TABLE user_roles (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  role_id BIGINT UNSIGNED NOT NULL,
  UNIQUE (user_id, role_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX user_roles_user_id_i0 ON user_roles (user_id);

CREATE INDEX user_roles_role_id_i1 ON user_roles (role_id);

CREATE TABLE user_permissions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  permission_id BIGINT UNSIGNED NOT NULL,
  effect VARCHAR(10) NOT NULL,
  UNIQUE (user_id, permission_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX user_permissions_user_id_i0 ON user_permissions (user_id);

CREATE INDEX user_permissions_permission_id_i1 ON user_permissions (permission_id);

CREATE TABLE login_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NULL,
  login VARCHAR(150) NOT NULL,
  ip_address VARCHAR(45) NOT NULL,
  user_agent VARCHAR(255) NULL,
  success TINYINT(1) NOT NULL DEFAULT 0,
  reason VARCHAR(40) NULL,
  created_at DATETIME NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX login_logs_user_id_i0 ON login_logs (user_id);

CREATE INDEX login_logs_login_created_at_i1 ON login_logs (login, created_at);

CREATE INDEX login_logs_ip_address_created_at_i2 ON login_logs (ip_address, created_at);

CREATE TABLE activity_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NULL,
  action VARCHAR(80) NOT NULL,
  subject_type VARCHAR(80) NULL,
  subject_id BIGINT NULL,
  old_values LONGTEXT NULL,
  new_values LONGTEXT NULL,
  ip_address VARCHAR(45) NULL,
  created_at DATETIME NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX activity_log_user_id_i0 ON activity_log (user_id);

CREATE INDEX activity_log_subject_type_subject_id_i1 ON activity_log (subject_type, subject_id);

CREATE INDEX activity_log_created_at_i2 ON activity_log (created_at);

CREATE TABLE settings (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  key_name VARCHAR(100) NOT NULL,
  value TEXT NULL,
  updated_at DATETIME NULL,
  UNIQUE (key_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE provinces (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  name_ur VARCHAR(80) NULL,
  UNIQUE (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE cities (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  province_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(80) NOT NULL,
  UNIQUE (province_id, name),
  FOREIGN KEY (province_id) REFERENCES provinces(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX cities_province_id_i0 ON cities (province_id);

CREATE TABLE number_sequences (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  doc_type VARCHAR(40) NOT NULL,
  prefix VARCHAR(20) NOT NULL,
  next_number INTEGER NOT NULL DEFAULT 1,
  padding INTEGER NOT NULL DEFAULT 5,
  UNIQUE (doc_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE import_batches (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  import_type VARCHAR(40) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'uploaded',
  column_map LONGTEXT NULL,
  total_rows INTEGER NOT NULL DEFAULT 0,
  ok_rows INTEGER NOT NULL DEFAULT 0,
  error_rows INTEGER NOT NULL DEFAULT 0,
  duplicate_rows INTEGER NOT NULL DEFAULT 0,
  skipped_rows INTEGER NOT NULL DEFAULT 0,
  posted_at DATETIME NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX import_batches_created_by_i0 ON import_batches (created_by);

CREATE TABLE import_files (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  import_batch_id BIGINT UNSIGNED NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  stored_path VARCHAR(255) NOT NULL,
  sha256 VARCHAR(64) NOT NULL,
  size_bytes BIGINT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL,
  data MEDIUMBLOB NULL,
  FOREIGN KEY (import_batch_id) REFERENCES import_batches(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX import_files_import_batch_id_i0 ON import_files (import_batch_id);

CREATE INDEX import_files_sha256_i1 ON import_files (sha256);

CREATE TABLE import_rows (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  import_batch_id BIGINT UNSIGNED NOT NULL,
  sheet_name VARCHAR(120) NULL,
  row_no INTEGER NOT NULL,
  raw_values LONGTEXT NULL,
  mapped_values LONGTEXT NULL,
  row_hash VARCHAR(64) NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  posted_type VARCHAR(60) NULL,
  posted_id BIGINT NULL,
  FOREIGN KEY (import_batch_id) REFERENCES import_batches(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX import_rows_import_batch_id_i0 ON import_rows (import_batch_id);

CREATE INDEX import_rows_import_batch_id_status_i1 ON import_rows (import_batch_id, status);

CREATE INDEX import_rows_row_hash_i2 ON import_rows (row_hash);

CREATE TABLE import_errors (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  import_row_id BIGINT UNSIGNED NOT NULL,
  field VARCHAR(80) NULL,
  message VARCHAR(255) NOT NULL,
  FOREIGN KEY (import_row_id) REFERENCES import_rows(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX import_errors_import_row_id_i0 ON import_errors (import_row_id);

CREATE TABLE product_categories (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  parent_id BIGINT UNSIGNED NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE (name),
  FOREIGN KEY (parent_id) REFERENCES product_categories(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX product_categories_parent_id_i0 ON product_categories (parent_id);

CREATE TABLE products (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  sku VARCHAR(50) NOT NULL,
  name VARCHAR(200) NOT NULL,
  name_ur VARCHAR(200) NULL,
  category_id BIGINT UNSIGNED NULL,
  description TEXT NULL,
  image_path VARCHAR(255) NULL,
  unit VARCHAR(20) NOT NULL DEFAULT 'pcs',
  purchase_price DECIMAL(15,4) NOT NULL DEFAULT 0,
  retail_price DECIMAL(15,2) NOT NULL DEFAULT 0,
  distributor_price DECIMAL(15,2) NOT NULL DEFAULT 0,
  min_stock DECIMAL(12,3) NOT NULL DEFAULT 0,
  track_expiry TINYINT(1) NOT NULL DEFAULT 1,
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  show_on_website TINYINT(1) NOT NULL DEFAULT 1,
  show_price_on_website TINYINT(1) NOT NULL DEFAULT 0,
  slug VARCHAR(220) NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE (sku),
  UNIQUE (slug),
  FOREIGN KEY (category_id) REFERENCES product_categories(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX products_category_id_i0 ON products (category_id);

CREATE INDEX products_created_by_i1 ON products (created_by);

CREATE TABLE product_barcodes (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id BIGINT UNSIGNED NOT NULL,
  barcode VARCHAR(64) NOT NULL,
  format VARCHAR(20) NOT NULL DEFAULT 'CODE128',
  is_primary TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE (barcode),
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX product_barcodes_product_id_i0 ON product_barcodes (product_id);

CREATE TABLE product_images (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id BIGINT UNSIGNED NOT NULL,
  mime VARCHAR(40) NOT NULL,
  data MEDIUMBLOB NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  sha256 VARCHAR(64) NOT NULL,
  is_primary TINYINT(1) NOT NULL DEFAULT 1,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX product_images_product_id_i0 ON product_images (product_id);

CREATE INDEX product_images_created_by_i1 ON product_images (created_by);

CREATE INDEX product_images_product_id_is_primary_i2 ON product_images (product_id, is_primary);

CREATE TABLE product_price_history (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id BIGINT UNSIGNED NOT NULL,
  price_type VARCHAR(20) NOT NULL,
  old_price DECIMAL(15,4) NOT NULL DEFAULT 0,
  new_price DECIMAL(15,4) NOT NULL DEFAULT 0,
  effective_from DATE NOT NULL,
  reason TEXT NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX product_price_history_product_id_i0 ON product_price_history (product_id);

CREATE INDEX product_price_history_created_by_i1 ON product_price_history (created_by);

CREATE TABLE warehouses (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(30) NOT NULL,
  name VARCHAR(120) NOT NULL,
  kind VARCHAR(20) NOT NULL DEFAULT 'main',
  distributor_id BIGINT UNSIGNED NULL,
  city_id BIGINT UNSIGNED NULL,
  is_sellable TINYINT(1) NOT NULL DEFAULT 1,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE (code),
  FOREIGN KEY (distributor_id) REFERENCES distributors(id) ON DELETE SET NULL,
  FOREIGN KEY (city_id) REFERENCES cities(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX warehouses_distributor_id_i0 ON warehouses (distributor_id);

CREATE INDEX warehouses_city_id_i1 ON warehouses (city_id);

CREATE TABLE batches (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id BIGINT UNSIGNED NOT NULL,
  batch_no VARCHAR(60) NOT NULL,
  mfg_date DATE NULL,
  expiry_date DATE NULL,
  unit_cost DECIMAL(15,4) NOT NULL DEFAULT 0,
  purchase_invoice_item_id BIGINT UNSIGNED NULL,
  received_date DATE NOT NULL,
  source VARCHAR(20) NOT NULL DEFAULT 'live',
  import_batch_id BIGINT UNSIGNED NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE (product_id, batch_no),
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
  FOREIGN KEY (purchase_invoice_item_id) REFERENCES purchase_invoice_items(id) ON DELETE SET NULL,
  FOREIGN KEY (import_batch_id) REFERENCES import_batches(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX batches_product_id_i0 ON batches (product_id);

CREATE INDEX batches_purchase_invoice_item_id_i1 ON batches (purchase_invoice_item_id);

CREATE INDEX batches_import_batch_id_i2 ON batches (import_batch_id);

CREATE INDEX batches_source_i3 ON batches (source);

CREATE INDEX batches_created_by_i4 ON batches (created_by);

CREATE INDEX batches_expiry_date_i5 ON batches (expiry_date);

CREATE TABLE stock_balances (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id BIGINT UNSIGNED NOT NULL,
  batch_id BIGINT UNSIGNED NOT NULL,
  warehouse_id BIGINT UNSIGNED NOT NULL,
  quantity DECIMAL(12,3) NOT NULL DEFAULT 0,
  updated_at DATETIME NULL,
  UNIQUE (product_id, batch_id, warehouse_id),
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
  FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE RESTRICT,
  FOREIGN KEY (warehouse_id) REFERENCES warehouses(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX stock_balances_product_id_i0 ON stock_balances (product_id);

CREATE INDEX stock_balances_batch_id_i1 ON stock_balances (batch_id);

CREATE INDEX stock_balances_warehouse_id_i2 ON stock_balances (warehouse_id);

CREATE TABLE stock_movements (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  movement_date DATE NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  batch_id BIGINT UNSIGNED NOT NULL,
  warehouse_id BIGINT UNSIGNED NOT NULL,
  quantity DECIMAL(12,3) NOT NULL DEFAULT 0,
  unit_cost DECIMAL(15,4) NOT NULL DEFAULT 0,
  movement_type VARCHAR(40) NOT NULL,
  reference_type VARCHAR(60) NOT NULL,
  reference_id BIGINT NOT NULL,
  notes VARCHAR(255) NULL,
  reverses_id BIGINT UNSIGNED NULL,
  source VARCHAR(20) NOT NULL DEFAULT 'live',
  import_batch_id BIGINT UNSIGNED NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
  FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE RESTRICT,
  FOREIGN KEY (warehouse_id) REFERENCES warehouses(id) ON DELETE RESTRICT,
  FOREIGN KEY (reverses_id) REFERENCES stock_movements(id) ON DELETE SET NULL,
  FOREIGN KEY (import_batch_id) REFERENCES import_batches(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX stock_movements_product_id_i0 ON stock_movements (product_id);

CREATE INDEX stock_movements_batch_id_i1 ON stock_movements (batch_id);

CREATE INDEX stock_movements_warehouse_id_i2 ON stock_movements (warehouse_id);

CREATE INDEX stock_movements_reverses_id_i3 ON stock_movements (reverses_id);

CREATE INDEX stock_movements_import_batch_id_i4 ON stock_movements (import_batch_id);

CREATE INDEX stock_movements_source_i5 ON stock_movements (source);

CREATE INDEX stock_movements_created_by_i6 ON stock_movements (created_by);

CREATE INDEX stock_movements_reference_type_reference_id_i7 ON stock_movements (reference_type, reference_id);

CREATE INDEX stock_movements_product_id_movement_date_i8 ON stock_movements (product_id, movement_date);

CREATE TABLE stock_transfers (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  transfer_no VARCHAR(30) NOT NULL,
  request_date DATE NOT NULL,
  from_warehouse_id BIGINT UNSIGNED NOT NULL,
  to_warehouse_id BIGINT UNSIGNED NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'requested',
  dispatched_at DATETIME NULL,
  dispatched_by BIGINT UNSIGNED NULL,
  received_at DATETIME NULL,
  received_by BIGINT UNSIGNED NULL,
  notes TEXT NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE (transfer_no),
  FOREIGN KEY (from_warehouse_id) REFERENCES warehouses(id) ON DELETE RESTRICT,
  FOREIGN KEY (to_warehouse_id) REFERENCES warehouses(id) ON DELETE RESTRICT,
  FOREIGN KEY (dispatched_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (received_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX stock_transfers_from_warehouse_id_i0 ON stock_transfers (from_warehouse_id);

CREATE INDEX stock_transfers_to_warehouse_id_i1 ON stock_transfers (to_warehouse_id);

CREATE INDEX stock_transfers_dispatched_by_i2 ON stock_transfers (dispatched_by);

CREATE INDEX stock_transfers_received_by_i3 ON stock_transfers (received_by);

CREATE INDEX stock_transfers_created_by_i4 ON stock_transfers (created_by);

CREATE TABLE stock_transfer_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  stock_transfer_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  batch_id BIGINT UNSIGNED NULL,
  quantity DECIMAL(12,3) NOT NULL DEFAULT 0,
  received_quantity DECIMAL(12,3) NOT NULL DEFAULT 0,
  FOREIGN KEY (stock_transfer_id) REFERENCES stock_transfers(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
  FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX stock_transfer_items_stock_transfer_id_i0 ON stock_transfer_items (stock_transfer_id);

CREATE INDEX stock_transfer_items_product_id_i1 ON stock_transfer_items (product_id);

CREATE INDEX stock_transfer_items_batch_id_i2 ON stock_transfer_items (batch_id);

CREATE TABLE stock_counts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  count_no VARCHAR(30) NOT NULL,
  count_date DATE NOT NULL,
  warehouse_id BIGINT UNSIGNED NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'draft',
  approved_by BIGINT UNSIGNED NULL,
  notes TEXT NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE (count_no),
  FOREIGN KEY (warehouse_id) REFERENCES warehouses(id) ON DELETE RESTRICT,
  FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX stock_counts_warehouse_id_i0 ON stock_counts (warehouse_id);

CREATE INDEX stock_counts_approved_by_i1 ON stock_counts (approved_by);

CREATE INDEX stock_counts_created_by_i2 ON stock_counts (created_by);

CREATE TABLE stock_count_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  stock_count_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  batch_id BIGINT UNSIGNED NOT NULL,
  system_qty DECIMAL(12,3) NOT NULL DEFAULT 0,
  counted_qty DECIMAL(12,3) NOT NULL DEFAULT 0,
  reason VARCHAR(255) NULL,
  FOREIGN KEY (stock_count_id) REFERENCES stock_counts(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
  FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX stock_count_items_stock_count_id_i0 ON stock_count_items (stock_count_id);

CREATE INDEX stock_count_items_product_id_i1 ON stock_count_items (product_id);

CREATE INDEX stock_count_items_batch_id_i2 ON stock_count_items (batch_id);

CREATE TABLE stock_adjustments (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  adjustment_no VARCHAR(30) NOT NULL,
  adjustment_date DATE NOT NULL,
  warehouse_id BIGINT UNSIGNED NOT NULL,
  reason VARCHAR(40) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'draft',
  approved_by BIGINT UNSIGNED NULL,
  journal_entry_id BIGINT UNSIGNED NULL,
  notes TEXT NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE (adjustment_no),
  FOREIGN KEY (warehouse_id) REFERENCES warehouses(id) ON DELETE RESTRICT,
  FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX stock_adjustments_warehouse_id_i0 ON stock_adjustments (warehouse_id);

CREATE INDEX stock_adjustments_approved_by_i1 ON stock_adjustments (approved_by);

CREATE INDEX stock_adjustments_journal_entry_id_i2 ON stock_adjustments (journal_entry_id);

CREATE INDEX stock_adjustments_created_by_i3 ON stock_adjustments (created_by);

CREATE TABLE stock_adjustment_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  stock_adjustment_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  batch_id BIGINT UNSIGNED NOT NULL,
  quantity DECIMAL(12,3) NOT NULL DEFAULT 0,
  unit_cost DECIMAL(15,4) NOT NULL DEFAULT 0,
  FOREIGN KEY (stock_adjustment_id) REFERENCES stock_adjustments(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
  FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX stock_adjustment_items_stock_adjustment_id_i0 ON stock_adjustment_items (stock_adjustment_id);

CREATE INDEX stock_adjustment_items_product_id_i1 ON stock_adjustment_items (product_id);

CREATE INDEX stock_adjustment_items_batch_id_i2 ON stock_adjustment_items (batch_id);

CREATE TABLE suppliers (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(30) NOT NULL,
  name VARCHAR(150) NOT NULL,
  phone VARCHAR(30) NULL,
  address TEXT NULL,
  city_id BIGINT UNSIGNED NULL,
  account_id BIGINT UNSIGNED NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  currency VARCHAR(3) NOT NULL DEFAULT 'AFN',
  UNIQUE (code),
  FOREIGN KEY (city_id) REFERENCES cities(id) ON DELETE SET NULL,
  FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX suppliers_city_id_i0 ON suppliers (city_id);

CREATE INDEX suppliers_account_id_i1 ON suppliers (account_id);

CREATE INDEX suppliers_created_by_i2 ON suppliers (created_by);

CREATE TABLE supplier_docs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  supplier_id BIGINT UNSIGNED NOT NULL,
  doc_date DATE NOT NULL,
  doc_no VARCHAR(60) NOT NULL,
  doc_type VARCHAR(30) NOT NULL,
  particulars VARCHAR(500) NULL,
  cartons DECIMAL(12,2) NULL,
  qty DECIMAL(12,3) NOT NULL DEFAULT 0,
  currency VARCHAR(3) NOT NULL DEFAULT 'PKR',
  debit_fc DECIMAL(15,2) NOT NULL DEFAULT 0,
  credit_fc DECIMAL(15,2) NOT NULL DEFAULT 0,
  balance_fc DECIMAL(15,2) NOT NULL DEFAULT 0,
  source VARCHAR(20) NOT NULL DEFAULT 'live',
  import_batch_id BIGINT UNSIGNED NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE (supplier_id, doc_no),
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE RESTRICT,
  FOREIGN KEY (import_batch_id) REFERENCES import_batches(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX supplier_docs_supplier_id_i0 ON supplier_docs (supplier_id);

CREATE INDEX supplier_docs_import_batch_id_i1 ON supplier_docs (import_batch_id);

CREATE INDEX supplier_docs_source_i2 ON supplier_docs (source);

CREATE INDEX supplier_docs_created_by_i3 ON supplier_docs (created_by);

CREATE INDEX supplier_docs_supplier_id_doc_date_i4 ON supplier_docs (supplier_id, doc_date);

CREATE TABLE supplier_doc_lines (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  supplier_doc_id BIGINT UNSIGNED NOT NULL,
  kind VARCHAR(10) NOT NULL DEFAULT 'item',
  product_id BIGINT UNSIGNED NULL,
  name VARCHAR(300) NOT NULL,
  pcs_per_carton INTEGER NULL,
  cartons DECIMAL(12,2) NULL,
  qty DECIMAL(12,3) NOT NULL DEFAULT 0,
  rate_fc DECIMAL(15,4) NOT NULL DEFAULT 0,
  amount_fc DECIMAL(15,2) NOT NULL DEFAULT 0,
  FOREIGN KEY (supplier_doc_id) REFERENCES supplier_docs(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX supplier_doc_lines_supplier_doc_id_i0 ON supplier_doc_lines (supplier_doc_id);

CREATE INDEX supplier_doc_lines_product_id_i1 ON supplier_doc_lines (product_id);

CREATE TABLE purchase_orders (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  po_no VARCHAR(30) NOT NULL,
  supplier_id BIGINT UNSIGNED NOT NULL,
  po_date DATE NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'draft',
  total DECIMAL(15,2) NOT NULL DEFAULT 0,
  notes TEXT NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE (po_no),
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE RESTRICT,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX purchase_orders_supplier_id_i0 ON purchase_orders (supplier_id);

CREATE INDEX purchase_orders_created_by_i1 ON purchase_orders (created_by);

CREATE TABLE purchase_order_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  purchase_order_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  quantity DECIMAL(12,3) NOT NULL DEFAULT 0,
  unit_price DECIMAL(15,4) NOT NULL DEFAULT 0,
  FOREIGN KEY (purchase_order_id) REFERENCES purchase_orders(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX purchase_order_items_purchase_order_id_i0 ON purchase_order_items (purchase_order_id);

CREATE INDEX purchase_order_items_product_id_i1 ON purchase_order_items (product_id);

CREATE TABLE purchase_invoices (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  internal_no VARCHAR(30) NOT NULL,
  supplier_invoice_no VARCHAR(60) NOT NULL,
  supplier_id BIGINT UNSIGNED NOT NULL,
  warehouse_id BIGINT UNSIGNED NOT NULL,
  invoice_date DATE NOT NULL,
  subtotal DECIMAL(15,2) NOT NULL DEFAULT 0,
  charges_total DECIMAL(15,2) NOT NULL DEFAULT 0,
  discount DECIMAL(15,2) NOT NULL DEFAULT 0,
  total DECIMAL(15,2) NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'draft',
  journal_entry_id BIGINT UNSIGNED NULL,
  purchase_order_id BIGINT UNSIGNED NULL,
  notes TEXT NULL,
  source VARCHAR(20) NOT NULL DEFAULT 'live',
  import_batch_id BIGINT UNSIGNED NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE (internal_no),
  UNIQUE (supplier_id, supplier_invoice_no),
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE RESTRICT,
  FOREIGN KEY (warehouse_id) REFERENCES warehouses(id) ON DELETE RESTRICT,
  FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id) ON DELETE SET NULL,
  FOREIGN KEY (purchase_order_id) REFERENCES purchase_orders(id) ON DELETE SET NULL,
  FOREIGN KEY (import_batch_id) REFERENCES import_batches(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX purchase_invoices_supplier_id_i0 ON purchase_invoices (supplier_id);

CREATE INDEX purchase_invoices_warehouse_id_i1 ON purchase_invoices (warehouse_id);

CREATE INDEX purchase_invoices_journal_entry_id_i2 ON purchase_invoices (journal_entry_id);

CREATE INDEX purchase_invoices_purchase_order_id_i3 ON purchase_invoices (purchase_order_id);

CREATE INDEX purchase_invoices_import_batch_id_i4 ON purchase_invoices (import_batch_id);

CREATE INDEX purchase_invoices_source_i5 ON purchase_invoices (source);

CREATE INDEX purchase_invoices_created_by_i6 ON purchase_invoices (created_by);

CREATE TABLE purchase_invoice_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  purchase_invoice_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  batch_no VARCHAR(60) NOT NULL,
  mfg_date DATE NULL,
  expiry_date DATE NULL,
  quantity DECIMAL(12,3) NOT NULL DEFAULT 0,
  unit_price DECIMAL(15,4) NOT NULL DEFAULT 0,
  line_total DECIMAL(15,2) NOT NULL DEFAULT 0,
  landed_unit_cost DECIMAL(15,4) NOT NULL DEFAULT 0,
  FOREIGN KEY (purchase_invoice_id) REFERENCES purchase_invoices(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX purchase_invoice_items_purchase_invoice_id_i0 ON purchase_invoice_items (purchase_invoice_id);

CREATE INDEX purchase_invoice_items_product_id_i1 ON purchase_invoice_items (product_id);

CREATE TABLE purchase_charges (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  purchase_invoice_id BIGINT UNSIGNED NOT NULL,
  description VARCHAR(150) NOT NULL,
  amount DECIMAL(15,2) NOT NULL DEFAULT 0,
  FOREIGN KEY (purchase_invoice_id) REFERENCES purchase_invoices(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX purchase_charges_purchase_invoice_id_i0 ON purchase_charges (purchase_invoice_id);

CREATE TABLE purchase_returns (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  return_no VARCHAR(30) NOT NULL,
  supplier_id BIGINT UNSIGNED NOT NULL,
  purchase_invoice_id BIGINT UNSIGNED NULL,
  warehouse_id BIGINT UNSIGNED NOT NULL,
  return_date DATE NOT NULL,
  total DECIMAL(15,2) NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'draft',
  journal_entry_id BIGINT UNSIGNED NULL,
  reason TEXT NULL,
  source VARCHAR(20) NOT NULL DEFAULT 'live',
  import_batch_id BIGINT UNSIGNED NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE (return_no),
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE RESTRICT,
  FOREIGN KEY (purchase_invoice_id) REFERENCES purchase_invoices(id) ON DELETE SET NULL,
  FOREIGN KEY (warehouse_id) REFERENCES warehouses(id) ON DELETE RESTRICT,
  FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id) ON DELETE SET NULL,
  FOREIGN KEY (import_batch_id) REFERENCES import_batches(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX purchase_returns_supplier_id_i0 ON purchase_returns (supplier_id);

CREATE INDEX purchase_returns_purchase_invoice_id_i1 ON purchase_returns (purchase_invoice_id);

CREATE INDEX purchase_returns_warehouse_id_i2 ON purchase_returns (warehouse_id);

CREATE INDEX purchase_returns_journal_entry_id_i3 ON purchase_returns (journal_entry_id);

CREATE INDEX purchase_returns_import_batch_id_i4 ON purchase_returns (import_batch_id);

CREATE INDEX purchase_returns_source_i5 ON purchase_returns (source);

CREATE INDEX purchase_returns_created_by_i6 ON purchase_returns (created_by);

CREATE TABLE purchase_return_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  purchase_return_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  batch_id BIGINT UNSIGNED NOT NULL,
  quantity DECIMAL(12,3) NOT NULL DEFAULT 0,
  unit_cost DECIMAL(15,4) NOT NULL DEFAULT 0,
  line_total DECIMAL(15,2) NOT NULL DEFAULT 0,
  FOREIGN KEY (purchase_return_id) REFERENCES purchase_returns(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
  FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX purchase_return_items_purchase_return_id_i0 ON purchase_return_items (purchase_return_id);

CREATE INDEX purchase_return_items_product_id_i1 ON purchase_return_items (product_id);

CREATE INDEX purchase_return_items_batch_id_i2 ON purchase_return_items (batch_id);

CREATE TABLE campaigns (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  channel VARCHAR(50) NULL,
  start_date DATE NULL,
  end_date DATE NULL,
  budget DECIMAL(15,2) NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NULL,
  updated_at DATETIME NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE customers (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(30) NOT NULL,
  name VARCHAR(150) NOT NULL,
  phone VARCHAR(30) NULL,
  address TEXT NULL,
  city_id BIGINT UNSIGNED NULL,
  customer_type VARCHAR(20) NOT NULL DEFAULT 'cash',
  credit_limit DECIMAL(15,2) NOT NULL DEFAULT 0,
  notes TEXT NULL,
  distributor_id BIGINT UNSIGNED NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  source VARCHAR(20) NOT NULL DEFAULT 'live',
  import_batch_id BIGINT UNSIGNED NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE (code),
  FOREIGN KEY (city_id) REFERENCES cities(id) ON DELETE SET NULL,
  FOREIGN KEY (distributor_id) REFERENCES distributors(id) ON DELETE SET NULL,
  FOREIGN KEY (import_batch_id) REFERENCES import_batches(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX customers_city_id_i0 ON customers (city_id);

CREATE INDEX customers_distributor_id_i1 ON customers (distributor_id);

CREATE INDEX customers_import_batch_id_i2 ON customers (import_batch_id);

CREATE INDEX customers_source_i3 ON customers (source);

CREATE INDEX customers_created_by_i4 ON customers (created_by);

CREATE INDEX customers_phone_i5 ON customers (phone);

CREATE TABLE sales_invoices (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  invoice_no VARCHAR(30) NOT NULL,
  invoice_date DATE NOT NULL,
  customer_id BIGINT UNSIGNED NULL,
  customer_name VARCHAR(150) NULL,
  customer_phone VARCHAR(30) NULL,
  warehouse_id BIGINT UNSIGNED NOT NULL,
  salesperson_id BIGINT UNSIGNED NULL,
  campaign_id BIGINT UNSIGNED NULL,
  sale_channel VARCHAR(20) NOT NULL DEFAULT 'retail',
  subtotal DECIMAL(15,2) NOT NULL DEFAULT 0,
  discount DECIMAL(15,2) NOT NULL DEFAULT 0,
  delivery_charges DECIMAL(15,2) NOT NULL DEFAULT 0,
  total DECIMAL(15,2) NOT NULL DEFAULT 0,
  cost_total DECIMAL(15,2) NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'draft',
  journal_entry_id BIGINT UNSIGNED NULL,
  notes TEXT NULL,
  source VARCHAR(20) NOT NULL DEFAULT 'live',
  import_batch_id BIGINT UNSIGNED NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE (invoice_no),
  FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL,
  FOREIGN KEY (warehouse_id) REFERENCES warehouses(id) ON DELETE RESTRICT,
  FOREIGN KEY (salesperson_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE SET NULL,
  FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id) ON DELETE SET NULL,
  FOREIGN KEY (import_batch_id) REFERENCES import_batches(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX sales_invoices_customer_id_i0 ON sales_invoices (customer_id);

CREATE INDEX sales_invoices_warehouse_id_i1 ON sales_invoices (warehouse_id);

CREATE INDEX sales_invoices_salesperson_id_i2 ON sales_invoices (salesperson_id);

CREATE INDEX sales_invoices_campaign_id_i3 ON sales_invoices (campaign_id);

CREATE INDEX sales_invoices_journal_entry_id_i4 ON sales_invoices (journal_entry_id);

CREATE INDEX sales_invoices_import_batch_id_i5 ON sales_invoices (import_batch_id);

CREATE INDEX sales_invoices_source_i6 ON sales_invoices (source);

CREATE INDEX sales_invoices_created_by_i7 ON sales_invoices (created_by);

CREATE INDEX sales_invoices_invoice_date_i8 ON sales_invoices (invoice_date);

CREATE TABLE sales_invoice_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  sales_invoice_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  batch_id BIGINT UNSIGNED NULL,
  quantity DECIMAL(12,3) NOT NULL DEFAULT 0,
  list_price DECIMAL(15,2) NOT NULL DEFAULT 0,
  unit_price DECIMAL(15,2) NOT NULL DEFAULT 0,
  discount DECIMAL(15,2) NOT NULL DEFAULT 0,
  line_total DECIMAL(15,2) NOT NULL DEFAULT 0,
  unit_cost DECIMAL(15,4) NOT NULL DEFAULT 0,
  price_override_by BIGINT UNSIGNED NULL,
  FOREIGN KEY (sales_invoice_id) REFERENCES sales_invoices(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
  FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE SET NULL,
  FOREIGN KEY (price_override_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX sales_invoice_items_sales_invoice_id_i0 ON sales_invoice_items (sales_invoice_id);

CREATE INDEX sales_invoice_items_product_id_i1 ON sales_invoice_items (product_id);

CREATE INDEX sales_invoice_items_batch_id_i2 ON sales_invoice_items (batch_id);

CREATE INDEX sales_invoice_items_price_override_by_i3 ON sales_invoice_items (price_override_by);

CREATE TABLE sales_returns (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  return_no VARCHAR(30) NOT NULL,
  return_date DATE NOT NULL,
  sales_invoice_id BIGINT UNSIGNED NULL,
  customer_id BIGINT UNSIGNED NULL,
  warehouse_id BIGINT UNSIGNED NOT NULL,
  total DECIMAL(15,2) NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'draft',
  journal_entry_id BIGINT UNSIGNED NULL,
  reason TEXT NULL,
  source VARCHAR(20) NOT NULL DEFAULT 'live',
  import_batch_id BIGINT UNSIGNED NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE (return_no),
  FOREIGN KEY (sales_invoice_id) REFERENCES sales_invoices(id) ON DELETE SET NULL,
  FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL,
  FOREIGN KEY (warehouse_id) REFERENCES warehouses(id) ON DELETE RESTRICT,
  FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id) ON DELETE SET NULL,
  FOREIGN KEY (import_batch_id) REFERENCES import_batches(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX sales_returns_sales_invoice_id_i0 ON sales_returns (sales_invoice_id);

CREATE INDEX sales_returns_customer_id_i1 ON sales_returns (customer_id);

CREATE INDEX sales_returns_warehouse_id_i2 ON sales_returns (warehouse_id);

CREATE INDEX sales_returns_journal_entry_id_i3 ON sales_returns (journal_entry_id);

CREATE INDEX sales_returns_import_batch_id_i4 ON sales_returns (import_batch_id);

CREATE INDEX sales_returns_source_i5 ON sales_returns (source);

CREATE INDEX sales_returns_created_by_i6 ON sales_returns (created_by);

CREATE TABLE sales_return_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  sales_return_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  batch_id BIGINT UNSIGNED NOT NULL,
  quantity DECIMAL(12,3) NOT NULL DEFAULT 0,
  unit_price DECIMAL(15,2) NOT NULL DEFAULT 0,
  unit_cost DECIMAL(15,4) NOT NULL DEFAULT 0,
  condition_status VARCHAR(20) NOT NULL DEFAULT 'saleable',
  line_total DECIMAL(15,2) NOT NULL DEFAULT 0,
  FOREIGN KEY (sales_return_id) REFERENCES sales_returns(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
  FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX sales_return_items_sales_return_id_i0 ON sales_return_items (sales_return_id);

CREATE INDEX sales_return_items_product_id_i1 ON sales_return_items (product_id);

CREATE INDEX sales_return_items_batch_id_i2 ON sales_return_items (batch_id);

CREATE TABLE distributors (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(30) NOT NULL,
  name VARCHAR(120) NOT NULL,
  business_name VARCHAR(150) NULL,
  province_id BIGINT UNSIGNED NULL,
  city_id BIGINT UNSIGNED NULL,
  address TEXT NULL,
  phone VARCHAR(30) NULL,
  credit_limit DECIMAL(15,2) NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  account_id BIGINT UNSIGNED NULL,
  notes TEXT NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE (code),
  FOREIGN KEY (province_id) REFERENCES provinces(id) ON DELETE SET NULL,
  FOREIGN KEY (city_id) REFERENCES cities(id) ON DELETE SET NULL,
  FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX distributors_province_id_i0 ON distributors (province_id);

CREATE INDEX distributors_city_id_i1 ON distributors (city_id);

CREATE INDEX distributors_account_id_i2 ON distributors (account_id);

CREATE INDEX distributors_created_by_i3 ON distributors (created_by);

CREATE TABLE distributor_prices (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  distributor_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  price DECIMAL(15,2) NOT NULL DEFAULT 0,
  is_assigned TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE (distributor_id, product_id),
  FOREIGN KEY (distributor_id) REFERENCES distributors(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX distributor_prices_distributor_id_i0 ON distributor_prices (distributor_id);

CREATE INDEX distributor_prices_product_id_i1 ON distributor_prices (product_id);

CREATE TABLE distributor_orders (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_no VARCHAR(30) NOT NULL,
  distributor_id BIGINT UNSIGNED NOT NULL,
  order_date DATE NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'submitted',
  total DECIMAL(15,2) NOT NULL DEFAULT 0,
  notes TEXT NULL,
  dispatch_id BIGINT UNSIGNED NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE (order_no),
  FOREIGN KEY (distributor_id) REFERENCES distributors(id) ON DELETE RESTRICT,
  FOREIGN KEY (dispatch_id) REFERENCES dispatches(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX distributor_orders_distributor_id_i0 ON distributor_orders (distributor_id);

CREATE INDEX distributor_orders_dispatch_id_i1 ON distributor_orders (dispatch_id);

CREATE INDEX distributor_orders_created_by_i2 ON distributor_orders (created_by);

CREATE TABLE distributor_order_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  distributor_order_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  quantity DECIMAL(12,3) NOT NULL DEFAULT 0,
  unit_price DECIMAL(15,2) NOT NULL DEFAULT 0,
  FOREIGN KEY (distributor_order_id) REFERENCES distributor_orders(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX distributor_order_items_distributor_order_id_i0 ON distributor_order_items (distributor_order_id);

CREATE INDEX distributor_order_items_product_id_i1 ON distributor_order_items (product_id);

CREATE TABLE dispatches (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  dispatch_no VARCHAR(30) NOT NULL,
  distributor_id BIGINT UNSIGNED NOT NULL,
  from_warehouse_id BIGINT UNSIGNED NOT NULL,
  to_warehouse_id BIGINT UNSIGNED NOT NULL,
  dispatch_date DATE NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'draft',
  total DECIMAL(15,2) NOT NULL DEFAULT 0,
  cost_total DECIMAL(15,2) NOT NULL DEFAULT 0,
  received_at DATETIME NULL,
  received_by BIGINT UNSIGNED NULL,
  journal_entry_id BIGINT UNSIGNED NULL,
  notes TEXT NULL,
  source VARCHAR(20) NOT NULL DEFAULT 'live',
  import_batch_id BIGINT UNSIGNED NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE (dispatch_no),
  FOREIGN KEY (distributor_id) REFERENCES distributors(id) ON DELETE RESTRICT,
  FOREIGN KEY (from_warehouse_id) REFERENCES warehouses(id) ON DELETE RESTRICT,
  FOREIGN KEY (to_warehouse_id) REFERENCES warehouses(id) ON DELETE RESTRICT,
  FOREIGN KEY (received_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id) ON DELETE SET NULL,
  FOREIGN KEY (import_batch_id) REFERENCES import_batches(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX dispatches_distributor_id_i0 ON dispatches (distributor_id);

CREATE INDEX dispatches_from_warehouse_id_i1 ON dispatches (from_warehouse_id);

CREATE INDEX dispatches_to_warehouse_id_i2 ON dispatches (to_warehouse_id);

CREATE INDEX dispatches_received_by_i3 ON dispatches (received_by);

CREATE INDEX dispatches_journal_entry_id_i4 ON dispatches (journal_entry_id);

CREATE INDEX dispatches_import_batch_id_i5 ON dispatches (import_batch_id);

CREATE INDEX dispatches_source_i6 ON dispatches (source);

CREATE INDEX dispatches_created_by_i7 ON dispatches (created_by);

CREATE TABLE dispatch_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  dispatch_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  batch_id BIGINT UNSIGNED NULL,
  quantity DECIMAL(12,3) NOT NULL DEFAULT 0,
  unit_price DECIMAL(15,2) NOT NULL DEFAULT 0,
  line_total DECIMAL(15,2) NOT NULL DEFAULT 0,
  unit_cost DECIMAL(15,4) NOT NULL DEFAULT 0,
  FOREIGN KEY (dispatch_id) REFERENCES dispatches(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
  FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX dispatch_items_dispatch_id_i0 ON dispatch_items (dispatch_id);

CREATE INDEX dispatch_items_product_id_i1 ON dispatch_items (product_id);

CREATE INDEX dispatch_items_batch_id_i2 ON dispatch_items (batch_id);

CREATE TABLE distributor_sales (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  distributor_id BIGINT UNSIGNED NOT NULL,
  sale_no VARCHAR(30) NOT NULL,
  sale_date DATE NOT NULL,
  customer_id BIGINT UNSIGNED NULL,
  customer_name VARCHAR(150) NULL,
  total DECIMAL(15,2) NOT NULL DEFAULT 0,
  paid DECIMAL(15,2) NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'confirmed',
  notes TEXT NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE (distributor_id, sale_no),
  FOREIGN KEY (distributor_id) REFERENCES distributors(id) ON DELETE RESTRICT,
  FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX distributor_sales_distributor_id_i0 ON distributor_sales (distributor_id);

CREATE INDEX distributor_sales_customer_id_i1 ON distributor_sales (customer_id);

CREATE INDEX distributor_sales_created_by_i2 ON distributor_sales (created_by);

CREATE TABLE distributor_sale_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  distributor_sale_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  batch_id BIGINT UNSIGNED NULL,
  quantity DECIMAL(12,3) NOT NULL DEFAULT 0,
  unit_price DECIMAL(15,2) NOT NULL DEFAULT 0,
  line_total DECIMAL(15,2) NOT NULL DEFAULT 0,
  FOREIGN KEY (distributor_sale_id) REFERENCES distributor_sales(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
  FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX distributor_sale_items_distributor_sale_id_i0 ON distributor_sale_items (distributor_sale_id);

CREATE INDEX distributor_sale_items_product_id_i1 ON distributor_sale_items (product_id);

CREATE INDEX distributor_sale_items_batch_id_i2 ON distributor_sale_items (batch_id);

CREATE TABLE distributor_customer_payments (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  distributor_id BIGINT UNSIGNED NOT NULL,
  customer_id BIGINT UNSIGNED NOT NULL,
  payment_date DATE NOT NULL,
  amount DECIMAL(15,2) NOT NULL DEFAULT 0,
  method VARCHAR(30) NOT NULL,
  reference VARCHAR(100) NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  FOREIGN KEY (distributor_id) REFERENCES distributors(id) ON DELETE RESTRICT,
  FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE RESTRICT,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX distributor_customer_payments_distributor_id_i0 ON distributor_customer_payments (distributor_id);

CREATE INDEX distributor_customer_payments_customer_id_i1 ON distributor_customer_payments (customer_id);

CREATE INDEX distributor_customer_payments_created_by_i2 ON distributor_customer_payments (created_by);

CREATE TABLE accounts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(20) NOT NULL,
  name VARCHAR(150) NOT NULL,
  type VARCHAR(20) NOT NULL,
  parent_id BIGINT UNSIGNED NULL,
  is_group TINYINT(1) NOT NULL DEFAULT 0,
  is_system TINYINT(1) NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  party_type VARCHAR(20) NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE (code),
  FOREIGN KEY (parent_id) REFERENCES accounts(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX accounts_parent_id_i0 ON accounts (parent_id);

CREATE TABLE fiscal_years (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(30) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  valuation_method VARCHAR(20) NOT NULL DEFAULT 'batch_fifo',
  is_closed TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE journal_entries (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  entry_no VARCHAR(30) NOT NULL,
  entry_date DATE NOT NULL,
  memo VARCHAR(255) NOT NULL,
  source_type VARCHAR(60) NOT NULL,
  source_id BIGINT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'posted',
  reverses_id BIGINT UNSIGNED NULL,
  reversed_by_id BIGINT UNSIGNED NULL,
  reason VARCHAR(255) NULL,
  source VARCHAR(20) NOT NULL DEFAULT 'live',
  import_batch_id BIGINT UNSIGNED NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE (entry_no),
  FOREIGN KEY (reverses_id) REFERENCES journal_entries(id) ON DELETE SET NULL,
  FOREIGN KEY (reversed_by_id) REFERENCES journal_entries(id) ON DELETE SET NULL,
  FOREIGN KEY (import_batch_id) REFERENCES import_batches(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX journal_entries_reverses_id_i0 ON journal_entries (reverses_id);

CREATE INDEX journal_entries_reversed_by_id_i1 ON journal_entries (reversed_by_id);

CREATE INDEX journal_entries_import_batch_id_i2 ON journal_entries (import_batch_id);

CREATE INDEX journal_entries_source_i3 ON journal_entries (source);

CREATE INDEX journal_entries_created_by_i4 ON journal_entries (created_by);

CREATE INDEX journal_entries_entry_date_i5 ON journal_entries (entry_date);

CREATE INDEX journal_entries_source_type_source_id_i6 ON journal_entries (source_type, source_id);

CREATE TABLE journal_lines (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  journal_entry_id BIGINT UNSIGNED NOT NULL,
  account_id BIGINT UNSIGNED NOT NULL,
  debit DECIMAL(15,2) NOT NULL DEFAULT 0,
  credit DECIMAL(15,2) NOT NULL DEFAULT 0,
  party_type VARCHAR(20) NULL,
  party_id BIGINT NULL,
  description VARCHAR(255) NULL,
  fc_currency VARCHAR(3) NULL,
  fc_debit DECIMAL(15,2) NOT NULL DEFAULT 0,
  fc_credit DECIMAL(15,2) NOT NULL DEFAULT 0,
  fx_rate DECIMAL(18,8) NULL,
  FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id) ON DELETE CASCADE,
  FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX journal_lines_journal_entry_id_i0 ON journal_lines (journal_entry_id);

CREATE INDEX journal_lines_account_id_i1 ON journal_lines (account_id);

CREATE INDEX journal_lines_account_id_i2 ON journal_lines (account_id);

CREATE INDEX journal_lines_party_type_party_id_i3 ON journal_lines (party_type, party_id);

CREATE TABLE bank_accounts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  bank_name VARCHAR(120) NULL,
  account_number VARCHAR(60) NULL,
  account_id BIGINT UNSIGNED NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX bank_accounts_account_id_i0 ON bank_accounts (account_id);

CREATE TABLE payments (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  voucher_no VARCHAR(30) NOT NULL,
  payment_date DATE NOT NULL,
  direction VARCHAR(10) NOT NULL,
  party_type VARCHAR(20) NOT NULL,
  party_id BIGINT NULL,
  amount DECIMAL(15,2) NOT NULL DEFAULT 0,
  method VARCHAR(20) NOT NULL,
  bank_account_id BIGINT UNSIGNED NULL,
  reference VARCHAR(100) NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'posted',
  journal_entry_id BIGINT UNSIGNED NULL,
  notes TEXT NULL,
  source VARCHAR(20) NOT NULL DEFAULT 'live',
  import_batch_id BIGINT UNSIGNED NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  currency VARCHAR(3) NOT NULL DEFAULT 'AFN',
  amount_fc DECIMAL(15,2) NOT NULL DEFAULT 0,
  fx_rate DECIMAL(18,8) NULL,
  channel VARCHAR(20) NULL,
  fee DECIMAL(15,2) NOT NULL DEFAULT 0,
  UNIQUE (voucher_no),
  FOREIGN KEY (bank_account_id) REFERENCES bank_accounts(id) ON DELETE SET NULL,
  FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id) ON DELETE SET NULL,
  FOREIGN KEY (import_batch_id) REFERENCES import_batches(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX payments_bank_account_id_i0 ON payments (bank_account_id);

CREATE INDEX payments_journal_entry_id_i1 ON payments (journal_entry_id);

CREATE INDEX payments_import_batch_id_i2 ON payments (import_batch_id);

CREATE INDEX payments_source_i3 ON payments (source);

CREATE INDEX payments_created_by_i4 ON payments (created_by);

CREATE INDEX payments_party_type_party_id_i5 ON payments (party_type, party_id);

CREATE TABLE exchange_rates (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  rate_date DATE NOT NULL,
  from_currency VARCHAR(3) NOT NULL,
  to_currency VARCHAR(3) NOT NULL,
  rate DECIMAL(18,8) NOT NULL,
  source VARCHAR(60) NULL,
  note VARCHAR(255) NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE (rate_date, from_currency, to_currency),
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX exchange_rates_created_by_i0 ON exchange_rates (created_by);

CREATE TABLE payment_allocations (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  payment_id BIGINT UNSIGNED NOT NULL,
  document_type VARCHAR(40) NOT NULL,
  document_id BIGINT NOT NULL,
  amount DECIMAL(15,2) NOT NULL DEFAULT 0,
  FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX payment_allocations_payment_id_i0 ON payment_allocations (payment_id);

CREATE TABLE opening_balances (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  as_of_date DATE NOT NULL,
  account_id BIGINT UNSIGNED NOT NULL,
  party_type VARCHAR(20) NULL,
  party_id BIGINT NULL,
  debit DECIMAL(15,2) NOT NULL DEFAULT 0,
  credit DECIMAL(15,2) NOT NULL DEFAULT 0,
  journal_entry_id BIGINT UNSIGNED NULL,
  notes TEXT NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE RESTRICT,
  FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX opening_balances_account_id_i0 ON opening_balances (account_id);

CREATE INDEX opening_balances_journal_entry_id_i1 ON opening_balances (journal_entry_id);

CREATE INDEX opening_balances_created_by_i2 ON opening_balances (created_by);

CREATE TABLE expense_categories (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  name_ur VARCHAR(100) NULL,
  account_id BIGINT UNSIGNED NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE (name),
  FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX expense_categories_account_id_i0 ON expense_categories (account_id);

CREATE TABLE expenses (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  voucher_no VARCHAR(30) NOT NULL,
  expense_date DATE NOT NULL,
  category_id BIGINT UNSIGNED NOT NULL,
  description VARCHAR(255) NOT NULL,
  amount DECIMAL(15,2) NOT NULL DEFAULT 0,
  method VARCHAR(20) NOT NULL,
  bank_account_id BIGINT UNSIGNED NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'posted',
  journal_entry_id BIGINT UNSIGNED NULL,
  source VARCHAR(20) NOT NULL DEFAULT 'live',
  import_batch_id BIGINT UNSIGNED NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  UNIQUE (voucher_no),
  FOREIGN KEY (category_id) REFERENCES expense_categories(id) ON DELETE RESTRICT,
  FOREIGN KEY (bank_account_id) REFERENCES bank_accounts(id) ON DELETE SET NULL,
  FOREIGN KEY (journal_entry_id) REFERENCES journal_entries(id) ON DELETE SET NULL,
  FOREIGN KEY (import_batch_id) REFERENCES import_batches(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX expenses_category_id_i0 ON expenses (category_id);

CREATE INDEX expenses_bank_account_id_i1 ON expenses (bank_account_id);

CREATE INDEX expenses_journal_entry_id_i2 ON expenses (journal_entry_id);

CREATE INDEX expenses_import_batch_id_i3 ON expenses (import_batch_id);

CREATE INDEX expenses_source_i4 ON expenses (source);

CREATE INDEX expenses_created_by_i5 ON expenses (created_by);

CREATE INDEX expenses_expense_date_i6 ON expenses (expense_date);

CREATE TABLE inquiries (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  phone VARCHAR(30) NOT NULL,
  city VARCHAR(80) NULL,
  message TEXT NULL,
  items LONGTEXT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'new',
  created_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE notifications (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NULL,
  type VARCHAR(50) NOT NULL,
  title VARCHAR(200) NOT NULL,
  body TEXT NULL,
  link VARCHAR(255) NULL,
  read_at DATETIME NULL,
  created_at DATETIME NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX notifications_user_id_i0 ON notifications (user_id);

CREATE INDEX notifications_user_id_read_at_i1 ON notifications (user_id, read_at);

CREATE TABLE attachments (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  attachable_type VARCHAR(60) NOT NULL,
  attachable_id BIGINT NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  stored_path VARCHAR(255) NOT NULL,
  mime VARCHAR(100) NOT NULL,
  size_bytes BIGINT NOT NULL DEFAULT 0,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX attachments_created_by_i0 ON attachments (created_by);

CREATE INDEX attachments_attachable_type_attachable_id_i1 ON attachments (attachable_type, attachable_id);

CREATE TABLE backups_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  file_name VARCHAR(255) NOT NULL,
  size_bytes BIGINT NOT NULL DEFAULT 0,
  kind VARCHAR(20) NOT NULL,
  status VARCHAR(20) NOT NULL,
  message TEXT NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NULL,
  updated_at DATETIME NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX backups_log_created_by_i0 ON backups_log (created_by);

SET FOREIGN_KEY_CHECKS = 1;
