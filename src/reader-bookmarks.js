'use strict';

// Intentional, memory-only bookmarks of existing Reader History, independent
// of recap/watch/narration settings. No processing on incoming game packets.
(function expose(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.NukeFireReaderBookmarks = api;
})(typeof window !== 'undefined' ? window : globalThis, function createBookmarkApi() {
  const MAX_BOOKMARKS = 32, MAX_TEXT = 4096, MAX_CONTEXT = 1024, MAX_NAME = 64;
  const control = /[\u0000-\u001f\u007f]/u;
  const key = v => String(v || '').normalize('NFKC').trim().toLowerCase();
  function nameOf(value) {
    const name = typeof value === 'string' ? value.normalize('NFKC').trim() : '';
    return name && name.length <= MAX_NAME && !control.test(name) ? name : '';
  }
  function clip(text, limit) {
    const raw = String(text || '');
    return raw.length <= limit ? raw : raw.slice(0,limit-20).replace(/[\uD800-\uDBFF]$/u,'')+' [saved excerpt]';
  }
  function help(p='#') {
    return [
      'Reader bookmarks. Save important reviewed lines, even if scrollback later expires.',
      p+'bookmark add [name]: save current reviewed line, or latest if not reviewing.',
      p+'bookmark add {name} {category}: save newest line in a named category.',
      p+'bookmark list; '+p+'bookmark find {literal phrase}',
      p+'bookmark read {name}: read saved copy without moving review.',
      p+'bookmark jump {name}: jump to original line if retained; otherwise read saved copy.',
      p+'bookmark last; '+p+'bookmark previous; '+p+'bookmark next: jump among saved bookmarks.',
      p+'bookmark back: restore the review position before jumping.',
      p+'bookmark context {name}: saved nearby lines in the same category.',
      p+'bookmark rename {name} {new name}; '+p+'bookmark remove {name} confirm',
      p+'bookmark clear confirm: clear this session’s bookmarks.',
      'Names are case insensitive. Braces protect spaces. Up to 32 bookmarks per session; saved copies stay in memory until removed or the session closes. No server requests.'
    ].join('\n');
  }
  const ok = (message, extra={})=>({ok:true,message,...extra});
  const fail = message=>({ok:false,message});
  class ReaderBookmarkStore {
    constructor() { this.items=new Map(); this.auto=1; this.selected=''; this.returnPosition=null; }
    resolveCategory(history, name) {
      const visible=history.availableCategories({includeEmpty:true});
      const exact=visible.find(c=>key(c.id)===key(name));
      const matches=visible.filter(c=>key(c.label)===key(name));
      return exact || (matches.length===1?matches[0]:null);
    }
    find(name) { return this.items.get(key(name)); }
    add(history, rawName, categoryName, character) {
      if(this.items.size>=MAX_BOOKMARKS) return fail('Bookmark limit reached. Remove one first.');
      let name;
      if(rawName===undefined) {
        do { name='Bookmark '+this.auto++; } while(this.find(name));
      } else name=nameOf(rawName);
      if(!name) return fail('Bookmark name must be 1 to '+MAX_NAME+' characters.');
      if(this.find(name)) return fail('A bookmark with that name already exists. Rename or remove it first.');
      const category=categoryName===undefined?history.selectedCategory():this.resolveCategory(history,categoryName);
      if(!category) return fail('Category unavailable, hidden or ambiguous. Use review list.');
      const captured=history.bookmarkCapture(category.id,{latest:categoryName!==undefined});
      if(!captured) return fail('No eligible message at that review position. Review a retained line, or specify a category to save its latest line.');
      const e=captured.entry;
      const item=Object.freeze({
        name, categoryId:e.categoryId, categoryLabel:e.categoryLabel, seq:e.seq,
        timestamp:e.timestamp, character:clip(character,64),
        text:clip(e.text,MAX_TEXT),
        before:Object.freeze(captured.before.map(v=>clip(v.text,MAX_CONTEXT))),
        after:Object.freeze(captured.after.map(v=>clip(v.text,MAX_CONTEXT)))
      });
      this.items.set(key(name),item);
      this.selected=key(name);
      return ok('Saved '+name+' in '+item.categoryLabel+'.');
    }
    describe(item) {
      return item.name+' — '+item.categoryLabel+(item.character?' ('+item.character+')':'')+'.';
    }
    list(history, phrase) {
      const needle=key(phrase);
      const matches=[...this.items.values()].filter(item=>!needle||key([item.name,item.categoryLabel,item.character,item.text,...item.before,...item.after].join(' ')).includes(needle));
      if(!matches.length) return ok(needle?'No matching bookmarks.':'No bookmarks in this session.');
      return ok(matches.length+' '+(matches.length===1?'bookmark':'bookmarks')+':\n'+matches.map(item=>this.describe(item)+(history.bookmarkEntry(item.categoryId,item.seq)?' Original available.':' Saved copy only.')).join('\n'));
    }
    jump(history,item) {
      const original=history.bookmarkEntry(item.categoryId,item.seq);
      this.selected=key(item.name);
      if(!original) return ok(this.describe(item)+' Original line unavailable or hidden; review position unchanged. Saved copy: '+item.text,{reviewText:item.text});
      const before=history.bookmarkPosition();
      const result=history.bookmarkEntry(item.categoryId,item.seq,true);
      if(!result) return fail('Original line is no longer available.');
      if(!this.returnPosition) this.returnPosition=before;
      return ok('Bookmark '+item.name+'. '+result.categoryLabel+', message '+result.position+' of '+result.count+'. '+clip(result.text,MAX_TEXT),{reviewText:clip(result.text,MAX_TEXT)});
    }
    step(history,operation) {
      const list=[...this.items.values()];
      if(!list.length) return fail('No bookmarks in this session.');
      const i=list.findIndex(e=>key(e.name)===this.selected);
      const next=operation==='last'?list.length-1:i<0?(operation==='previous'?list.length-1:0):(i+(operation==='previous'?-1:1)+list.length)%list.length;
      return this.jump(history,list[next]);
    }
    back(history) {
      if(!this.returnPosition) return fail('No saved return position. Jump to a retained bookmark first.');
      const original=history.restoreBookmarkPosition(this.returnPosition);
      if(!original) return fail('Previous review position is no longer available or is hidden. Current position unchanged.');
      this.returnPosition=null;
      return ok('Returned to '+original.categoryLabel+'.'+(original.text?' '+clip(original.text,MAX_TEXT):' Live review position restored.'),original.text?{reviewText:clip(original.text,MAX_TEXT)}:{});
    }
    command(history,args=[],p='#',character='') {
      const invalid=()=>fail('Invalid bookmark command. Use '+p+'bookmark help. Removal and clear require confirm.');
      if(!Array.isArray(args)||args.length>3||args.some(v=>typeof v!=='string'||v.length>256||control.test(v))) return invalid();
      const [op='help',a,b]=args, action=key(op);
      if(action==='help'&&args.length<=1) return ok(help(p));
      if(!history?.bookmarkCapture) return fail('Reader History unavailable.');
      if(action==='add'&&args.length>=1&&args.length<=3) return this.add(history,a,b,character);
      if(action==='list'&&args.length===1) return this.list(history);
      if(action==='find'&&args.length===2&&key(a)) return this.list(history,a);
      if(['last','previous','next'].includes(action)&&args.length===1) return this.step(history,action);
      if(action==='back'&&args.length===1) return this.back(history);
      if(action==='clear'&&args.length===2&&key(a)==='confirm') {
        this.items.clear();this.returnPosition=null;this.selected='';
        return ok('This session’s bookmarks cleared.');
      }
      if(!(['read','jump','context'].includes(action)&&args.length===2 ||
          ['rename','remove'].includes(action)&&args.length===3)) return invalid();
      if(action==='remove'&&key(b)!=='confirm') return invalid();
      const item=this.find(a);
      if(!item) return fail('Bookmark not found. Use '+p+'bookmark list.');
      if(action==='read') return ok(this.describe(item)+' '+item.text,{reviewText:item.text});
      if(action==='jump') return this.jump(history,item);
      if(action==='context') {
        const lines=[...item.before.map(s=>'Before: '+s),'Bookmarked: '+item.text,...item.after.map(s=>'After: '+s)];
        return ok(this.describe(item)+' Saved context at capture:\n'+lines.join('\n'),{reviewText:lines.join('\n')});
      }
      if(action==='remove') {
        this.items.delete(key(a));
        if(this.selected===key(a)) this.selected='';
        return ok('Removed '+item.name+'.');
      }
      const name=nameOf(b);
      if(!name) return fail('Invalid new bookmark name.');
      if(key(name)!==key(a)&&this.find(name)) return fail('A bookmark with that name already exists.');
      // Preserve creation order rather than reordering the bookmark on rename.
      this.items=new Map([...this.items].map(([id,v])=>id===key(a)?[key(name),Object.freeze({...v,name})]:[id,v]));
      if(this.selected===key(a)) this.selected=key(name);
      return ok('Renamed '+item.name+' to '+name+'.');
    }
  }
  return Object.freeze({ReaderBookmarkStore,MAX_BOOKMARKS,MAX_TEXT,MAX_CONTEXT,help});
});
