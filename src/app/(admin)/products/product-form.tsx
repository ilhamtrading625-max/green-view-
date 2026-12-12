import type { ProductRow } from '@/lib/core/products.ts';
import { t } from '@/lib/i18n.ts';

export function ProductForm({ p, cats, canCost, canPrice, action, loc, submitLabel }: {
  p?: ProductRow & { description?: string | null; track_expiry?: number };
  cats: Array<{ id: number; name: string }>;
  canCost: boolean;
  canPrice: boolean;
  action: (form: FormData) => Promise<void>;
  loc: string;
  submitLabel: string;
}) {
  const priceNote = canPrice ? '' : t(loc, 'Only the owner (or staff with price rights) can change prices.');
  return (
    <form action={action} className="form card" encType="multipart/form-data">
      {p && <input type="hidden" name="id" value={p.id} />}
      <div className="grid2">
        <label>{t(loc, 'Product name')} *<input name="name" required maxLength={200} defaultValue={p?.name ?? ''} /></label>
        <label>{t(loc, 'Product code (SKU)')} *<input name="sku" required maxLength={50} defaultValue={p?.sku ?? ''} placeholder="BC-001" style={{ textTransform: 'uppercase' }} /></label>
      </div>
      <label>{t(loc, 'Persian name (optional)')}<input name="name_ur" dir="rtl" maxLength={200} defaultValue={p?.name_ur ?? ''} /></label>
      <div className="grid2">
        <label>{t(loc, 'Category')}
          <select name="category_id" defaultValue={p?.category_id ?? ''}>
            <option value="">—</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label>{t(loc, 'Unit')}<input name="unit" maxLength={20} defaultValue={p?.unit ?? 'pcs'} /></label>
      </div>
      <label>{t(loc, 'Description')}<textarea name="description" rows={4} maxLength={5000} defaultValue={p?.description ?? ''} /></label>

      <fieldset className="prices">
        <legend>{t(loc, 'Prices (PKR)')}</legend>
        {priceNote && <p className="muted" style={{ margin: '0 0 8px', fontSize: 13 }}>{priceNote}</p>}
        <div className="grid3">
          {canCost && <label>{t(loc, 'Purchase cost')}<input name="purchase_price" type="number" min="0" step="0.01" inputMode="decimal" defaultValue={p?.purchase_price ?? ''} readOnly={!canPrice} /></label>}
          <label>{t(loc, 'Retail price')}<input name="retail_price" type="number" min="0" step="0.01" inputMode="decimal" defaultValue={p?.retail_price ?? ''} readOnly={!canPrice} /></label>
          <label>{t(loc, 'Distributor price')}<input name="distributor_price" type="number" min="0" step="0.01" inputMode="decimal" defaultValue={p?.distributor_price ?? ''} readOnly={!canPrice} /></label>
        </div>
        {p && canPrice && <label>{t(loc, 'Reason for price change (optional)')}<input name="reason" maxLength={500} placeholder={t(loc, 'e.g. Biocos new rate list')} /></label>}
      </fieldset>

      <div className="grid2">
        <label>{t(loc, 'Minimum stock (alert below)')}<input name="min_stock" type="number" min="0" step="1" inputMode="numeric" defaultValue={p?.min_stock ?? ''} /></label>
        <label>{t(loc, 'Barcode (leave empty to create one)')}<input name="barcode" maxLength={64} inputMode="numeric" defaultValue={p?.barcode ?? ''} /></label>
      </div>

      <label>{t(loc, 'Picture (JPG, PNG or WEBP, up to 2 MB)')}<input name="image" type="file" accept="image/jpeg,image/png,image/webp" /></label>

      <div className="checks">
        <label><input type="checkbox" name="track_expiry" defaultChecked={p ? p.track_expiry !== 0 : true} /> {t(loc, 'Track expiry dates')}</label>
        <label><input type="checkbox" name="show_on_website" defaultChecked={p ? p.show_on_website === 1 : true} /> {t(loc, 'Show on website')}</label>
        <label><input type="checkbox" name="show_price_on_website" defaultChecked={p ? p.show_price_on_website === 1 : false} /> {t(loc, 'Show retail price on website')}</label>
      </div>
      <button className="btn" type="submit">{submitLabel}</button>
    </form>
  );
}
