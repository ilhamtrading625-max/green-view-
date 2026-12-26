// Fixed reference data: permissions, default roles, chart of accounts, Pakistan provinces/cities.

export interface PermDef { name: string; module: string; action: string; label: string; sensitive?: boolean }

const std = (module: string, label: string, actions: string[], sensitive: string[] = []): PermDef[] =>
  actions.map((a) => ({
    name: `${module}.${a}`,
    module,
    action: a,
    label: `${label}: ${a.replace(/_/g, ' ')}`,
    sensitive: sensitive.includes(a),
  }));

export const PERMISSIONS: PermDef[] = [
  ...std('dashboard', 'Dashboard', ['view']),
  ...std('products', 'Products', ['view', 'create', 'edit', 'delete', 'export', 'print', 'change_price', 'view_cost'], ['delete', 'change_price', 'view_cost']),
  ...std('inventory', 'Inventory', ['view', 'adjust', 'approve', 'count', 'export', 'print'], ['approve']),
  ...std('transfers', 'Stock transfers', ['view', 'create', 'dispatch', 'receive']),
  ...std('purchases', 'Purchases', ['view', 'create', 'edit', 'approve', 'cancel', 'export', 'print'], ['cancel']),
  ...std('suppliers', 'Suppliers', ['view', 'create', 'edit']),
  ...std('sales', 'Sales', ['view', 'create', 'edit', 'approve', 'cancel', 'export', 'print', 'price_override', 'discount'], ['cancel', 'price_override']),
  ...std('customers', 'Customers', ['view', 'create', 'edit', 'delete', 'export'], ['delete']),
  ...std('returns', 'Returns', ['view', 'create', 'approve'], ['approve']),
  ...std('distributors', 'Distributors', ['view', 'create', 'edit', 'suspend', 'dispatch', 'set_prices', 'set_credit', 'export'], ['suspend', 'set_prices', 'set_credit']),
  ...std('payments', 'Payments', ['view', 'create', 'reverse', 'export', 'print'], ['reverse']),
  ...std('accounts', 'Accounting', ['view', 'journal', 'reverse', 'opening_balance', 'export'], ['journal', 'reverse', 'opening_balance']),
  ...std('expenses', 'Expenses', ['view', 'create', 'reverse', 'export'], ['reverse']),
  ...std('reports', 'Reports', ['view', 'profit', 'export', 'print'], ['profit']),
  ...std('fx', 'Exchange rates', ['view', 'set'], ['set']),
  ...std('imports', 'Excel import', ['view', 'upload', 'post'], ['post']),
  ...std('website', 'Website', ['manage', 'inquiries']),
  ...std('users', 'Users', ['view', 'manage'], ['manage']),
  ...std('settings', 'Settings', ['edit'], ['edit']),
  ...std('backups', 'Backups', ['create', 'restore'], ['restore']),
  ...std('activity', 'Activity log', ['view']),
  // Distributor portal (only these can ever be held by distributor users)
  ...std('portal', 'Distributor portal', ['stock', 'orders', 'sales', 'customers', 'payments', 'statements']),
];

export const DEFAULT_ROLES: Record<string, { description: string; perms: string[]; system?: boolean }> = {
  Accountant: {
    description: 'View accounts, record payments and expenses, prepare financial reports',
    perms: ['dashboard.view', 'accounts.view', 'accounts.export', 'payments.view', 'payments.create', 'payments.print', 'payments.export',
      'expenses.view', 'expenses.create', 'expenses.export', 'reports.view', 'reports.export', 'reports.print',
      'customers.view', 'distributors.view', 'suppliers.view', 'purchases.view', 'sales.view'],
  },
  Storekeeper: {
    description: 'Receive stock, manage inventory, scan barcodes',
    perms: ['dashboard.view', 'products.view', 'inventory.view', 'inventory.adjust', 'inventory.count', 'inventory.print',
      'transfers.view', 'transfers.create', 'transfers.dispatch', 'transfers.receive', 'purchases.view'],
  },
  Salesperson: {
    description: 'Create sales, manage customers, prepare invoices',
    perms: ['dashboard.view', 'products.view', 'sales.view', 'sales.create', 'sales.print', 'sales.discount',
      'customers.view', 'customers.create', 'customers.edit', 'payments.create', 'returns.view', 'returns.create'],
  },
  'Purchase Manager': {
    description: 'Manage purchase records and purchase orders',
    perms: ['dashboard.view', 'products.view', 'purchases.view', 'purchases.create', 'purchases.edit', 'purchases.print',
      'purchases.export', 'suppliers.view', 'suppliers.create', 'suppliers.edit', 'inventory.view'],
  },
  Distributor: {
    description: 'Distributor portal: own stock, orders, sales, customers and statements only',
    perms: ['portal.stock', 'portal.orders', 'portal.sales', 'portal.customers', 'portal.payments', 'portal.statements'],
    system: true,
  },
};

