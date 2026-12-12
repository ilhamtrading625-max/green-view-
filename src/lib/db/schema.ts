// Complete database schema for Green View Trading Ltd (Biocos distribution).
// Single source of truth: `npm run schema` writes database/schema.sql for MySQL.
import { t, type Table } from './schema-builder.ts';

export const SCHEMA_VERSION = 4;

export const tables: Table[] = [
  // ───────── Users, access, logs ─────────
  t('users', (x) => x.id().str('name', 120).str('email', 150, { nullable: true }).str('phone', 30, { nullable: true })
    .str('password_hash', 255).str('user_type', 20, { def: 'employee' }) // owner | employee | distributor
    .fk('distributor_id', 'distributors', { nullable: true })
    .str('status', 20, { def: 'active' }).str('locale', 5, { def: 'en' })
    .dateTime('last_login_at', { nullable: true }).dateTime('password_changed_at', { nullable: true })
    .audit().unique('email').unique('phone')),
  t('sessions', (x) => x.id().str('token_hash', 64).fk('user_id', 'users', { onDelete: 'CASCADE' })
    .str('kind', 10, { def: 'web' }) // web | api
    .str('ip_address', 45, { nullable: true }).str('user_agent', 255, { nullable: true })
    .dateTime('created_at').dateTime('last_seen_at').dateTime('expires_at').unique('token_hash')),
  t('roles', (x) => x.id().str('name', 80).str('description', 255, { nullable: true }).bool('is_system').timestamps().unique('name')),
  t('permissions', (x) => x.id().str('name', 100).str('module', 50).str('action', 50).str('label', 150).bool('is_sensitive').unique('name')),
  t('role_permissions', (x) => x.id().fk('role_id', 'roles', { onDelete: 'CASCADE' }).fk('permission_id', 'permissions', { onDelete: 'CASCADE' }).unique('role_id', 'permission_id')),
  t('user_roles', (x) => x.id().fk('user_id', 'users', { onDelete: 'CASCADE' }).fk('role_id', 'roles', { onDelete: 'CASCADE' }).unique('user_id', 'role_id')),
  t('user_permissions', (x) => x.id().fk('user_id', 'users', { onDelete: 'CASCADE' }).fk('permission_id', 'permissions', { onDelete: 'CASCADE' })
    .str('effect', 10).unique('user_id', 'permission_id')), // allow | deny
  t('login_logs', (x) => x.id().fk('user_id', 'users', { nullable: true }).str('login', 150).str('ip_address', 45)
    .str('user_agent', 255, { nullable: true }).bool('success').str('reason', 40, { nullable: true }).dateTime('created_at')
    .index('login', 'created_at').index('ip_address', 'created_at')),
  t('activity_log', (x) => x.id().fk('user_id', 'users', { nullable: true }).str('action', 80)
    .str('subject_type', 80, { nullable: true }).bigint('subject_id', { nullable: true })
    .longText('old_values').longText('new_values').str('ip_address', 45, { nullable: true }).dateTime('created_at')
    .index('subject_type', 'subject_id').index('created_at')),

  // ───────── Settings & lookups ─────────
  t('settings', (x) => x.id().str('key_name', 100).text('value').dateTime('updated_at', { nullable: true }).unique('key_name')),
  t('provinces', (x) => x.id().str('name', 80).str('name_ur', 80, { nullable: true }).unique('name')),
  t('cities', (x) => x.id().fk('province_id', 'provinces').str('name', 80).unique('province_id', 'name')),
  t('number_sequences', (x) => x.id().str('doc_type', 40).str('prefix', 20).int('next_number', { def: 1 }).int('padding', { def: 5 }).unique('doc_type')),

  // ───────── Excel import staging ─────────
  t('import_batches', (x) => x.id().str('import_type', 40).str('status', 20, { def: 'uploaded' })
    .json('column_map').int('total_rows', { def: 0 }).int('ok_rows', { def: 0 }).int('error_rows', { def: 0 })
    .int('duplicate_rows', { def: 0 }).int('skipped_rows', { def: 0 }).dateTime('posted_at', { nullable: true }).audit()),
  t('import_files', (x) => x.id().fk('import_batch_id', 'import_batches', { onDelete: 'CASCADE' }).str('original_name', 255)
    .str('stored_path', 255).str('sha256', 64).bigint('size_bytes', { def: 0 }).dateTime('created_at')
    .blob('data', { nullable: true }).index('sha256')),
  t('import_rows', (x) => x.id().fk('import_batch_id', 'import_batches', { onDelete: 'CASCADE' }).str('sheet_name', 120, { nullable: true })
    .int('row_no').json('raw_values').json('mapped_values').str('row_hash', 64, { nullable: true })
    .str('status', 20, { def: 'pending' }).str('posted_type', 60, { nullable: true }).bigint('posted_id', { nullable: true })
    .index('import_batch_id', 'status').index('row_hash')),
  t('import_errors', (x) => x.id().fk('import_row_id', 'import_rows', { onDelete: 'CASCADE' }).str('field', 80, { nullable: true }).str('message', 255)),

  // ───────── Products ─────────
  t('product_categories', (x) => x.id().str('name', 100).fk('parent_id', 'product_categories', { nullable: true }).bool('is_active', 1).timestamps().unique('name')),
  t('products', (x) => x.id().str('sku', 50).str('name', 200).str('name_ur', 200, { nullable: true })
    .fk('category_id', 'product_categories', { nullable: true }).text('description').str('image_path', 255, { nullable: true })
    .str('unit', 20, { def: 'pcs' }).cost('purchase_price').money('retail_price').money('distributor_price')
    .qty('min_stock').bool('track_expiry', 1).str('status', 20, { def: 'active' })
    .bool('show_on_website', 1).bool('show_price_on_website', 0).str('slug', 220, { nullable: true })
    .audit().unique('sku').unique('slug')),
  t('product_barcodes', (x) => x.id().fk('product_id', 'products', { onDelete: 'CASCADE' }).str('barcode', 64)
    .str('format', 20, { def: 'CODE128' }).bool('is_primary', 1).timestamps().unique('barcode')),
  t('product_images', (x) => x.id().fk('product_id', 'products', { onDelete: 'CASCADE' }).str('mime', 40)
    .blob('data').int('size_bytes', { def: 0 }).str('sha256', 64).bool('is_primary', 1).audit().index('product_id', 'is_primary')),
  t('product_price_history', (x) => x.id().fk('product_id', 'products', { onDelete: 'CASCADE' }).str('price_type', 20) // purchase|retail|distributor
    .cost('old_price').cost('new_price').date('effective_from').text('reason').audit()),

  // ───────── Locations, batches, stock ─────────
  t('warehouses', (x) => x.id().str('code', 30).str('name', 120)
    .str('kind', 20, { def: 'main' }) // main | branch | distributor | transit | damaged | expired
    .fk('distributor_id', 'distributors', { nullable: true }).fk('city_id', 'cities', { nullable: true })
    .bool('is_sellable', 1).bool('is_active', 1).timestamps().unique('code')),
  t('batches', (x) => x.id().fk('product_id', 'products').str('batch_no', 60)
    .date('mfg_date', { nullable: true }).date('expiry_date', { nullable: true })
    .cost('unit_cost').fk('purchase_invoice_item_id', 'purchase_invoice_items', { nullable: true })
    .date('received_date').source().audit().unique('product_id', 'batch_no').index('expiry_date')),
  t('stock_balances', (x) => x.id().fk('product_id', 'products').fk('batch_id', 'batches').fk('warehouse_id', 'warehouses')
    .qty('quantity').dateTime('updated_at', { nullable: true }).unique('product_id', 'batch_id', 'warehouse_id')),
  t('stock_movements', (x) => x.id().date('movement_date').fk('product_id', 'products').fk('batch_id', 'batches')
    .fk('warehouse_id', 'warehouses').qty('quantity') // + in, − out
    .cost('unit_cost').str('movement_type', 40) // purchase, sale, dispatch_out, transit_in, ...
    .str('reference_type', 60).bigint('reference_id').str('notes', 255, { nullable: true })
    .fk('reverses_id', 'stock_movements', { nullable: true }).source().audit()
    .index('reference_type', 'reference_id').index('product_id', 'movement_date')),
  t('stock_transfers', (x) => x.id().str('transfer_no', 30).date('request_date')
    .fk('from_warehouse_id', 'warehouses').fk('to_warehouse_id', 'warehouses')
    .str('status', 20, { def: 'requested' }) // requested | dispatched | received | cancelled
    .dateTime('dispatched_at', { nullable: true }).fk('dispatched_by', 'users', { nullable: true })
    .dateTime('received_at', { nullable: true }).fk('received_by', 'users', { nullable: true })
    .text('notes').audit().unique('transfer_no')),
  t('stock_transfer_items', (x) => x.id().fk('stock_transfer_id', 'stock_transfers', { onDelete: 'CASCADE' })
    .fk('product_id', 'products').fk('batch_id', 'batches', { nullable: true }).qty('quantity').qty('received_quantity')),
  t('stock_counts', (x) => x.id().str('count_no', 30).date('count_date').fk('warehouse_id', 'warehouses')
    .str('status', 20, { def: 'draft' }).fk('approved_by', 'users', { nullable: true }).text('notes').audit().unique('count_no')),
  t('stock_count_items', (x) => x.id().fk('stock_count_id', 'stock_counts', { onDelete: 'CASCADE' })
    .fk('product_id', 'products').fk('batch_id', 'batches').qty('system_qty').qty('counted_qty').str('reason', 255, { nullable: true })),
  t('stock_adjustments', (x) => x.id().str('adjustment_no', 30).date('adjustment_date').fk('warehouse_id', 'warehouses')
    .str('reason', 40) // damaged | expired | count_difference | correction
    .str('status', 20, { def: 'draft' }).fk('approved_by', 'users', { nullable: true })
    .fk('journal_entry_id', 'journal_entries', { nullable: true }).text('notes').audit().unique('adjustment_no')),
  t('stock_adjustment_items', (x) => x.id().fk('stock_adjustment_id', 'stock_adjustments', { onDelete: 'CASCADE' })
    .fk('product_id', 'products').fk('batch_id', 'batches').qty('quantity').cost('unit_cost')),

  // ───────── Suppliers & purchasing ─────────
  t('suppliers', (x) => x.id().str('code', 30).str('name', 150).str('phone', 30, { nullable: true })
    .text('address').fk('city_id', 'cities', { nullable: true }).fk('account_id', 'accounts', { nullable: true })
    .bool('is_active', 1).audit().str('currency', 3, { def: 'AFN' }).unique('code')),
  // History copied from a supplier's own statement (documents as the supplier printed them, in its currency).
  t('supplier_docs', (x) => x.id().fk('supplier_id', 'suppliers').date('doc_date').str('doc_no', 60)
    .str('doc_type', 30) // invoice | receipt | credit_note | credit_adjustment
    .str('particulars', 500, { nullable: true }).decimal('cartons', 12, 2, { nullable: true }).qty('qty')
    .str('currency', 3, { def: 'PKR' }).money('debit_fc').money('credit_fc').money('balance_fc')
    .source().audit().unique('supplier_id', 'doc_no').index('supplier_id', 'doc_date')),
  t('supplier_doc_lines', (x) => x.id().fk('supplier_doc_id', 'supplier_docs', { onDelete: 'CASCADE' })
    .str('kind', 10, { def: 'item' }) // item | note
    .fk('product_id', 'products', { nullable: true }).str('name', 300).int('pcs_per_carton', { nullable: true })
    .decimal('cartons', 12, 2, { nullable: true }).qty('qty').cost('rate_fc').money('amount_fc')),
  t('purchase_orders', (x) => x.id().str('po_no', 30).fk('supplier_id', 'suppliers').date('po_date')
    .str('status', 20, { def: 'draft' }).money('total').text('notes').audit().unique('po_no')),
  t('purchase_order_items', (x) => x.id().fk('purchase_order_id', 'purchase_orders', { onDelete: 'CASCADE' })
    .fk('product_id', 'products').qty('quantity').cost('unit_price')),
  t('purchase_invoices', (x) => x.id().str('internal_no', 30).str('supplier_invoice_no', 60)
    .fk('supplier_id', 'suppliers').fk('warehouse_id', 'warehouses').date('invoice_date')
    .money('subtotal').money('charges_total').money('discount').money('total')
    .str('status', 20, { def: 'draft' }) // draft | confirmed | cancelled
    .fk('journal_entry_id', 'journal_entries', { nullable: true }).fk('purchase_order_id', 'purchase_orders', { nullable: true })
    .text('notes').source().audit().unique('internal_no').unique('supplier_id', 'supplier_invoice_no')),
  t('purchase_invoice_items', (x) => x.id().fk('purchase_invoice_id', 'purchase_invoices', { onDelete: 'CASCADE' })
    .fk('product_id', 'products').str('batch_no', 60).date('mfg_date', { nullable: true }).date('expiry_date', { nullable: true })
    .qty('quantity').cost('unit_price').money('line_total').cost('landed_unit_cost')),
  t('purchase_charges', (x) => x.id().fk('purchase_invoice_id', 'purchase_invoices', { onDelete: 'CASCADE' })
    .str('description', 150).money('amount')),
  t('purchase_returns', (x) => x.id().str('return_no', 30).fk('supplier_id', 'suppliers')
    .fk('purchase_invoice_id', 'purchase_invoices', { nullable: true }).fk('warehouse_id', 'warehouses').date('return_date')
    .money('total').str('status', 20, { def: 'draft' }).fk('journal_entry_id', 'journal_entries', { nullable: true })
    .text('reason').source().audit().unique('return_no')),
  t('purchase_return_items', (x) => x.id().fk('purchase_return_id', 'purchase_returns', { onDelete: 'CASCADE' })
    .fk('product_id', 'products').fk('batch_id', 'batches').qty('quantity').cost('unit_cost').money('line_total')),

  // ───────── Customers & direct sales ─────────
  t('campaigns', (x) => x.id().str('name', 150).str('channel', 50, { nullable: true })
    .date('start_date', { nullable: true }).date('end_date', { nullable: true }).money('budget').bool('is_active', 1).timestamps()),
  t('customers', (x) => x.id().str('code', 30).str('name', 150).str('phone', 30, { nullable: true })
    .text('address').fk('city_id', 'cities', { nullable: true }).str('customer_type', 20, { def: 'cash' }) // cash | credit
    .money('credit_limit').text('notes').fk('distributor_id', 'distributors', { nullable: true }) // null = head-office customer
    .bool('is_active', 1).source().audit().unique('code').index('phone')),
  t('sales_invoices', (x) => x.id().str('invoice_no', 30).date('invoice_date').fk('customer_id', 'customers', { nullable: true })
    .str('customer_name', 150, { nullable: true }).str('customer_phone', 30, { nullable: true })
    .fk('warehouse_id', 'warehouses').fk('salesperson_id', 'users', { nullable: true }).fk('campaign_id', 'campaigns', { nullable: true })
    .str('sale_channel', 20, { def: 'retail' }) // retail | distributor
    .money('subtotal').money('discount').money('delivery_charges').money('total').money('cost_total')
    .str('status', 20, { def: 'draft' }).fk('journal_entry_id', 'journal_entries', { nullable: true })
    .text('notes').source().audit().unique('invoice_no').index('invoice_date')),
  t('sales_invoice_items', (x) => x.id().fk('sales_invoice_id', 'sales_invoices', { onDelete: 'CASCADE' })
    .fk('product_id', 'products').fk('batch_id', 'batches', { nullable: true }).qty('quantity')
    .money('list_price').money('unit_price').money('discount').money('line_total').cost('unit_cost')
    .fk('price_override_by', 'users', { nullable: true })),
  t('sales_returns', (x) => x.id().str('return_no', 30).date('return_date').fk('sales_invoice_id', 'sales_invoices', { nullable: true })
    .fk('customer_id', 'customers', { nullable: true }).fk('warehouse_id', 'warehouses').money('total')
    .str('status', 20, { def: 'draft' }).fk('journal_entry_id', 'journal_entries', { nullable: true })
    .text('reason').source().audit().unique('return_no')),
  t('sales_return_items', (x) => x.id().fk('sales_return_id', 'sales_returns', { onDelete: 'CASCADE' })
    .fk('product_id', 'products').fk('batch_id', 'batches').qty('quantity').money('unit_price').cost('unit_cost')
    .str('condition_status', 20, { def: 'saleable' }) // saleable | damaged | expired
    .money('line_total')),

  // ───────── Distributors ─────────
  t('distributors', (x) => x.id().str('code', 30).str('name', 120).str('business_name', 150, { nullable: true })
    .fk('province_id', 'provinces', { nullable: true }).fk('city_id', 'cities', { nullable: true }).text('address')
    .str('phone', 30, { nullable: true }).money('credit_limit').str('status', 20, { def: 'active' })
    .fk('account_id', 'accounts', { nullable: true }).text('notes').audit().unique('code')),
  t('distributor_prices', (x) => x.id().fk('distributor_id', 'distributors', { onDelete: 'CASCADE' })
    .fk('product_id', 'products').money('price').bool('is_assigned', 1).timestamps().unique('distributor_id', 'product_id')),
  t('distributor_orders', (x) => x.id().str('order_no', 30).fk('distributor_id', 'distributors').date('order_date')
    .str('status', 20, { def: 'submitted' }) // submitted | approved | dispatched | rejected | cancelled
    .money('total').text('notes').fk('dispatch_id', 'dispatches', { nullable: true }).audit().unique('order_no')),
  t('distributor_order_items', (x) => x.id().fk('distributor_order_id', 'distributor_orders', { onDelete: 'CASCADE' })
    .fk('product_id', 'products').qty('quantity').money('unit_price')),
  t('dispatches', (x) => x.id().str('dispatch_no', 30).fk('distributor_id', 'distributors')
    .fk('from_warehouse_id', 'warehouses').fk('to_warehouse_id', 'warehouses').date('dispatch_date')
    .str('status', 20, { def: 'draft' }) // draft | dispatched | received | cancelled
    .money('total').money('cost_total').dateTime('received_at', { nullable: true }).fk('received_by', 'users', { nullable: true })
    .fk('journal_entry_id', 'journal_entries', { nullable: true }).text('notes').source().audit().unique('dispatch_no')),
  t('dispatch_items', (x) => x.id().fk('dispatch_id', 'dispatches', { onDelete: 'CASCADE' })
    .fk('product_id', 'products').fk('batch_id', 'batches', { nullable: true }).qty('quantity').money('unit_price')
    .money('line_total').cost('unit_cost')),
  t('distributor_sales', (x) => x.id().fk('distributor_id', 'distributors').str('sale_no', 30).date('sale_date')
    .fk('customer_id', 'customers', { nullable: true }).str('customer_name', 150, { nullable: true })
    .money('total').money('paid').str('status', 20, { def: 'confirmed' }).text('notes').audit()
    .unique('distributor_id', 'sale_no')),
  t('distributor_sale_items', (x) => x.id().fk('distributor_sale_id', 'distributor_sales', { onDelete: 'CASCADE' })
    .fk('product_id', 'products').fk('batch_id', 'batches', { nullable: true }).qty('quantity').money('unit_price').money('line_total')),
  t('distributor_customer_payments', (x) => x.id().fk('distributor_id', 'distributors').fk('customer_id', 'customers')
    .date('payment_date').money('amount').str('method', 30).str('reference', 100, { nullable: true }).audit()),

  // ───────── Accounting ─────────
  t('accounts', (x) => x.id().str('code', 20).str('name', 150)
    .str('type', 20) // asset | liability | equity | income | expense
    .fk('parent_id', 'accounts', { nullable: true }).bool('is_group').bool('is_system').bool('is_active', 1)
    .str('party_type', 20, { nullable: true }).timestamps().unique('code')),
  t('fiscal_years', (x) => x.id().str('name', 30).date('start_date').date('end_date')
    .str('valuation_method', 20, { def: 'batch_fifo' }).bool('is_closed').timestamps().unique('name')),
  t('journal_entries', (x) => x.id().str('entry_no', 30).date('entry_date').str('memo', 255)
    .str('source_type', 60).bigint('source_id', { nullable: true })
    .str('status', 20, { def: 'posted' }) // posted | reversed
    .fk('reverses_id', 'journal_entries', { nullable: true }).fk('reversed_by_id', 'journal_entries', { nullable: true })
    .str('reason', 255, { nullable: true }).source().audit().unique('entry_no').index('entry_date').index('source_type', 'source_id')),
  t('journal_lines', (x) => x.id().fk('journal_entry_id', 'journal_entries', { onDelete: 'CASCADE' })
    .fk('account_id', 'accounts').money('debit').money('credit')
    .str('party_type', 20, { nullable: true }) // customer | distributor | supplier
    .bigint('party_id', { nullable: true }).str('description', 255, { nullable: true })
    .str('fc_currency', 3, { nullable: true }).money('fc_debit').money('fc_credit').rate('fx_rate', { nullable: true })
    .index('account_id').index('party_type', 'party_id')),
  t('bank_accounts', (x) => x.id().str('name', 120).str('bank_name', 120, { nullable: true })
    .str('account_number', 60, { nullable: true }).fk('account_id', 'accounts').bool('is_active', 1).timestamps()),
  t('payments', (x) => x.id().str('voucher_no', 30).date('payment_date')
    .str('direction', 10) // in (receipt) | out (payment)
    .str('party_type', 20).bigint('party_id', { nullable: true }) // customer | distributor | supplier | other
    .money('amount').str('method', 20) // cash | bank | online | cheque
    .fk('bank_account_id', 'bank_accounts', { nullable: true }).str('reference', 100, { nullable: true })
    .str('status', 20, { def: 'posted' }).fk('journal_entry_id', 'journal_entries', { nullable: true })
    .text('notes').source().audit()
    .str('currency', 3, { def: 'AFN' }).money('amount_fc').rate('fx_rate', { nullable: true })
    .str('channel', 20, { nullable: true }).money('fee')
    .unique('voucher_no').index('party_type', 'party_id')),
  t('exchange_rates', (x) => x.id().date('rate_date').str('from_currency', 3).str('to_currency', 3)
    .rate('rate').str('source', 60, { nullable: true }).str('note', 255, { nullable: true }).audit()
    .unique('rate_date', 'from_currency', 'to_currency')),
  t('payment_allocations', (x) => x.id().fk('payment_id', 'payments', { onDelete: 'CASCADE' })
    .str('document_type', 40).bigint('document_id').money('amount')),
  t('opening_balances', (x) => x.id().date('as_of_date').fk('account_id', 'accounts')
    .str('party_type', 20, { nullable: true }).bigint('party_id', { nullable: true })
    .money('debit').money('credit').fk('journal_entry_id', 'journal_entries', { nullable: true }).text('notes').audit()),

  // ───────── Expenses ─────────
  t('expense_categories', (x) => x.id().str('name', 100).str('name_ur', 100, { nullable: true })
    .fk('account_id', 'accounts').bool('is_active', 1).timestamps().unique('name')),
  t('expenses', (x) => x.id().str('voucher_no', 30).date('expense_date').fk('category_id', 'expense_categories')
    .str('description', 255).money('amount').str('method', 20).fk('bank_account_id', 'bank_accounts', { nullable: true })
    .str('status', 20, { def: 'posted' }).fk('journal_entry_id', 'journal_entries', { nullable: true })
    .source().audit().unique('voucher_no').index('expense_date')),

  // ───────── Website, notifications, files ─────────
  t('inquiries', (x) => x.id().str('name', 120).str('phone', 30).str('city', 80, { nullable: true })
    .text('message').json('items').str('status', 20, { def: 'new' }).dateTime('created_at')),
  t('notifications', (x) => x.id().fk('user_id', 'users', { onDelete: 'CASCADE', nullable: true })
    .str('type', 50).str('title', 200).text('body').str('link', 255, { nullable: true })
    .dateTime('read_at', { nullable: true }).dateTime('created_at').index('user_id', 'read_at')),
  t('attachments', (x) => x.id().str('attachable_type', 60).bigint('attachable_id').str('original_name', 255)
    .str('stored_path', 255).str('mime', 100).bigint('size_bytes', { def: 0 }).audit().index('attachable_type', 'attachable_id')),
  t('backups_log', (x) => x.id().str('file_name', 255).bigint('size_bytes', { def: 0 }).str('kind', 20)
    .str('status', 20).text('message').audit()),
];

/** Every column of every table, for adding columns a newer version introduced to an existing database. */
export function columnDefs(dialect: 'mysql' | 'sqlite'): Array<{ table: string; name: string; sql: string }> {
  return tables.flatMap((tb) => tb.columnDefs(dialect).map((c) => ({ table: tb.name, ...c })));
}

export function schemaSql(dialect: 'mysql' | 'sqlite'): string {
  const parts = tables.flatMap((tb) => tb.toSql(dialect));
  if (dialect === 'mysql') {
    return ['SET NAMES utf8mb4;', 'SET FOREIGN_KEY_CHECKS = 0;', ...parts, 'SET FOREIGN_KEY_CHECKS = 1;'].join('\n\n');
  }
  return parts.join('\n\n');
}
