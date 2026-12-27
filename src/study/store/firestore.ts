import { doc, getDoc, onSnapshot, runTransaction, setDoc, type DocumentData } from 'firebase/firestore';
import { db } from '../../firebase';
import type { AppState } from '../domain/types';
import { ConflictError, type StorageAdapter } from './storage';
import { cleanCourseLog, cleanMyLectures, cleanPrimer, cleanCoursePlan, cleanFitnessOS, cleanPlannerPrefs, cleanProductivity, cleanQuestionReviews, cleanLifePlan, cleanMoney, cleanQuestionTopics, cleanQuestions, cleanTimeBlocks, cleanTodos, migrate } from './schema';
import { absorbLegacy, dropsAnything, migrateLegacy, recordIds, staleNotice, withoutRecords } from './sync';
import { packState } from './pack';

/**
 * Syncs study state to the signed-in user's account. It lives in its own
 * document, beside (never inside) the Personal/Time data in `appData/main`.
 * State is stored as one JSON string: Firestore rejects `undefined` values and
 * nested arrays, both of which the study state may contain.
 *
 * The whole state is one document, so two tabs or devices would otherwise
 * overwrite each other and the one that saved last would win. Every save carries
 * a revision number and only lands on top of the revision this tab last saw;
 * otherwise it is refused with a `ConflictError` and the store replays its
 * unsaved changes on what the other side saved (see store/sync).
 *
 * Saves from one tab run one at a time, in order. Two overlapping saves could
 * otherwise land out of order and an older picture would overwrite a newer one.
 *
 * Every change is also kept in this browser (the "outbox") until the server has
 * it. Closing or reloading the page while a save is still on its way used to lose
 * that change; now the next load finds it in the outbox and saves it.
 *
 * Copies of the app opened before that existed (a phone tab, a tab never
 * reloaded) still overwrite `appData/ascend` with whatever stale copy they hold.
 * So state now lives in `appData/ascend2`, which they don't know about. On the
 * first load it starts from `appData/ascend`; after that, anything new an old
 * copy saves there is folded in by id (store/sync `absorbLegacy`) and nothing
 * it holds can overwrite this document.
 */
const DOC = 'ascend2';
const RETIRED = 'ascend';

/** A change not yet acknowledged by the server, kept in this browser. */
interface Outbox {
  /** The tab that made it. */
  by: string;
  /** The revision (and its save time) the change was made on top of. */
  base: number;
  baseAt: string;
  at: string;
  state: unknown;
  /** Records deleted in it that the server may still have. */
  deleted?: string[];
}

/** An outbox this old belongs to a tab that closed before its save went through. */
const ABANDONED_MS = 60_000;

/** Deleted records remembered in this browser, so a leftover outbox can't bring one back. */
const DELETED_KEEP = 2000;

/** Saves above this many bytes are getting close to Firestore's 1 MiB document limit. */
const SIZE_WARN = 750 * 1024;

export class FirestoreAdapter implements StorageAdapter {
  private pending: AppState | null = null;
  private timer: number | undefined;
  private waiters: { resolve: () => void; reject: (e: unknown) => void }[] = [];
  /** A save is on its way; the next one waits for it. */
  private writing = false;
  /**
   * Another device saved and what is queued here was made before it. The store rebases its
   * changes on that save and saves again; until then the stale picture must not be written.
   */
  private held = false;
  /** The revision of the document this tab last saw or saved, and when it was saved. */
  private rev = 0;
  private revAt = '';
  /** Tells this tab's own saves apart from another tab's in the live feed. */
  private readonly id = Math.random().toString(36).slice(2);
  /** The retired document's last save already folded in. */
  private seen = '';
  private notice: string | undefined;
  /** The records in the last state loaded or saved here, to see what each save deletes. */
  private known: Set<string> | null = null;
  /** Deleted here, not yet acknowledged by the server. */
  private deleted = new Set<string>();

  constructor(
    private uid: string,
    private delayMs = 500,
  ) {}

  private ref(name = DOC) {
    return doc(db, 'users', this.uid, 'appData', name);
  }

  private parse(data: DocumentData | undefined): unknown | null {
    const json = data?.json;
    return typeof json === 'string' ? JSON.parse(json) : null;
  }

  private revOf(data: DocumentData | undefined): number {
    return typeof data?.rev === 'number' ? data.rev : 0;
  }

