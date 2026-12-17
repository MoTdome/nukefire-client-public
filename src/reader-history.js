(function attachReaderHistory(root, factory) {
  const exported = factory();
  if (typeof module === 'object' && module.exports) module.exports = exported;
  if (root) root.NukeFireReaderHistory = exported;
})(typeof window !== 'undefined' ? window : globalThis, function createReaderHistoryApi() {
  'use strict';

  const DEFAULT_MAX_ENTRIES_PER_CATEGORY = 5000;
  const DEFAULT_MAX_CHARACTERS_PER_CATEGORY = 1_000_000;
  const HISTORY_LOW_WATER_RATIO = 0.875;

  const CORE_CATEGORIES = Object.freeze([
    Object.freeze({ id: 'main', label: 'Main Output', speechPolicy: 'queue', always: true }),
    Object.freeze({ id: 'rooms', label: 'Rooms', speechPolicy: 'replace', always: false }),
    Object.freeze({ id: 'combat', label: 'Combat', speechPolicy: 'queue', always: false }),
    Object.freeze({ id: 'damage', label: 'Damage', speechPolicy: 'interrupt', always: false }),
    Object.freeze({ id: 'client-reader', label: 'Client Reader', speechPolicy: 'quiet', always: false })
  ]);
  const NAVIGATION_PRIORITY = Object.freeze(['main', 'comm:gossip', 'comm:ssf', 'comm:tell']);
  const NAVIGATION_PRIORITY_INDEX = new Map(NAVIGATION_PRIORITY.map((id, index) => [id, index]));

  function positiveInteger(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? Math.floor(number) : fallback;
  }

  function cleanId(value) {
    return String(value || '').trim().toLocaleLowerCase().replace(/[^a-z0-9:_-]+/gu, '-').replace(/^-+|-+$/gu, '');
  }

  function cleanLabel(value, fallback = 'History') {
    return String(value || fallback).replace(/[\u0000-\u001f\u007f]/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, 80) || fallback;
  }

  function cleanText(value) {
    return String(value ?? '').replaceAll('\r', '').replace(/[\u0000\u0008\u000b\u000c\u007f]/gu, '').trim();
  }

  function normalizePolicy(value) {
    const policy = String(value || '').trim().toLocaleLowerCase();
    return ['queue', 'interrupt', 'replace', 'quiet'].includes(policy) ? policy : 'queue';
  }

  // Keep user definitions bounded and literal: no untrusted regular expressions on the hot path.
  function normalizeCategoryPreferences(value = {}) {
    const custom = [];
    const seen = new Set();
    for (const item of Array.isArray(value?.custom) ? value.custom.slice(0, 64) : []) {
      const id = cleanId(item?.id);
      if (!/^custom:[a-z0-9_-]{1,64}$/u.test(id) || seen.has(id)) continue;
      const label = cleanLabel(item.label, id.slice(7));
      const patterns = [...new Set((Array.isArray(item.patterns) ? item.patterns.slice(0, 16) : [])
        .map(pattern => String(pattern ?? '').trim().slice(0, 256)).filter(Boolean))];
      seen.add(id);
      custom.push({ id, label, patterns });
    }
    const ids = list => [...new Set((Array.isArray(list) ? list.slice(0, 256) : []).map(cleanId).filter(id => id && id.length <= 80 && id !== 'main'))];
    return { custom, hidden: ids(value?.hidden).filter(id => !id.startsWith('custom:') || seen.has(id)), order: ids(value?.order) };
  }

  // Commands are explicit player operations; no regex or additional per-line work.
  function planReviewCategoryChange(value, choices, operation, args = []) {
    const prefs = normalizeCategoryPreferences(value);
    const fail = message => ({ ok: false, message });
    const success = (message, id) => ({ ok: true, message, id, prefs });
    const key = text => String(text || '').trim().toLowerCase();
    const valid = (text, max) => typeof text === 'string' && text.trim().length > 0 && text.length <= max && !/[\u0000-\u001f\u007f]/u.test(text);
    const resolve = name => {
      const exact = choices.find(item => key(item.id) === key(name));
      if (exact) return exact;
      const matches = choices.filter(item => key(item.label) === key(name));
      return matches.length === 1 ? matches[0] : null;
    };
    const [name, arg] = args;
    if (operation === 'add') {
      if (!valid(name, 80) || (arg !== undefined && !valid(arg, 256))) return fail('Enter a category name and optionally one matching phrase.');
      if (choices.some(item => key(item.label) === key(name) || key(item.id) === key(name))) return fail('A category with that name already exists.');
      if (prefs.custom.length >= 64) return fail('Maximum 64 custom categories.');
      let n = 1;
      while (prefs.custom.some(item => item.id === `custom:review-${n}`)) n++;
      const id = `custom:review-${n}`;
      prefs.custom.push({ id, label: name.trim(), patterns: arg ? [arg.trim()] : [] });
      return success(`${name} created. Add matching phrases with review match.`, id);
    }
    const selected = resolve(name);
    if (!selected) return fail('Category not found or ambiguous. Use review list for exact names and IDs.');
    const id = selected.id;
    const custom = prefs.custom.find(item => item.id === id);
    if (operation === 'matches') return { ok: !!custom, message: custom ? `${custom.label}: ${custom.patterns.length ? custom.patterns.join('; ') : 'No matching phrases.'}` : 'Only custom categories have matching phrases.' };
    if (operation === 'hide' || operation === 'show') {
      if (id === 'main') return fail('Main Output is permanent.');
      prefs.hidden = prefs.hidden.filter(key => key !== id);
      if (operation === 'hide') prefs.hidden.push(id);
      return success(`${selected.label} ${operation === 'hide' ? 'hidden. History retained.' : 'shown.'}`, id);
    }
    if (operation === 'move') {
      if (id === 'main') return fail('Main Output remains first.');
      const order = choices.map(item => item.id).filter(key => key !== 'main' && key !== id);
      const position = Number(arg);
      if (!Number.isInteger(position) || position < 2 || position > order.length + 2) return fail('Enter a category position from 2 to the category count.');
      order.splice(position - 2, 0, id);
      prefs.order = order;
      return success(`${selected.label} moved to position ${position}.`, id);
    }
    if (!custom) return fail('Only custom categories can be renamed, matched or removed.');
    if (operation === 'rename') {
      if (!valid(arg, 80) || choices.some(item => item.id !== id && (key(item.label) === key(arg) || key(item.id) === key(arg)))) return fail('Enter a unique category name up to 80 characters.');
      custom.label = arg.trim();
      return success(`Renamed to ${custom.label}.`, id);
    }
    if (operation === 'match' || operation === 'unmatch') {
      if (!valid(arg, 256)) return fail('Enter a literal matching phrase of up to 256 characters.');
      const existing = custom.patterns.some(pattern => key(pattern) === key(arg));
      if (operation === 'match' && !existing) {
        if (custom.patterns.length >= 16) return fail('Maximum 16 phrases per category.');
        custom.patterns.push(arg.trim());
      }
      if (operation === 'unmatch') custom.patterns = custom.patterns.filter(pattern => key(pattern) !== key(arg));
      return success(`${custom.label}: phrase ${operation === 'match' ? (existing ? 'already present' : 'added') : (existing ? 'removed' : 'not found')}.`, id);
    }
    if (operation === 'remove') {
      if (arg !== 'confirm') return fail(`Deletion removes ${custom.label} and its history in all sessions. Repeat with confirm to delete.`);
      prefs.custom = prefs.custom.filter(item => item.id !== id);
      prefs.hidden = prefs.hidden.filter(key => key !== id);
      prefs.order = prefs.order.filter(key => key !== id);
      return success(`${custom.label} deleted.`, 'main');
    }
    return fail('Unknown category operation. Use review help.');
  }

  class ReaderHistory {
    constructor(options = {}) {
      this.maxEntriesPerCategory = positiveInteger(options.maxEntriesPerCategory, DEFAULT_MAX_ENTRIES_PER_CATEGORY);
      this.maxCharactersPerCategory = positiveInteger(options.maxCharactersPerCategory, DEFAULT_MAX_CHARACTERS_PER_CATEGORY);
      this.categories = new Map();
      this.order = [];
      this.entries = new Map();
      this.characters = new Map();
      this.cursorSeq = new Map();
      this.readSeq = new Map();
      this.activeCursors = new Set();
      this.nextSeq = 1;
      this.selectedId = 'main';
      this.hiddenCategories = new Set();
      this.categoryRanks = new Map();
      this.customMatchers = [];
      for (const category of CORE_CATEGORIES) this.ensureCategory(category.id, category);
      this.configureCategories(options.categoryPreferences);
    }

    configureCategories(value) {
      const prefs = normalizeCategoryPreferences(value);
      const wanted = new Set(prefs.custom.map(item => item.id));
      for (const id of [...this.categories.keys()]) {
        if (!id.startsWith('custom:') || wanted.has(id)) continue;
        this.clear(id);
        this.categories.delete(id);
        this.entries.delete(id);
        this.characters.delete(id);
        this.order = this.order.filter(key => key !== id);
      }
      this.hiddenCategories = new Set(prefs.hidden);
      this.categoryRanks = new Map(prefs.order.map((id, index) => [id, index]));
      this.customMatchers = prefs.custom.map(item => {
        this.ensureCategory(item.id, { label: item.label, speechPolicy: 'quiet' });
        return { id: item.id, patterns: item.patterns.map(pattern => pattern.toLowerCase()) };
      }).filter(item => item.patterns.length);
      if (!this.categories.has(this.selectedId) || this.hiddenCategories.has(this.selectedId)) this.selectedId = 'main';
      return prefs;
    }

    ensureCategory(idValue, options = {}) {
      const id = cleanId(idValue);
      if (!id) return null;
      const existing = this.categories.get(id);
      const category = Object.freeze({
        id,
        label: cleanLabel(options.label, existing?.label || id),
        speechPolicy: normalizePolicy(options.speechPolicy || existing?.speechPolicy),
        always: options.always === true || existing?.always === true
      });
      this.categories.set(id, category);
      if (!this.order.includes(id)) this.order.push(id);
      if (!this.entries.has(id)) this.entries.set(id, []);
      if (!this.characters.has(id)) this.characters.set(id, 0);
      return category;
    }

    append(categoryId, value, options = {}) {
      const text = cleanText(value);
      if (!text) return null;
      const category = this.ensureCategory(categoryId, options);
      if (!category) return null;
      const entries = this.entries.get(category.id);
      const entry = Object.freeze({
        seq: this.nextSeq++,
        text,
        timestamp: Math.max(0, Number(options.timestamp) || Date.now()),
        source: String(options.source || '').slice(0, 80)
      });
      entries.push(entry);
      this.characters.set(category.id, (this.characters.get(category.id) || 0) + text.length);
      if (options.markRead === true) this.readSeq.set(category.id, entry.seq);
      this._trim(category.id);
      if (category.id === 'main' && options.source === 'terminal' && this.customMatchers.length) {
        const lower = text.toLowerCase();
        for (const item of this.customMatchers) {
          if (item.patterns.some(pattern => lower.includes(pattern))) {
            this.append(item.id, text, { source: 'custom:terminal', timestamp: entry.timestamp });
          }
        }
      }
      return entry;
    }

    clear(categoryId = '') {
      const id = cleanId(categoryId);
      if (id) {
        if (!this.categories.has(id)) return false;
        this.entries.set(id, []);
        this.characters.set(id, 0);
        this.cursorSeq.delete(id);
        this.readSeq.delete(id);
        this.activeCursors.delete(id);
        return true;
      }
      for (const key of this.order) {
        this.entries.set(key, []);
        this.characters.set(key, 0);
      }
      this.cursorSeq.clear();
      this.readSeq.clear();
      this.activeCursors.clear();
      this.selectedId = 'main';
      return true;
    }

    selectedCategory() {
      return this.categories.get(this.selectedId) || this.categories.get('main') || null;
    }

    availableCategories(options = {}) {
      const includeEmpty = options.includeEmpty === true;
      return this.order
        .map((id, index) => ({ category: this.categories.get(id), index }))
        .filter((entry) => Boolean(entry.category) && (options.includeHidden === true || !this.hiddenCategories.has(entry.category.id)))
        .filter((entry) => includeEmpty || entry.category.always || entry.category.id.startsWith('custom:') || (this.entries.get(entry.category.id)?.length || 0) > 0)
        .sort((left, right) => {
          if (left.category.id === 'main') return -1;
          if (right.category.id === 'main') return 1;
          const leftRank = this.categoryRanks.get(left.category.id) ?? Infinity;
          const rightRank = this.categoryRanks.get(right.category.id) ?? Infinity;
          if (leftRank !== rightRank) return leftRank < rightRank ? -1 : 1;
          const leftPriority = NAVIGATION_PRIORITY_INDEX.get(left.category.id);
          const rightPriority = NAVIGATION_PRIORITY_INDEX.get(right.category.id);
          if (leftPriority !== undefined || rightPriority !== undefined) {
            if (leftPriority === undefined) return 1;
            if (rightPriority === undefined) return -1;
            return leftPriority - rightPriority;
          }
          return left.index - right.index;
        })
        .map((entry) => entry.category);
    }

    select(categoryId, options = {}) {
      const id = cleanId(categoryId);
      const category = this.categories.get(id);
      if (!category) return null;
      if (options.requireAvailable !== false) {
        const available = this.availableCategories({ includeEmpty: options.includeEmpty === true });
        if (!available.some((entry) => entry.id === id)) return null;
      }
      this.selectedId = id;
      return this.categoryStatus(id);
    }

    selectNext(direction = 1, options = {}) {
      const categories = this.availableCategories({ includeEmpty: options.includeEmpty === true });
      if (!categories.length) return null;
      let index = categories.findIndex((category) => category.id === this.selectedId);
      const step = Number(direction) < 0 ? -1 : 1;
      if (index < 0) {
        index = step < 0 ? categories.length - 1 : 0;
      } else {
        index = (index + step + categories.length) % categories.length;
      }
      this.selectedId = categories[index].id;
      return this.categoryStatus(this.selectedId);
    }

    categoryStatus(categoryId = this.selectedId) {
      const id = cleanId(categoryId) || this.selectedId;
      const category = this.categories.get(id);
      if (!category) return null;
      const entries = this.entries.get(id) || [];
      const count = entries.length;
      const readThrough = Number(this.readSeq.get(id)) || 0;
      const unread = entries.reduce((total, entry) => total + (entry.seq > readThrough ? 1 : 0), 0);
      return Object.freeze({
        id,
        label: category.label,
        count,
        unread,
        speechPolicy: category.speechPolicy,
        selected: id === this.selectedId
      });
    }

    current(categoryId = this.selectedId) {
      return this._navigate(categoryId, 'current');
    }

    previous(categoryId = this.selectedId) {
      return this._navigate(categoryId, 'previous');
    }

    next(categoryId = this.selectedId) {
      return this._navigate(categoryId, 'next');
    }

    latest(categoryId = this.selectedId) {
      return this._navigate(categoryId, 'latest');
    }

    oldest(categoryId = this.selectedId) {
      return this._navigate(categoryId, 'oldest');
    }

    move(offset = 0, categoryId = this.selectedId) {
      const id = cleanId(categoryId) || this.selectedId;
      const entries = this.entries.get(id) || [];
      if (!entries.length) return null;
      const step = Number(offset);
      if (!Number.isInteger(step) || step === 0) return this.current(id);
      const start = this.activeCursors.has(id) ? this._index(id, entries) : entries.length - 1;
      return this._result(id, start + step, true);
    }

    recall(n = 1, categoryId = this.selectedId) {
      const id = cleanId(categoryId) || this.selectedId;
      const count = Number(n);
      const entries = this.entries.get(id) || [];
      if (!Number.isInteger(count) || count < 1 || count > 9 || entries.length < count) return null;
      return this._result(id, entries.length - count, false);
    }

    search(phrase, categoryId = this.selectedId) {
      const id = cleanId(categoryId) || this.selectedId;
      const needle = String(phrase || '').trim().toLowerCase();
      if (!needle || needle.length > 256 || this.hiddenCategories.has(id)) return null;
      const entries = this.entries.get(id) || [];
      for (let i = entries.length - 1; i >= 0; i--) {
        if (entries[i].text.toLowerCase().includes(needle)) return this._result(id, i, true);
      }
      return null;
    }

    // Explicit bookmark operations only. Never move/read a cursor just to
    // capture an entry; a stale cursor must not silently save a different line.
    bookmarkPosition() {
      return { categoryId: this.selectedId, seq: this.activeCursors.has(this.selectedId) ? this.cursorSeq.get(this.selectedId) : null };
    }

    bookmarkCapture(categoryId = this.selectedId, options = {}) {
      const id = cleanId(categoryId) || this.selectedId;
      if (!this.categories.has(id) || this.hiddenCategories.has(id)) return null;
      const entries = this.entries.get(id) || [];
      const eligible = entry => entry && !['client:bookmark-command', 'client-reader:bookmark-command'].includes(entry.source);
      let index = entries.length - 1;
      if (!options.latest && this.activeCursors.has(id)) {
        index = entries.findIndex(e => e.seq === this.cursorSeq.get(id));
        if (!eligible(entries[index])) return null;
      } else {
        while (index >= 0 && !eligible(entries[index])) index--;
      }
      if (index < 0) return null;
      return {
        entry: this._result(id, index, false),
        before: entries.slice(Math.max(0,index-2),index).filter(eligible),
        after: entries.slice(index+1,index+3).filter(eligible)
      };
    }

    bookmarkEntry(categoryId, seq, move = false) {
      const id = cleanId(categoryId);
      if (!this.categories.has(id) || this.hiddenCategories.has(id) || !Number.isSafeInteger(seq)) return null;
      const entries = this.entries.get(id) || [];
      const index = entries.findIndex(e => e.seq === seq);
      if (index < 0) return null;
      if (move) this.selectedId = id;
      return this._result(id,index,move);
    }

    restoreBookmarkPosition(position) {
      const id = cleanId(position?.categoryId);
      if (!this.categories.has(id) || this.hiddenCategories.has(id)) return null;
      if (position.seq !== null) {
        const entry = this.bookmarkEntry(id, position.seq);
        if (!entry) return null;
        this.selectedId = id;
        this.activeCursors.add(id);
        this.cursorSeq.set(id,entry.seq);
        return entry;
      }
      this.selectedId = id;
      this.activeCursors.delete(id);
      this.cursorSeq.delete(id);
      return {categoryId:id,categoryLabel:this.categories.get(id).label,text:''};
    }

    snapshot(categoryId = this.selectedId) {
      const id = cleanId(categoryId) || this.selectedId;
      return (this.entries.get(id) || []).map((entry) => ({ ...entry }));
    }

    _navigate(categoryId, action) {
      const id = cleanId(categoryId) || this.selectedId;
      const entries = this.entries.get(id) || [];
      if (!entries.length) return null;
      let index = entries.length - 1;
      if (action === 'latest') {
        index = entries.length - 1;
      } else if (action === 'oldest') {
        index = 0;
      } else if (this.activeCursors.has(id)) {
        index = this._index(id, entries);
        if (action === 'previous') index = Math.max(0, index - 1);
        else if (action === 'next') index = Math.min(entries.length - 1, index + 1);
      } else if (action === 'previous') {
        index = Math.max(0, entries.length - 2);
      }
      return this._result(id, index, true);
    }

    _index(id, entries) {
      const cursor = Number(this.cursorSeq.get(id));
      if (!Number.isFinite(cursor)) return entries.length - 1;
      const exact = entries.findIndex((entry) => entry.seq === cursor);
      if (exact >= 0) return exact;
      const next = entries.findIndex((entry) => entry.seq >= cursor);
      return next >= 0 ? next : entries.length - 1;
    }

    _result(id, index, moveCursor) {
      const entries = this.entries.get(id) || [];
      if (!entries.length) return null;
      const bounded = Math.max(0, Math.min(Number(index) || 0, entries.length - 1));
      const entry = entries[bounded];
      const category = this.categories.get(id);
      if (moveCursor) {
        this.cursorSeq.set(id, entry.seq);
        this.readSeq.set(id, Math.max(Number(this.readSeq.get(id)) || 0, entry.seq));
        this.activeCursors.add(id);
      }
      return Object.freeze({
        categoryId: id,
        categoryLabel: category?.label || id,
        speechPolicy: category?.speechPolicy || 'queue',
        seq: entry.seq,
        text: entry.text,
        timestamp: entry.timestamp,
        source: entry.source,
        position: bounded + 1,
        count: entries.length,
        atOldest: bounded === 0,
        atLatest: bounded === entries.length - 1
      });
    }

    _trim(id) {
      const entries = this.entries.get(id) || [];
      let characters = this.characters.get(id) || 0;
      if (entries.length <= this.maxEntriesPerCategory && characters <= this.maxCharactersPerCategory) return;
      const retainEntries = this.maxEntriesPerCategory >= 1000
        ? Math.max(1, Math.floor(this.maxEntriesPerCategory * HISTORY_LOW_WATER_RATIO))
        : this.maxEntriesPerCategory;
      const retainCharacters = this.maxCharactersPerCategory >= 100_000
        ? Math.max(1, Math.floor(this.maxCharactersPerCategory * HISTORY_LOW_WATER_RATIO))
        : this.maxCharactersPerCategory;
      let remove = 0;
      while (remove < entries.length && (
        entries.length - remove > retainEntries ||
        characters > retainCharacters
      )) {
        characters -= entries[remove].text.length;
        remove += 1;
      }
      if (remove) entries.splice(0, remove);
      this.characters.set(id, Math.max(0, characters));
    }
  }

  return Object.freeze({
    DEFAULT_MAX_ENTRIES_PER_CATEGORY,
    DEFAULT_MAX_CHARACTERS_PER_CATEGORY,
    CORE_CATEGORIES,
    normalizeCategoryPreferences,
    planReviewCategoryChange,
    NAVIGATION_PRIORITY,
    ReaderHistory
  });
});