export interface AccountDef { code: string; name: string; type: 'asset' | 'liability' | 'equity' | 'income' | 'expense'; group?: boolean; parent?: string; party?: string }

export const CHART_OF_ACCOUNTS: AccountDef[] = [
  { code: '1000', name: 'Assets', type: 'asset', group: true },
  { code: '1100', name: 'Cash in Hand', type: 'asset', parent: '1000' },
  { code: '1110', name: 'Bank Accounts', type: 'asset', parent: '1000' },
  { code: '1200', name: 'Customer Receivables', type: 'asset', parent: '1000', party: 'customer' },
  { code: '1210', name: 'Distributor Accounts', type: 'asset', parent: '1000', party: 'distributor' },
  { code: '1300', name: 'Inventory', type: 'asset', parent: '1000' },
  { code: '2000', name: 'Liabilities', type: 'liability', group: true },
  { code: '2100', name: 'Supplier Payables (Biocos)', type: 'liability', parent: '2000', party: 'supplier' },
  { code: '2200', name: 'Customer Advances', type: 'liability', parent: '2000', party: 'customer' },
  { code: '2300', name: 'Other Payables', type: 'liability', parent: '2000' },
  { code: '2400', name: 'Salaries Payable', type: 'liability', parent: '2000' },
  { code: '3000', name: 'Equity', type: 'equity', group: true },
  { code: '3100', name: "Owner's Capital", type: 'equity', parent: '3000' },
  { code: '3200', name: "Owner's Drawings", type: 'equity', parent: '3000' },
  { code: '3300', name: 'Retained Earnings', type: 'equity', parent: '3000' },
  { code: '3900', name: 'Opening Balance Equity', type: 'equity', parent: '3000' },
  { code: '4000', name: 'Income', type: 'income', group: true },
  { code: '4100', name: 'Sales - Retail', type: 'income', parent: '4000' },
  { code: '4200', name: 'Sales - Distributors', type: 'income', parent: '4000' },
  { code: '4300', name: 'Sales Returns', type: 'income', parent: '4000' },
  { code: '4310', name: 'Discounts Allowed', type: 'income', parent: '4000' },
  { code: '4400', name: 'Delivery Charges Collected', type: 'income', parent: '4000' },
  { code: '4900', name: 'Other Income', type: 'income', parent: '4000' },
  { code: '4950', name: 'Exchange Rate Gain / Loss', type: 'income', parent: '4000' },
  { code: '5000', name: 'Cost of Sales', type: 'expense', group: true },
  { code: '5100', name: 'Cost of Goods Sold', type: 'expense', parent: '5000' },
  { code: '5200', name: 'Stock Loss - Damaged / Expired', type: 'expense', parent: '5000' },
  { code: '5300', name: 'Stock Count Differences', type: 'expense', parent: '5000' },
  { code: '6000', name: 'Operating Expenses', type: 'expense', group: true },
  { code: '6100', name: 'Advertising', type: 'expense', parent: '6000' },
  { code: '6110', name: 'Salaries', type: 'expense', parent: '6000' },
  { code: '6120', name: 'Shop / Office Rent', type: 'expense', parent: '6000' },
  { code: '6130', name: 'Transportation / Truck Fare', type: 'expense', parent: '6000' },
  { code: '6140', name: 'Delivery Expenses', type: 'expense', parent: '6000' },
  { code: '6150', name: 'Packaging', type: 'expense', parent: '6000' },
  { code: '6160', name: 'Electricity & Utilities', type: 'expense', parent: '6000' },
  { code: '6170', name: 'Marketing', type: 'expense', parent: '6000' },
  { code: '6180', name: 'Money Transfer Charges (Hawala / Sarafi / Bank)', type: 'expense', parent: '6000' },
  { code: '6190', name: 'Miscellaneous Expenses', type: 'expense', parent: '6000' },
  { code: '6200', name: 'Staff Meals', type: 'expense', parent: '6000' },
  { code: '6210', name: 'Motorcycle Expenses', type: 'expense', parent: '6000' },
  { code: '6220', name: 'Internet & Mobile', type: 'expense', parent: '6000' },
  { code: '6230', name: 'Sponsorship', type: 'expense', parent: '6000' },
];

