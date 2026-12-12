// Tiny schema builder: one definition produces MySQL DDL (Hostinger) and SQLite DDL (automated tests).

export type Dialect = 'mysql' | 'sqlite';

type ColType = 'id' | 'string' | 'text' | 'longtext' | 'int' | 'bigint' | 'bool' | 'date' | 'datetime' | 'json' | 'decimal' | 'fk' | 'blob';

interface Col {
  name: string;
  type: ColType;
  len?: number;
  precision?: [number, number];
  nullable: boolean;
  def?: string | number;
}

export class Table {
  name: string;
  cols: Col[] = [];
  fks: Array<[string, string, string]> = [];
  idx: string[][] = [];
  uniq: string[][] = [];

  constructor(name: string) {
    this.name = name;
  }

  private add(c: Omit<Col, 'nullable'> & { nullable?: boolean }): this {
    this.cols.push({ nullable: false, ...c });
    return this;
  }

  id() { return this.add({ name: 'id', type: 'id' }); }
  str(n: string, len = 191, opt: Opt = {}) { return this.add({ name: n, type: 'string', len, ...opt }); }
  text(n: string, opt: Opt = {}) { return this.add({ name: n, type: 'text', nullable: true, ...opt }); }
  longText(n: string, opt: Opt = {}) { return this.add({ name: n, type: 'longtext', nullable: true, ...opt }); }
  int(n: string, opt: Opt = {}) { return this.add({ name: n, type: 'int', ...opt }); }
  bigint(n: string, opt: Opt = {}) { return this.add({ name: n, type: 'bigint', ...opt }); }
  bool(n: string, def = 0) { return this.add({ name: n, type: 'bool', def }); }
  date(n: string, opt: Opt = {}) { return this.add({ name: n, type: 'date', ...opt }); }
  dateTime(n: string, opt: Opt = {}) { return this.add({ name: n, type: 'datetime', ...opt }); }
  json(n: string) { return this.add({ name: n, type: 'json', nullable: true }); }
  /** Binary data (product pictures), stored in the database so redeploys never lose them. */
  blob(n: string, opt: Opt = {}) { return this.add({ name: n, type: 'blob', ...opt }); }
  /** Money: DECIMAL(15,2), default 0 */
  money(n: string) { return this.add({ name: n, type: 'decimal', precision: [15, 2], def: 0 }); }
  /** Quantity: DECIMAL(12,3), default 0 */
  qty(n: string) { return this.add({ name: n, type: 'decimal', precision: [12, 3], def: 0 }); }
  /** Unit cost with 4 decimals for accurate averages */
  cost(n: string) { return this.add({ name: n, type: 'decimal', precision: [15, 4], def: 0 }); }
  /** Exchange rate (e.g. AFN per 1 PKR) with 8 decimals. */
  decimal(n: string, p: number, sc: number, opt: Opt = {}) { return this.add({ name: n, type: 'decimal', precision: [p, sc], ...opt }); }
  rate(n: string, opt: Opt = {}) { return this.add({ name: n, type: 'decimal', precision: [18, 8], ...opt }); }

  fk(n: string, ref: string, opt: Opt & { onDelete?: string } = {}) {
    this.add({ name: n, type: 'fk', nullable: opt.nullable });
    this.fks.push([n, ref, opt.onDelete ?? (opt.nullable ? 'SET NULL' : 'RESTRICT')]);
    this.idx.push([n]);
    return this;
  }

  /** created_by + created_at + updated_at */
  audit() {
    this.fk('created_by', 'users', { nullable: true });
    this.timestamps();
    return this;
  }

  timestamps() {
    this.dateTime('created_at', { nullable: true });
    this.dateTime('updated_at', { nullable: true });
    return this;
  }

  /** live | historical | opening, plus the import batch it came from */
  source() {
    this.str('source', 20, { def: 'live' });
    this.fk('import_batch_id', 'import_batches', { nullable: true });
    this.idx.push(['source']);
    return this;
  }

  index(...cols: string[]) { this.idx.push(cols); return this; }
  unique(...cols: string[]) { this.uniq.push(cols); return this; }

  /** Plain column definitions (no keys), used to add columns that a newer version introduced. */
  columnDefs(d: Dialect): Array<{ name: string; sql: string }> {
    return this.cols.filter((c) => c.type !== 'id').map((c) => ({ name: c.name, sql: colSql(c, d === 'mysql') }));
  }

  toSql(d: Dialect): string[] {
    const my = d === 'mysql';
    const lines = this.cols.map((c) => colSql(c, my));
    for (const u of this.uniq) lines.push(`UNIQUE (${u.join(', ')})`);
    for (const [c, ref, del] of this.fks) lines.push(`FOREIGN KEY (${c}) REFERENCES ${ref}(id) ON DELETE ${del}`);
    let sql = `CREATE TABLE ${this.name} (\n  ${lines.join(',\n  ')}\n)`;
    if (my) sql += ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
    const out = [sql + ';'];
    this.idx.forEach((cols, i) => {
      const name = `${this.name}_${cols.join('_')}`.slice(0, 55) + `_i${i}`;
      out.push(`CREATE INDEX ${name} ON ${this.name} (${cols.join(', ')});`);
    });
    return out;
  }
}

type Opt = { nullable?: boolean; def?: string | number };

function colSql(c: Col, my: boolean): string {
  if (c.type === 'id') return my ? 'id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY' : 'id INTEGER PRIMARY KEY AUTOINCREMENT';
  const t: Record<ColType, string> = {
    id: '',
    string: my ? `VARCHAR(${c.len})` : 'TEXT',
    text: 'TEXT',
    longtext: my ? 'LONGTEXT' : 'TEXT',
    int: 'INTEGER',
    bigint: 'BIGINT',
    bool: my ? 'TINYINT(1)' : 'INTEGER',
    date: my ? 'DATE' : 'TEXT',
    datetime: my ? 'DATETIME' : 'TEXT',
    json: my ? 'LONGTEXT' : 'TEXT',
    decimal: c.precision ? `DECIMAL(${c.precision[0]},${c.precision[1]})` : 'DECIMAL(15,2)',
    fk: my ? 'BIGINT UNSIGNED' : 'INTEGER',
    blob: my ? 'MEDIUMBLOB' : 'BLOB',
  };
  let s = `${c.name} ${t[c.type]}${c.nullable ? ' NULL' : ' NOT NULL'}`;
  if (c.def !== undefined) s += ` DEFAULT ${typeof c.def === 'number' ? c.def : `'${String(c.def).replace(/'/g, "''")}'`}`;
  return s;
}

export function t(name: string, define: (t: Table) => void): Table {
  const tbl = new Table(name);
  define(tbl);
  return tbl;
}