  private savedAt(data: DocumentData | undefined): string {
    return typeof data?.savedAt === 'string' ? data.savedAt : '';
  }

  // ── Outbox ──

  private get boxPrefix() {
    return `ascend.outbox.${this.uid}.`;
  }

  private keepLocal(state: AppState) {
    try {
      const box: Outbox = { by: this.id, base: this.rev, baseAt: this.revAt, at: new Date().toISOString(), state, ...(this.deleted.size ? { deleted: [...this.deleted] } : {}) };
      window.localStorage.setItem(this.boxPrefix + this.id, JSON.stringify(box));
    } catch {
      // Storage full or blocked: the server save still runs; only the reload safety net is missing.
    }
  }

  /**
   * The latest Productivity plans, kept in this browser. A copy of the app from before they
   * existed saves without them; if that happens while no newer copy is open, the next load here
   * puts them back (see `load`).
   */
  private get plansKey() {
    return `ascend.plans.${this.uid}`;
  }

  /** The question log, kept the same way as the plans. */
  private get questionsKey() {
    return `ascend.questions.${this.uid}`;
  }

  private keepPlans(state: AppState) {
    try {
      if (state.productivity) window.localStorage.setItem(this.plansKey, JSON.stringify(state.productivity));
      if (state.questions) window.localStorage.setItem(this.questionsKey, JSON.stringify(state.questions));
      if (state.questionReviews) window.localStorage.setItem(this.questionsKey + '.reviews', JSON.stringify(state.questionReviews));
      if (state.questionTopics) window.localStorage.setItem(this.questionsKey + '.topics', JSON.stringify(state.questionTopics));
      if (state.money) window.localStorage.setItem(this.moneyKey, JSON.stringify(state.money));
      if (state.lifePlan) window.localStorage.setItem(this.moneyKey.replace('money', 'lifePlan'), JSON.stringify(state.lifePlan));
      if (state.todos) window.localStorage.setItem(this.todosKey, JSON.stringify(state.todos));
      if (state.timeBlocks) window.localStorage.setItem(this.todosKey + '.blocks', JSON.stringify(state.timeBlocks));
      if (state.plannerPrefs) window.localStorage.setItem(this.todosKey + '.prefs', JSON.stringify(state.plannerPrefs));
      if (state.fitnessOS) window.localStorage.setItem(this.fitnessOSKey, JSON.stringify(state.fitnessOS));
      if (state.coursePlan) window.localStorage.setItem(this.coursePlanKey, JSON.stringify(state.coursePlan));
      if (state.courseLog) window.localStorage.setItem(this.coursePlanKey + '.log', JSON.stringify(state.courseLog));
      if (state.myLectures) window.localStorage.setItem(this.coursePlanKey + '.mine', JSON.stringify(state.myLectures));
      if (state.primer) window.localStorage.setItem(this.coursePlanKey + '.primer', JSON.stringify(state.primer));
    } catch {
      /* storage full or blocked: the server copy is still there */
    }
  }

  private savedPlans(): AppState['productivity'] {
    try {
      const raw = window.localStorage.getItem(this.plansKey);
      return raw ? cleanProductivity(JSON.parse(raw)) : undefined;
    } catch {
      return undefined;
    }
  }

  private savedQuestions(): AppState['questions'] {
    try {
      const raw = window.localStorage.getItem(this.questionsKey);
      return raw ? cleanQuestions(JSON.parse(raw)) : undefined;
    } catch {
      return undefined;
    }
  }

  /** The to-do inbox, kept the same way as the plans. */
  private get todosKey() {
    return `ascend.todos.${this.uid}`;
  }

  /** FitnessOS tracking (Fitness tabs), kept the same way as the plans. */
  private get fitnessOSKey() {
    return `ascend.fitnessOS.${this.uid}`;
  }

  /** Course Plan scores and mocks, kept the same way as the plans. */
  private get coursePlanKey() {
    return `ascend.coursePlan.${this.uid}`;
  }

  private savedCoursePlan(): AppState['coursePlan'] {
    try {
      const raw = window.localStorage.getItem(this.coursePlanKey);
      return raw ? cleanCoursePlan(JSON.parse(raw)) : undefined;
    } catch {
      return undefined;
    }
  }

  private savedMyLectures(): AppState['myLectures'] {
    try {
      const raw = window.localStorage.getItem(this.coursePlanKey + '.mine');
      return raw ? cleanMyLectures(JSON.parse(raw)) : undefined;
    } catch {
      return undefined;
    }
  }

