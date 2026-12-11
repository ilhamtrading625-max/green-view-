import { pageGuard, db, locale } from '@/lib/server/context.ts';
import { dashboardFigures } from '@/lib/core/dashboard.ts';
import { pkr } from '@/lib/core/util.ts';
import { t } from '@/lib/i18n.ts';

export const metadata = { title: 'Dashboard' };

export default async function Dashboard() {
  const { user, perms } = await pageGuard('dashboard.view');
  const loc = await locale();
  const f = await dashboardFigures(db());
  const seeMoney = user.user_type === 'owner' || perms.has('accounts.view');
  const seeProfit = user.user_type === 'owner' || perms.has('reports.profit');
  const card = (label: string, value: string, note?: string) => (
    <div className="card kpi" key={label}><div className="label">{t(loc, label)}</div><div className="value">{value}</div>{note && <div className="note">{note}</div>}</div>
  );
  return (
    <>
      <h1>{t(loc, 'Dashboard')}</h1>
      <div className="kpis">
        {seeMoney && card('Stock value', pkr(f.stockValue), 'At purchase cost, own warehouses')}
        {seeMoney && card('Cash and bank', pkr(f.cashBank))}
        {seeMoney && card('Receivable from customers', pkr(f.customerReceivable))}
        {seeMoney && card('Distributor accounts (net)', pkr(Math.abs(f.distributorNet)), f.distributorNet < 0 ? 'Advances held for distributors' : 'Owed by distributors')}
        {seeMoney && card('Payable to Biocos', pkr(f.supplierPayable))}
        {card('Sales this month', pkr(f.salesMonth))}
        {seeMoney && card('Expenses this month', pkr(f.expensesMonth))}
        {seeProfit && card('Gross profit this month', pkr(f.grossProfitMonth), 'Sales minus cost of goods sold')}
      </div>
      <h2>System status</h2>
      <div className="card">
        <p style={{ margin: 0 }}>
          Phase 3 is installed: sign-in, users, roles and permissions, activity log, and the accounting and stock engines.
          Products, purchases, sales and distributors arrive in the next phases. All figures above come from the ledger and stock records, so they show zero until transactions are entered.
        </p>
      </div>
    </>
  );
}
