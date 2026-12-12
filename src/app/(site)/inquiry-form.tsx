import { sendInquiry } from './actions.ts';
import { t } from '@/lib/i18n.ts';

export function InquiryForm({ back, product, sent, error, loc }: { back: string; product?: string; sent?: boolean; error?: string; loc: string }) {
  if (sent) {
    return (
      <div id="inquiry" className="s-form s-sent" role="status">
        <b>{t(loc, 'Thank you! Your message has been received.')}</b>
        <p>{t(loc, 'We will contact you soon.')}</p>
      </div>
    );
  }
  return (
    <form id="inquiry" action={sendInquiry} className="s-form">
      {error && <div className="alert error">{error}</div>}
      <input type="hidden" name="back" value={back} />
      {product && <input type="hidden" name="product" value={product} />}
      <div className="hp" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      <label>{t(loc, 'Your name')}<input name="name" required maxLength={120} autoComplete="name" /></label>
      <label>{t(loc, 'Mobile number')}<input name="phone" required maxLength={30} inputMode="tel" autoComplete="tel" placeholder="07X XXX XXXX" /></label>
      <label>{t(loc, 'City')}<input name="city" maxLength={80} autoComplete="address-level2" /></label>
      <label>{t(loc, 'Message')}<textarea name="message" rows={4} maxLength={2000} placeholder={product ? `${t(loc, 'I would like to order')} ${product}` : t(loc, 'Which products do you need?')} /></label>
      <button className="s-btn" type="submit">{t(loc, 'Send')}</button>
    </form>
  );
}