  private savedPrimer(): AppState['primer'] {
    try {
      const raw = window.localStorage.getItem(this.coursePlanKey + '.primer');
      return raw ? cleanPrimer(JSON.parse(raw)) : undefined;
    } catch {
      return undefined;
    }
  }

  private savedCourseLog(): AppState['courseLog'] {
    try {
      const raw = window.localStorage.getItem(this.coursePlanKey + '.log');
      return raw ? cleanCourseLog(JSON.parse(raw)) : undefined;
    } catch {
      return undefined;
    }
  }

  private savedFitnessOS(): AppState['fitnessOS'] {
    try {
      const raw = window.localStorage.getItem(this.fitnessOSKey);
      return raw ? cleanFitnessOS(JSON.parse(raw)) : undefined;
    } catch {
      return undefined;
    }
  }

  private savedPlannerPrefs(): AppState['plannerPrefs'] {
    try {
      const raw = window.localStorage.getItem(this.todosKey + '.prefs');
      return raw ? cleanPlannerPrefs(JSON.parse(raw)) : undefined;
    } catch {
      return undefined;
    }
  }

  private savedTimeBlocks(): AppState['timeBlocks'] {
    try {
      const raw = window.localStorage.getItem(this.todosKey + '.blocks');
      return raw ? cleanTimeBlocks(JSON.parse(raw)) : undefined;
    } catch {
      return undefined;
    }
  }

  private savedTodos(): AppState['todos'] {
    try {
      const raw = window.localStorage.getItem(this.todosKey);
      return raw ? cleanTodos(JSON.parse(raw)) : undefined;
    } catch {
      return undefined;
    }
  }

  private get moneyKey() {
    return `ascend.money.${this.uid}`;
  }

  private savedLifePlan(): AppState['lifePlan'] {
    try {
      const raw = window.localStorage.getItem(this.moneyKey.replace('money', 'lifePlan'));
      return raw ? cleanLifePlan(JSON.parse(raw)) : undefined;
    } catch {
      return undefined;
    }
  }

  private savedMoney(): AppState['money'] {
    try {
      const raw = window.localStorage.getItem(this.moneyKey);
      return raw ? cleanMoney(JSON.parse(raw)) : undefined;
    } catch {
      return undefined;
    }
  }

  private savedQuestionTopics(): AppState['questionTopics'] {
    try {
      const raw = window.localStorage.getItem(this.questionsKey + '.topics');
      return raw ? cleanQuestionTopics(JSON.parse(raw)) : undefined;
    } catch {
      return undefined;
    }
  }

  private savedQuestionReviews(): AppState['questionReviews'] {
    try {
      const raw = window.localStorage.getItem(this.questionsKey + '.reviews');
      return raw ? cleanQuestionReviews(JSON.parse(raw)) : undefined;
    } catch {
      return undefined;
    }
  }

  private dropLocal() {
    try {
      window.localStorage.removeItem(this.boxPrefix + this.id);
    } catch {
      /* nothing to do */
    }
  }

  private get deletedKey() {
    return `ascend.deleted.${this.uid}`;
  }

