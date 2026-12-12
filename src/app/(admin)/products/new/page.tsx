import { pageGuard, dbReady, locale } from '@/lib/server/context.ts';
import { listCategories } from '@/lib/core/products.ts';
import { t } from '@/lib/i18n.ts';
import { addProduct } from '../actions.ts';
import { ProductForm } from '../product-form.tsx';

export const metadata = { title: 'Add product' };

export default async function NewProduct({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { user, perms } = await pageGuard('products.create');
  const { error } = await searchParams;
  const loc = await locale();
  const owner = user.user_type === 'owner';
  const cats = await listCategories(await dbReady());
  return (
    <>
      <h1>{t(loc, 'Add product')}</h1>
      {error && <div className="alert error">{error}</div>}
      <ProductForm cats={cats} loc={loc} action={addProduct} submitLabel={t(loc, 'Save product')}
        canCost={owner || perms.has('products.view_cost')} canPrice={owner || perms.has('products.change_price')} />
    </>
  );
}
