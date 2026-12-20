// R1-only engineering prototype. No network, Telegram API, or runtime integration.
// The versioned compareAndSet contract is an IDEAL store, not a claim about CloudStorage.
const COINS = Object.freeze(["gold", "goose", "cat"]);
const FORMAT = 1;
const validAccount = id => Number.isSafeInteger(id) && id > 0;
const integer = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max;
const writerOK = id => typeof id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(id);
const fail = reason => { throw new TypeError(reason); };
function validDay(day) {
  if (day === "") return true;
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(day + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

// Reject malformed, foreign-version or impossible state, rather than silently
// removing rights. Canonical order makes repeated merges byte-equivalent.
export function normalizeR1(snapshot) {
  if (!snapshot || snapshot.format !== FORMAT || !validAccount(snapshot.accountId)) fail("Invalid format/account");
  if (!Array.isArray(snapshot.unlocked) || !snapshot.unlocked.includes("gold") ||
      new Set(snapshot.unlocked).size !== snapshot.unlocked.length ||
      [...snapshot.unlocked].some(id => !COINS.includes(id))) fail("Invalid unlocks");
  const unlocked = COINS.filter(id => snapshot.unlocked.includes(id));
  const {day, used, step, selection} = snapshot;
  const maxStep = unlocked.length === 1 ? 3 : unlocked.length === 2 ? 44 : 0;
  if (!validDay(day) || !integer(used, 0, 12) || !integer(step, 0, maxStep) ||
      (day === "" && (used !== 0 || step !== 0 || unlocked.length !== 1))) fail("Invalid progress");
  if (!selection || !unlocked.includes(selection.id) ||
      !integer(selection.serial, 0, Number.MAX_SAFE_INTEGER) || !writerOK(selection.writer)) fail("Invalid selection");
  return {
    format: FORMAT, accountId: snapshot.accountId, unlocked, day, used, step,
    selection: {id: selection.id, serial: selection.serial, writer: selection.writer}
  };
}

// Import the existing local QA album into the prototype, never a guest.
// Legacy non-gold choice beats untouched legacy gold; prior explicit gold
// versus default gold cannot be distinguished without selection metadata.
export function snapshotFromAlbum(accountId, album, writer) {
  if (!album) fail("Missing album");
  return normalizeR1({
    format: FORMAT, accountId, unlocked: album.unlocked, day: album.day,
    used: album.used, step: album.step,
    selection: {id: album.selected, serial: album.selected === "gold" ? 0 : 1, writer}
  });
}
export function albumFromSnapshot(snapshot) {
  const a = normalizeR1(snapshot);
  return {selected: a.selection.id, unlocked: a.unlocked, day: a.day, used: a.used, step: a.step};
}
export function chooseR1(snapshot, id, writer) {
  const a = normalizeR1(snapshot);
  if (!a.unlocked.includes(id) || !writerOK(writer) || a.selection.serial === Number.MAX_SAFE_INTEGER)
    fail("Cannot select coin");
  return {...a, selection: {id, serial: a.selection.serial + 1, writer}};
}

function greaterSelection(a, b) {
  if (a.serial !== b.serial) return a.serial > b.serial ? a : b;
  if (a.writer !== b.writer) return a.writer > b.writer ? a : b;
  return a.id >= b.id ? a : b; // deterministic even if a writer/revision collision occurs
}
export function mergeR1(left, right) {
  const a = normalizeR1(left), b = normalizeR1(right);
  if (a.accountId !== b.accountId) fail("Different accounts");
  const unlocked = COINS.filter(id => a.unlocked.includes(id) || b.unlocked.includes(id));
  const day = a.day > b.day ? a.day : b.day;
  const used = Math.max(a.day === day ? a.used : 0, b.day === day ? b.used : 0);
  // Never add independently spent attempts. Older unlock stage cannot advance
  // the newer pity counter. A completed set stops counting forever in R1.
  const step = unlocked.length === COINS.length ? 0 :
    Math.max(a.unlocked.length === unlocked.length ? a.step : 0,
             b.unlocked.length === unlocked.length ? b.step : 0);
  return normalizeR1({format: FORMAT, accountId: a.accountId, unlocked, day, used, step,
    selection: greaterSelection(a.selection, b.selection)});
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Fake, versioned account-scoped storage only. This deliberately models a CAS
// primitive; a plain read+set implementation must NOT be substituted for it.
export function createMemoryR1Store() {
  const records = new Map();
  return {
    async read(accountId) {
      if (!validAccount(accountId)) fail("Invalid account");
      const record = records.get(accountId);
      return record ? structuredClone(record) : {version: 0, value: null};
    },
    async compareAndSet(accountId, expectedVersion, value) {
      if (!validAccount(accountId) || !integer(expectedVersion, 0, Number.MAX_SAFE_INTEGER - 1))
        fail("Invalid CAS request");
      const next = normalizeR1(value);
      if (next.accountId !== accountId) fail("Different accounts");
      const previous = records.get(accountId);
      if ((previous?.version ?? 0) !== expectedVersion) return false;
      records.set(accountId, {version: expectedVersion + 1, value: next});
      return true;
    }
  };
}

function remoteRecord(record, accountId) {
  if (!record || !integer(record.version, 0, Number.MAX_SAFE_INTEGER - 1)) fail("Invalid remote version");
  if (record.value === null && record.version === 0) return record;
  if (record.version === 0 || record.value === null) fail("Invalid remote record");
  const value = normalizeR1(record.value);
  if (value.accountId !== accountId) fail("Different remote account");
  return {version: record.version, value};
}

// Caller supplies a synchronous session view + apply callback. Epoch changes
// on every account transition, even A -> B -> A. The prototype never guesses
// identity. On error no local apply. On an already submitted write, remote
// completion may occur for the original account, never for the new account.
// Local progress during a write is merged before applying; pending means
// another sync is required to upload that newer merged progress.
export async function synchronizeR1({store, getContext, applySnapshot, maxRetries = 3}) {
  if (!integer(maxRetries, 1, 10)) fail("Invalid retry limit");
  const start = getContext();
  if (!start || !validAccount(start.snapshot?.accountId) || start.epoch == null)
    return {status: "inactive", attempts: 0};
  const accountId = start.snapshot.accountId, epoch = start.epoch;
  try { normalizeR1(start.snapshot); } catch {return {status: "invalid-local", attempts: 0};}
  const current = () => {
    const view = getContext();
    return view?.epoch === epoch && view.snapshot?.accountId === accountId ? normalizeR1(view.snapshot) : null;
  };
  for (let attempts = 1; attempts <= maxRetries; attempts++) {
    let raw;
    try { raw = await store.read(accountId); }
    catch {return {status: "unavailable", attempts};}
    let local;
    try { local = current(); } catch {return {status: "invalid-local", attempts};}
    if (!local) return {status: "cancelled", attempts};
    let remote;
    try { remote = remoteRecord(raw, accountId); } catch {return {status: "invalid-remote", attempts};}
    const merged = remote.value ? mergeR1(local, remote.value) : local;
    if (!remote.value || !same(remote.value, merged)) {
      let accepted;
      try { accepted = await store.compareAndSet(accountId, remote.version, merged); }
      catch {return {status: "unavailable", attempts};}
      try { local = current(); } catch {return {status: "invalid-local", attempts};}
      if (!local) return {status: "cancelled", attempts};
      if (accepted === false) continue;
      if (accepted !== true) return {status: "unavailable", attempts};
    }
    const final = mergeR1(local, merged);
    applySnapshot(final); // synchronous; caller must respect the captured session
    return {status: same(final, merged) ? "synced" : "pending", attempts};
  }
  return {status: "conflict", attempts: maxRetries};
}