  private savedDeleted(): string[] {
    try {
      const list: unknown = JSON.parse(window.localStorage.getItem(this.deletedKey) ?? '[]');
      return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }

  /** Notes what this save deletes (and forgets what it brings back, e.g. a to-do returned to the inbox). */
  private noteDeleted(state: AppState) {
    const now = recordIds(state);
    const before = this.known;
    this.known = now;
    if (!before) return;
    const gone = [...before].filter((id) => !now.has(id));
    const back = new Set([...now].filter((id) => !before.has(id)));
    gone.forEach((id) => this.deleted.add(id));
    back.forEach((id) => this.deleted.delete(id));
    const old = this.savedDeleted();
    if (!gone.length && !old.some((id) => back.has(id))) return;
    try {
      window.localStorage.setItem(this.deletedKey, JSON.stringify([...new Set([...old.filter((id) => !back.has(id)), ...gone])].slice(-DELETED_KEEP)));
    } catch {
      /* storage full or blocked: the deletion itself is still saved */
    }
  }

  /** Outboxes left by tabs that closed or reloaded before their save went through. */
  private readOutboxes(): { key: string; box: Outbox }[] {
    const out: { key: string; box: Outbox }[] = [];
    try {
      const ls = window.localStorage;
      for (let k = 0; k < ls.length; k++) {
        const key = ls.key(k);
        if (!key?.startsWith(this.boxPrefix)) continue;
        try {
          const box = JSON.parse(ls.getItem(key) ?? '') as Outbox;
          if (box && typeof box.by === 'string' && typeof box.base === 'number' && box.state) out.push({ key, box });
          else ls.removeItem(key);
        } catch {
          ls.removeItem(key);
        }
      }
    } catch {
      /* storage unavailable */
    }
    return out.sort((a, b) => (a.box.at < b.box.at ? -1 : 1));
  }

  /**
   * Puts back what a closed tab never got to save. If nothing else was saved since that tab
   * last looked (or the last save was its own), its copy is simply the newest, unless taking it
   * would drop something the saved copy has (see dropsAnything). Otherwise the changes it made
   * after its last look are folded in by id, the same way as an old copy. Either way what it deleted
   * stays deleted, and nothing deleted since comes back from it.
   */
  private restore(state: AppState | null, docBy: unknown): { state: AppState | null; restored: boolean } {
    let restored = false;
    const since = new Set(this.savedDeleted());
    for (const { key, box } of this.readOutboxes()) {
      let mine: AppState;
      try {
        mine = withoutRecords(migrate(box.state), since);
      } catch {
        continue;
      }
      const deleted = new Set(Array.isArray(box.deleted) ? box.deleted : []);
      if (!state || ((this.rev === box.base || docBy === box.by) && !dropsAnything(state, mine, deleted))) {
        if (!state || JSON.stringify(mine) !== JSON.stringify(state)) restored = true;
        state = mine;
      } else {
        const base = withoutRecords(state, deleted);
        const merged = absorbLegacy(base, mine, box.baseAt);
        if (merged.added || recordIds(base).size < recordIds(state).size) restored = true;
        state = merged.state;
      }
      // A live tab keeps its own outbox until its save lands; only abandoned ones are cleared.
      if (Date.now() - Date.parse(box.at) > ABANDONED_MS) {
        try {
          window.localStorage.removeItem(key);
        } catch {
          /* ignore */
        }
      }
    }
    return { state, restored };
  }

  async load(): Promise<unknown | null> {
    const [snap, old] = await Promise.all([getDoc(this.ref()), getDoc(this.ref(RETIRED))]);
    const oldData = old.data();
    const oldRaw = this.parse(oldData);
    if (!snap.exists()) {
      // First load on this version: carry everything over, and save it to the new document straight away.
      this.seen = this.savedAt(oldData);
      if (oldRaw) void this.save(migrate(oldRaw)).catch(() => {});
      return oldRaw;
    }
    const data = snap.data();
    this.rev = this.revOf(data);
    this.revAt = this.savedAt(data);
    this.seen = typeof data.legacySeen === 'string' ? data.legacySeen : '';
    const raw = this.parse(data);
    let state: AppState | null = raw ? migrate(raw) : null;
    let changed = false;

    if (state && oldRaw && this.savedAt(oldData) > this.seen) {
      const { state: next, added } = absorbLegacy(state, migrateLegacy(oldRaw), this.seen);
      this.seen = this.savedAt(oldData);
      if (added) {
        this.notice = staleNotice(added);
        state = next;
        changed = true;
      }
    }

    const back = this.restore(state, data.by);
    if (back.restored) {
      state = back.state;
      changed = true;
      this.notice = 'Restored changes that were still saving when the app was last closed.';
    }

    // An older copy of the app saved without the plans: put back the ones this browser last saved.
    if (state && !state.productivity) {
      const plans = this.savedPlans();
      if (plans) {
        state = { ...state, productivity: plans };
        changed = true;
        this.notice = 'Restored your Productivity plans, which an older copy of the app saved without. Reload the app on your other tabs and devices.';
      }
    }
    if (state && !state.questions) {
      const questions = this.savedQuestions();
      if (questions) {
        state = { ...state, questions };
        changed = true;
        this.notice = 'Restored your questions, which an older copy of the app saved without. Reload the app on your other tabs and devices.';
      }
    }

    if (state && !state.questionReviews) {
      const questionReviews = this.savedQuestionReviews();
      if (questionReviews) {
        state = { ...state, questionReviews };
        changed = true;
        this.notice = 'Restored your question revisions, which an older copy of the app saved without. Reload the app on your other tabs and devices.';
      }
    }

    if (state && !state.lifePlan) {
      const lifePlan = this.savedLifePlan();
      if (lifePlan) {
        state = { ...state, lifePlan };
        changed = true;
        this.notice = 'Restored your life plan, which an older copy of the app saved without. Reload the app on your other tabs and devices.';
      }
    }

    if (state && !state.money) {
      const money = this.savedMoney();
      if (money) {
        state = { ...state, money };
        changed = true;
        this.notice = 'Restored your money tracker, which an older copy of the app saved without. Reload the app on your other tabs and devices.';
      }
    }

    if (state && !state.questionTopics) {
      const questionTopics = this.savedQuestionTopics();
      if (questionTopics) {
        state = { ...state, questionTopics };
        changed = true;
        this.notice = 'Restored your question topics, which an older copy of the app saved without. Reload the app on your other tabs and devices.';
      }
    }

    if (state && !state.todos) {
      const todos = this.savedTodos();
      if (todos) {
        state = { ...state, todos };
        changed = true;
        this.notice = 'Restored your to-do list, which an older copy of the app saved without. Reload the app on your other tabs and devices.';
      }
    }

    if (state && !state.timeBlocks) {
      const timeBlocks = this.savedTimeBlocks();
      if (timeBlocks) {
        state = { ...state, timeBlocks };
        changed = true;
        this.notice = 'Restored your time blocks, which an older copy of the app saved without. Reload the app on your other tabs and devices.';
      }
    }

    if (state && !state.plannerPrefs) {
      const plannerPrefs = this.savedPlannerPrefs();
      if (plannerPrefs) {
        state = { ...state, plannerPrefs };
        changed = true;
        this.notice = 'Restored your day templates, which an older copy of the app saved without. Reload the app on your other tabs and devices.';
      }
    }

    if (state && !state.fitnessOS) {
      const fitnessOS = this.savedFitnessOS();
      if (fitnessOS) {
        state = { ...state, fitnessOS };
        changed = true;
        this.notice = 'Restored your fitness log, which an older copy of the app saved without. Reload the app on your other tabs and devices.';
      }
    }

    if (state && !state.coursePlan) {
      const coursePlan = this.savedCoursePlan();
      if (coursePlan) {
        state = { ...state, coursePlan };
        changed = true;
        this.notice = 'Restored your System Design scores, which an older copy of the app saved without. Reload the app on your other tabs and devices.';
      }
    }

    if (state && !state.courseLog) {
      const courseLog = this.savedCourseLog();
      if (courseLog) {
        state = { ...state, courseLog };
        changed = true;
        this.notice = 'Restored your lecture progress, which an older copy of the app saved without. Reload the app on your other tabs and devices.';
      }
    }

    if (state && !state.myLectures) {
      const myLectures = this.savedMyLectures();
      if (myLectures) {
        state = { ...state, myLectures };
        changed = true;
        this.notice = 'Restored the lectures you added, which an older copy of the app saved without. Reload the app on your other tabs and devices.';
      }
    }

    if (state && !state.primer) {
      const primer = this.savedPrimer();
      if (primer) {
        state = { ...state, primer };
        changed = true;
        this.notice = 'Restored your System Design Primer reading, which an older copy of the app saved without. Reload the app on your other tabs and devices.';
      }
    }

    // Everything is one Firestore document, which holds at most 1 MiB: warn well before that.
    const size = new Blob([JSON.stringify(state ? packState(state) : (raw ?? null))]).size;
    if (size > SIZE_WARN && !this.notice) this.notice = `Your data is ${Math.round(size / 1024)} KB of the 1,024 KB one save can hold. It still saves, but it’s time to move some of it into its own document: ask for it to be split.`;

    this.known = state && recordIds(state);
    if (changed && state) void this.save(state).catch(() => {});
    return changed ? state : raw;
  }

  /** A message for the player from the last load, once. */
  takeNotice(): string | undefined {
    const n = this.notice;
    this.notice = undefined;
    return n;
  }

  hasUnsaved(): boolean {
    return !!this.pending || this.writing;
  }

  /** Rapid actions coalesce into one write; every caller learns how it went. */
  save(state: AppState): Promise<void> {
    this.pending = state;
    // The store saves again only after rebasing on whatever arrived, so this picture is current.
    this.held = false;
    this.noteDeleted(state);
    this.keepLocal(state);
    this.keepPlans(state);
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.write(), this.delayMs);
    return new Promise((resolve, reject) => this.waiters.push({ resolve, reject }));
  }

