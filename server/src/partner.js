/* صندوق الشريك على سيرفر المصنع: بيخزن الملخص المتشفر بس (مش بيقدر يفكه)، واشتراكات الإشعار متشفرة كمان.
   read/subscribe لأي حد معاه رقم الصندوق، والباقي (publish/status/stop) بتذكرة المصنع بس (الفحص في index.js). stop نهائي. */
// Only the worker can assert owner after checking the factory ticket.
// Synchronous transaction serializes publishes, device registration and revocation.
export function mailbox({q, tx}, b, owner = false) {
  const fail = error => ({ok:false, error});
  const {box, op} = b;
  const token = x => typeof x === 'string' && /^[\w-]{43}$/.test(x);
  const blob = (x, n) => typeof x === 'string' && x.length >= 40 && x.length <= n && /^[A-Za-z0-9+/]+=*$/.test(x);
  if (!token(box)) return fail('box');
  if (!owner && op !== 'read' && op !== 'subscribe') return fail('key');
  return tx(() => {
    q('CREATE TABLE IF NOT EXISTS boxes (id TEXT PRIMARY KEY, rev INTEGER, tag TEXT, data TEXT, updated INTEGER, opened INTEGER DEFAULT 0)');
    q('CREATE TABLE IF NOT EXISTS devices (box TEXT, id TEXT, data TEXT, PRIMARY KEY(box,id))');
    const row = q('SELECT rev,tag,updated,opened FROM boxes WHERE id=?',box)[0];
    if (op === 'stop') {
      q('INSERT OR REPLACE INTO boxes(id,rev) VALUES(?,-1)',box);
      q('DELETE FROM devices WHERE box=?',box);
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
    if (op === 'status') return {ok:true,...row};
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