/** Well-known account codes used by the posting engine. */
export const ACC = {
  cash: '1100', bank: '1110', customerAR: '1200', distributorAR: '1210', inventory: '1300',
  supplierAP: '2100', customerAdvance: '2200', capital: '3100', ownerDrawings: '3200', openingEquity: '3900',
  salesRetail: '4100', salesDistributor: '4200', salesReturns: '4300', discounts: '4310', deliveryIncome: '4400',
  cogs: '5100', stockLoss: '5200', countDiff: '5300', fxGainLoss: '4950', transferFees: '6180',
} as const;

export const EXPENSE_CATEGORIES: Array<[string, string, string]> = [
  ['Advertising', 'تبلیغات', '6100'],
  ['Salaries', 'معاشات', '6110'],
  ['Shop / Office Rent', 'کرایه دکان / دفتر', '6120'],
  ['Transportation / Truck Fare', 'ترانسپورت / کرایه موتر', '6130'],
  ['Delivery Expenses', 'مصارف تحویل', '6140'],
  ['Packaging', 'بسته‌بندی', '6150'],
  ['Electricity & Utilities', 'برق و خدمات', '6160'],
  ['Marketing', 'بازاریابی', '6170'],
  ['Money Transfer Charges', 'مصارف حواله و صرافی', '6180'],
  ['Staff Meals', 'نان چاشت', '6200'],
  ['Motorcycle Expenses', 'مصارف موتر سایکل', '6210'],
  ['Internet & Mobile', 'انترنت و کریدت', '6220'],
  ['Sponsorship', 'اسپانسر', '6230'],
  ['Miscellaneous', 'متفرقه', '6190'],
];