  /**
   * Another device's save arrived. Whatever is queued was made before it, so it is dropped
   * (never written over that save); the store rebases its changes on it and saves again, and
   * the callers still waiting learn the outcome from that save.
   */
  private hold() {
    if (!this.pending) return;
    this.pending = null;
    this.held = true;
    window.clearTimeout(this.timer);
  }

  flush(): void {
    window.clearTimeout(this.timer);
    void this.write();
  }

  private async write() {
    // One save at a time: the one in flight starts the next when it ends.
    if (this.writing || this.held || !this.pending) return;
    const state = this.pending;
    const waiters = this.waiters;
    this.pending = null;
    this.waiters = [];
    this.writing = true;
    // Fixed before the request: a save from another device arriving meanwhile must not make this one look current.
    const base = this.rev;
    const at = new Date().toISOString();
    // Cards are saved packed (store/pack): the whole state no longer fits in one document otherwise.
    const json = JSON.stringify(packState(state));
    try {
      const rev = await runTransaction(db, async (tx) => {
        const data = (await tx.get(this.ref())).data();
        const remoteRev = this.revOf(data);
        // This very save already landed (its reply got lost and the transaction retried).
        if (data?.by === this.id && data?.savedAt === at) return remoteRev;
        // Someone else saved since this tab last looked: never write over it.
        if (remoteRev !== base) throw new ConflictError(this.parse(data), remoteRev);
        tx.set(this.ref(), { json, savedAt: at, rev: remoteRev + 1, by: this.id, legacySeen: this.seen });
        return remoteRev + 1;
      });
      if (rev > this.rev) {
        this.rev = rev;
        this.revAt = at;
      }
      if (!this.pending) {
        this.deleted.clear();
        this.dropLocal();
      }
      waiters.forEach((w) => w.resolve());
    } catch (e) {
      if (e instanceof ConflictError) {
        // Already seen through the live feed? Then the store has rebased and re-saved; nothing to hold.
        e.fresh = e.rev > this.rev;
        if (e.fresh) {
          this.rev = e.rev;
          this.hold();
        }
        waiters.forEach((w) => w.reject(e));
      } else {
        waiters.forEach((w) => w.reject(new Error(describe(e))));
      }
    } finally {
      this.writing = false;
      if (this.pending && !this.held) {
        window.clearTimeout(this.timer);
        void this.write();
      }
    }
  }

