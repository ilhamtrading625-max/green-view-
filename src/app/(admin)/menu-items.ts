// One list for the side menu, the phone bottom bar and the "More" page.
// [label, link, permission needed, ready yet?, icon]
export const MENU: Array<[string, string, string, boolean, string]> = [
  ['Dashboard', '/dashboard', 'dashboard.view', true, 'home'],
  ['Products', '/products', 'products.view', true, 'tag'],
  ['Inventory', '/inventory', 'inventory.view', false, 'box'],
  ['Biocos account', '/biocos', 'suppliers.view', true, 'factory'],
  ['Exchange rates', '/rates', 'fx.view', true, 'swap'],
  ['Purchases', '/purchases', 'purchases.view', false, 'truck'],
  ['Sales', '/sales', 'sales.view', false, 'bag'],
  ['Customers', '/customers', 'customers.view', false, 'people'],
  ['Distributors', '/distributors', 'distributors.view', false, 'people'],
  ['Accounts', '/accounts', 'accounts.view', false, 'book'],
  ['Expenses', '/expenses', 'expenses.view', false, 'receipt'],
  ['Reports', '/reports', 'reports.view', false, 'chart'],
  ['Excel import', '/imports', 'imports.view', false, 'upload'],
  ['Inquiries', '/inquiries', 'website.inquiries', true, 'mail'],
  ['Users', '/users', 'users.view', true, 'user'],
  ['Activity log', '/activity', 'activity.view', true, 'list'],
  ['Settings', '/settings', 'settings.edit', true, 'gear'],
];
