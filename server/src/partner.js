/* صندوق الشريك على سيرفر المصنع: بيخزن الملخص المتشفر بس (مش بيقدر يفكه)، واشتراكات الإشعار متشفرة كمان.
   read/subscribe لأي حد معاه رقم الصندوق، والباقي (publish/status/stop) بتذكرة المصنع بس (الفحص في index.js). stop نهائي. */
// Only the worker can assert owner after checking the factory ticket.
// Synchronous transaction serializes publishes, device registration and revocation.
export function mailbox({q, tx, now = Date.now}, b, owner = false) {
  const tables = () => {
    q('CREATE TABLE IF NOT EXISTS boxes (id TEXT PRIMARY KEY, rev INTEGER, tag TEXT, data TEXT, updated INTEGER, opened INTEGER DEFAULT 0)');
    q('CREATE TABLE IF NOT EXISTS devices (box TEXT, id TEXT, data TEXT, PRIMARY KEY(box,id))');
    q('CREATE TABLE IF NOT EXISTS pins (lookup TEXT PRIMARY KEY, box TEXT, salt TEXT, wrapped TEXT)');
    q('CREATE TABLE IF NOT EXISTS tries (ip TEXT, hour INTEGER, n INTEGER, PRIMARY KEY(ip,hour))');
  };
  const fail = error => ({ok:false, error});
  const {box, op} = b;
  const token = x => typeof x === 'string' && /^[\w-]{43}$/.test(x);
  const blob = (x, n) => typeof x === 'string' && x.length >= 40 && x.length <= n && /^[A-Za-z0-9+/]+=*$/.test(x);
  /* الرقم السري (بطلبه 19/12): الشريك بيفتح app.flashoneg.com/partner ويكتب ٦ أرقام. find = يدوّر على صندوقه ببصمة الرقم (lookup)،
     ويرجّع المفتاح ملفوف بالرقم (wrapped، بيتفك على موبايل الشريك بس). الغلط محدود: ٥ في الساعة لكل جهاز (ip) و٣٠ في الساعة للكل،
     وبعدها find بيقف لحد الساعة الجاية (الموبايلات اللي دخلت قبل كده مش محتاجة find فمبتتأثرش). */
  if (op === 'find') return tx(() => {
    tables();
    const hour = Math.floor(now() / 3600000), ip = String(b.ip || '').slice(0, 64);
    q('DELETE FROM tries WHERE hour<?', hour - 24);
    const n = (who) => q('SELECT n FROM tries WHERE ip=? AND hour=?', who, hour)[0]?.n || 0;
    if (n(ip) >= 5 || n('*') >= 30) return fail('wait');
    const row = token(b.lookup) && q('SELECT p.box,p.salt,p.wrapped FROM pins p JOIN boxes x ON x.id=p.box WHERE p.lookup=? AND x.rev>=0', b.lookup)[0];
    if (!row) {
      for (const who of [ip, '*']) q('INSERT INTO tries VALUES(?,?,1) ON CONFLICT(ip,hour) DO UPDATE SET n=n+1', who, hour);
      return fail('nopin');
    }
    return {ok:true, box:row.box, salt:row.salt, wrapped:row.wrapped};
  });
  if (!token(box)) return fail('box');
  if (!owner && op !== 'read' && op !== 'subscribe') return fail('key');
  return tx(() => {
    tables();
    const row = q('SELECT rev,tag,updated,opened FROM boxes WHERE id=?',box)[0];
    if (op === 'stop') {
      q('INSERT OR REPLACE INTO boxes(id,rev) VALUES(?,-1)',box);
      q('DELETE FROM devices WHERE box=?',box);
      q('DELETE FROM pins WHERE box=?',box);
      return {ok:true};
    }
    /* pin = مصطفى بيحط الرقم السري للصندوق (بعد أول publish). taken = الرقم ده بتاع شريك تاني، والحسابات بتختار رقم غيره */
    if (op === 'pin') {
      if (!row || row.rev === -1) return fail('gone');
      if (!token(b.lookup) || typeof b.salt !== 'string' || !/^[\w-]{16,64}$/.test(b.salt) || !blob(b.wrapped, 400)) return fail('bad');
      const other = q('SELECT box FROM pins WHERE lookup=?', b.lookup)[0];
      if (other && other.box !== box) return fail('taken');
      q('DELETE FROM pins WHERE box=?', box);
      q('INSERT INTO pins VALUES(?,?,?,?)', b.lookup, box, b.salt, b.wrapped);
      return {ok:true};
    }
    if (row?.rev === -1 || (!row && op !== 'publish')) return fail('gone');
    if (op === 'read') {
      if (!row.opened || Date.now()-row.opened>60000) q('UPDATE boxes SET opened=? WHERE id=?',Date.now(),box);
      return {ok:true,updated:row.updated,data:b.tag === row.tag ? null : q('SELECT data FROM boxes WHERE id=?',box)[0].data,tag:row.tag};
    }
    if (op === 'subscribe') {
      if (!token(b.device) || !blob(b.data,8192)) return fail('device');
      if (q('SELECT id FROM devices WHERE box=? AND id<>?',box,b.device).length >= 10) return fail('limit');
      q('INSERT OR REPLACE INTO devices VALUES(?,?,?)',box,b.device,b.data);
      return {ok:true};
    }
    if (op === 'status') {
      const hour = Math.floor(now() / 3600000);
      const wrong = q('SELECT COALESCE(SUM(n),0) AS n FROM tries WHERE ip=? AND hour>?', '*', hour - 24)[0].n;
      return {ok:true,...row,pin:!!q('SELECT 1 FROM pins WHERE box=?',box).length,wrong};
    }
    if (op !== 'publish' || !Number.isSafeInteger(b.rev) || b.rev < 0 || !token(b.tag) || !blob(b.data,1600000)) return fail('bad');
    if (row && (b.rev < row.rev || (b.rev === row.rev && b.tag !== row.tag))) return fail('stale');
    if (row?.tag === b.tag) {
      q('UPDATE boxes SET rev=? WHERE id=?',b.rev,box);
      return {ok:true,changed:false};
    }
    const previous = row && q('SELECT data FROM boxes WHERE id=?',box)[0].data;
    q('INSERT OR REPLACE INTO boxes VALUES(?,?,?,?,?,?)',box,b.rev,b.tag,b.data,Date.now(),row?.opened || 0);
    return {ok:true,changed:true,previous,devices:q('SELECT data FROM devices WHERE box=?',box)};
  });
}
