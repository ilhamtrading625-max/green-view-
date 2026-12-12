import { sendInquiry } from './actions.ts';

export function InquiryForm({ back, product, sent, error }: { back: string; product?: string; sent?: boolean; error?: string }) {
  if (sent) {
    return (
      <div id="inquiry" className="s-form s-sent" role="status">
        <b>Thank you! Your message has been received.</b>
        <p>We will contact you soon. · سپاس، به‌زودی با شما تماس می‌گیریم.</p>
      </div>
    );
  }
  return (
    <form id="inquiry" action={sendInquiry} className="s-form">
      {error && <div className="alert error">{error}</div>}
      <input type="hidden" name="back" value={back} />
      {product && <input type="hidden" name="product" value={product} />}
      <div className="hp" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      <label>Your name<input name="name" required maxLength={120} autoComplete="name" /></label>
      <label>Mobile number<input name="phone" required maxLength={30} inputMode="tel" autoComplete="tel" placeholder="07X XXX XXXX" /></label>
      <label>City<input name="city" maxLength={80} autoComplete="address-level2" /></label>
      <label>Message<textarea name="message" rows={4} maxLength={2000} placeholder={product ? `I would like to order ${product}` : 'Which products do you need?'} /></label>
      <button className="s-btn" type="submit">Send</button>
    </form>
  );
}
