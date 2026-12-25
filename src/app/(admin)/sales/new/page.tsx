import Link from 'next/link';
import { pageGuard, dbReady, locale } from '@/lib/server/context.ts';
import { saleableProducts } from '@/lib/core/sales.ts';
import { listCustomers } from '@/lib/core/customers.ts';
import { todayLocal } from '@/lib/core/util.ts';
import { t } from '@/lib/i18n.ts';
import { SaleForm } from '../sale-form.tsx';
import { saveSale } from '../actions.ts';

export const metadata = { title: 'New sale' };

export default async function NewSale({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { user, perms } = await pageGuard('sales.create');
  const sp = await searchParams;
  const loc = await locale();
  const db = await dbReady();
  const products = await saleableProducts(db);
  const customers = (await listCustomers(db, user)).map((c) => ({ id: c.id, name: c.name, phone: c.phone, balance: c.balance }));
  const keys = { addProduct: 'Add product', typeName: 'Type the product name', stock: 'In stock', noItems: 'No products added yet.', qty: 'Qty', price: 'Price', remove: 'Remove',
    customer: 'Customer', customerHint: 'Choose a customer (or leave empty for cash)', balance: 'Owes', cash: 'Cash', credit: 'Credit', part: 'Part paid', paidNow: 'Paid now',
    discount: 'Discount', subtotal: 'Total', total: 'To pay', paid: 'Paid', onAccount: 'On customer account', notEnough: 'Some products do not have enough stock.',
    needCustomer: 'Choose the customer for a credit (unpaid) sale.', save: 'Save sale' };
  const L = Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, t(loc, v)]));
  return (
    <div className="bx">
      <div className="bx-head"><h1>{t(loc, 'New sale')}</h1><Link className="bx-rates" href="/sales">← {t(loc, 'Sales')}</Link></div>
      {sp.error && <div className="alert error">{sp.error}</div>}
      <SaleForm products={products} customers={customers} today={todayLocal()} canDiscount={user.user_type === 'owner' || perms.has('sales.discount')} action={saveSale} L={L} />
    </div>
  );
}
