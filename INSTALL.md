# Green View Trading Ltd – انسٹال کرنے کا طریقہ (Phase 3)

یہ سسٹم Next.js + MySQL پر ہے اور آپ کی موجودہ "Bin-munir" سائٹ کی طرح Hostinger کے Node.js پر چلے گا۔

## 1. MySQL ڈیٹا بیس بنائیں
hPanel → **Databases → MySQL Databases** میں نیا ڈیٹا بیس اور یوزر بنائیں۔ یہ چار چیزیں لکھ لیں:
- Database name (مثلاً `u123456789_greenview`)
- Username
- Password
- Host (عام طور پر `localhost`؛ اگر hPanel میں کوئی اور host لکھا ہو تو وہی استعمال کریں)

## 2. کوڈ GitHub پر ڈالیں اور Hostinger سے جوڑیں
- اس zip کی ساری فائلیں نئی GitHub repository میں ڈالیں۔
- Hostinger میں نئی Node.js ایپ بنائیں، وہی repository چنیں۔
- Framework: **Next.js**، Node version: **20.x**، Build settings: Default۔

## 3. Environment variables
Hostinger میں ایپ کی سیٹنگز میں **Environment variables** کھول کر یہ ڈالیں (`.env.example` فائل میں بھی لکھے ہیں):

| نام | قیمت |
| --- | --- |
| DB_HOST | `localhost` (یا hPanel والا host) |
| DB_PORT | `3306` |
| DB_NAME | آپ کا ڈیٹا بیس نام |
| DB_USER | آپ کا ڈیٹا بیس یوزر |
| DB_PASSWORD | ڈیٹا بیس پاس ورڈ |
| SETUP_KEY | کوئی لمبا خفیہ لفظ، صرف پہلی بار سیٹ اپ کے لیے |

پھر **Deploy / Redeploy** دبائیں۔

## 4. پہلی بار سیٹ اپ
- براؤزر میں `https://آپ-کا-ڈومین/setup` کھولیں۔
- SETUP_KEY، مالک (owner) کا نام، ای میل، موبائل اور پاس ورڈ ڈالیں۔
- سسٹم خود تمام ٹیبلز بنائے گا، کھاتوں کا چارٹ، صوبے اور شہر، اجازتیں اور عہدے ڈالے گا، اور آپ کا owner اکاؤنٹ بنائے گا۔
- اس کے بعد `/setup` خود بند ہو جاتا ہے۔

**phpMyAdmin کا متبادل:** اگر آپ چاہیں تو `database/schema.sql` اور پھر `database/seed.sql` phpMyAdmin میں import کر سکتے ہیں۔ پھر بھی owner اکاؤنٹ `/setup` سے ہی بنے گا۔

## 5. ملازمین کو شامل کریں
**Users → Add user** میں ملازم بنائیں، اسے عہدہ دیں (Accountant، Storekeeper، Salesperson، Purchase Manager)۔
پھر اس کے صفحے پر ہر اجازت کو الگ سے Allow یا Deny کر سکتے ہیں۔ ہر تبدیلی Activity log میں درج ہوتی ہے۔

## اگر Build میں error آئے
Hostinger کی build log کی تصویر بھیج دیں، میں ٹھیک کر دوں گا۔

---

## Technical notes (English)
- `npm test` runs 21 automated tests on Node 22+ (built-in SQLite, no MySQL needed).
- `npm run build:sql` regenerates `database/schema.sql` and `database/seed.sql` from `src/lib/db/schema.ts`.
- Business rules live in `src/lib/core/` (auth, permissions, double-entry ledger, FEFO inventory). Screens live in `src/app/`.
- Posted journal entries are never edited or deleted; `reverseJournal()` posts a mirror entry.
- Stock balances always equal the sum of stock movements; `checkIntegrity()` verifies this.