  /**
   * Another tab or device saved: hand over what it saved (our own saves are skipped). An old
   * copy of the app saving to the retired document is handed over separately, to fold in.
   */
  subscribe(onRemote: (raw: unknown) => void, onRetired?: (raw: unknown, since: string) => void): () => void {
    const stop = onSnapshot(
      this.ref(),
      (snap) => {
        const data = snap.data();
        if (!data || data.by === this.id) return;
        const rev = this.revOf(data);
        if (rev <= this.rev) return;
        this.rev = rev;
        this.revAt = this.savedAt(data);
        this.hold();
        onRemote(this.parse(data));
      },
      (err) => console.warn('Live sync paused', err),
    );
    const stopRetired = onSnapshot(
      this.ref(RETIRED),
      (snap) => {
        const data = snap.data();
        const at = this.savedAt(data);
        if (!onRetired || !data || at <= this.seen) return;
        const since = this.seen;
        this.seen = at;
        onRetired(this.parse(data), since);
      },
      (err) => console.warn('Live sync paused', err),
    );
    return () => {
      stop();
      stopRetired();
    };
  }

  async clear(): Promise<void> {
    await setDoc(this.ref(), { json: null, savedAt: new Date().toISOString(), rev: this.rev + 1, by: this.id, legacySeen: this.seen });
    this.rev += 1;
    this.dropLocal();
  }
}

/** The real reason a save failed, so a rules or network problem is visible rather than generic. */
function describe(e: unknown): string {
  const code = typeof e === 'object' && e && 'code' in e ? String((e as { code: unknown }).code) : '';
  const msg = e instanceof Error ? e.message : '';
  if (/offline|network|unavailable/i.test(code + msg)) return 'You appear to be offline.';
  if (/permission/i.test(code)) return 'Your account isn’t allowed to save this (permission denied).';
  return `Could not sync to your account${code ? ` (${code})` : ''}.`;
}