/** The 34 provinces of Afghanistan (English, Dari) with their main cities. */
export const PROVINCES: Array<[string, string, string[]]> = [
  ['Badakhshan', 'بدخشان', ['Fayzabad']],
  ['Badghis', 'بادغیس', ['Qala-e-Naw']],
  ['Baghlan', 'بغلان', ['Pul-e-Khumri', 'Baghlan']],
  ['Balkh', 'بلخ', ['Mazar-i-Sharif', 'Hairatan', 'Balkh']],
  ['Bamyan', 'بامیان', ['Bamyan']],
  ['Daykundi', 'دایکندی', ['Nili']],
  ['Farah', 'فراه', ['Farah']],
  ['Faryab', 'فاریاب', ['Maymana', 'Andkhoy']],
  ['Ghazni', 'غزنی', ['Ghazni']],
  ['Ghor', 'غور', ['Chaghcharan']],
  ['Helmand', 'هلمند', ['Lashkar Gah']],
  ['Herat', 'هرات', ['Herat', 'Islam Qala', 'Shindand']],
  ['Jowzjan', 'جوزجان', ['Sheberghan']],
  ['Kabul', 'کابل', ['Kabul', 'Paghman']],
  ['Kandahar', 'قندهار', ['Kandahar', 'Spin Boldak']],
  ['Kapisa', 'کاپیسا', ['Mahmud-i-Raqi']],
  ['Khost', 'خوست', ['Khost']],
  ['Kunar', 'کنر', ['Asadabad']],
  ['Kunduz', 'کندز', ['Kunduz', 'Imam Sahib']],
  ['Laghman', 'لغمان', ['Mehtar Lam']],
  ['Logar', 'لوگر', ['Pul-e-Alam']],
  ['Nangarhar', 'ننگرهار', ['Jalalabad', 'Torkham']],
  ['Nimruz', 'نیمروز', ['Zaranj']],
  ['Nuristan', 'نورستان', ['Parun']],
  ['Paktia', 'پکتیا', ['Gardez']],
  ['Paktika', 'پکتیکا', ['Sharana']],
  ['Panjshir', 'پنجشیر', ['Bazarak']],
  ['Parwan', 'پروان', ['Charikar', 'Bagram']],
  ['Samangan', 'سمنگان', ['Aybak']],
  ['Sar-e Pol', 'سرپل', ['Sar-e Pol']],
  ['Takhar', 'تخار', ['Taloqan']],
  ['Uruzgan', 'ارزگان', ['Tarinkot']],
  ['Wardak', 'وردک', ['Maidan Shahr']],
  ['Zabul', 'زابل', ['Qalat']],
];

export const NUMBER_SEQUENCES: Array<[string, string]> = [
  ['sales_invoice', 'SI-'], ['sales_return', 'SR-'], ['purchase_invoice', 'PI-'], ['purchase_return', 'PR-'],
  ['purchase_order', 'PO-'], ['dispatch', 'DSP-'], ['distributor_order', 'DO-'], ['receipt', 'RV-'],
  ['payment', 'PV-'], ['expense', 'EXP-'], ['journal', 'JV-'], ['transfer', 'TRF-'], ['adjustment', 'ADJ-'],
  ['stock_count', 'CNT-'], ['customer', 'CUS-'], ['distributor', 'DST-'], ['batch', 'B-'],
];

export const DEFAULT_SETTINGS: Record<string, string> = {
  company_name: 'Green View Trading Ltd',
  company_tagline: 'Authorised distributor of Biocos Cosmetics',
  company_address: 'Shahr-e Naw, Park Tower, First floor, Office 144, Kabul, Afghanistan',
  company_phone: '0771 480 777',
  company_whatsapp: '0771 186 777',
  company_email: 'greenviewtradingltd093@gmail.com',
  website_about: '',
  currency: 'AFN',
  timezone: 'Asia/Kabul',
  country: 'Afghanistan',
  valuation_method: 'batch_fifo',
  allow_negative_stock: '0',
  tax_enabled: '0',
  expiry_alert_days: '90',
};

/** Website / catalogue product groups, in the order they are shown. */
export const PRODUCT_CATEGORIES = ['Beauty Creams', 'Skin Treatment', 'Serums', 'Face Wash', 'Body Care', 'Hair Care', 'Soaps', 'Special Care'];

/** Best-guess group for a Biocos product name (used once for products that have no category yet). */
export function guessCategory(name: string): string {
  const n = name.toUpperCase();
  if (n.includes('SOAP')) return 'Soaps';
  if (n.includes('SERUM')) return 'Serums';
  if (n.includes('FACEWASH') || n.includes('FACE WASH')) return 'Face Wash';
  if (/BODY WASH|BODY LOTION|ALOEVERA GEL|HAND & FEET|ROSE WATER|HAIR REMOV/.test(n)) return 'Body Care';
  if (n.includes('HAIR')) return 'Hair Care';
  if (/PLUMP|HIPPX|LIFT UP|STRETCH/.test(n)) return 'Special Care';
  if (/DARK SPOT|KOJIC|ARBUTIN|NO TACHE|ACNE|ANTI MARK|SENSITIVE|SUN BLOCK|BLEACH|UBTAN/.test(n)) return 'Skin Treatment';
  return 'Beauty Creams';
}
