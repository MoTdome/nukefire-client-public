(function attach(root, factory) {
  const exported = factory(typeof module === 'object' && module.exports ? require('./mapper') : root.NukeFireMapper);
  if (typeof module === 'object' && module.exports) module.exports = exported;
  if (root) root.NukeFireAccessibleMap = exported;
})(typeof window !== 'undefined' ? window : globalThis, function create(mapper) {
  'use strict';

  const MAX_ROOMS = 1024, MAX_ROUTE = 32, MAX_MARKS = 32, PAGE = 8, MAX_BACK = 32;
  const clean = (value, max = 160) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/gu, ' ').trim().slice(0,max);
  const key = value => clean(value,80).toLowerCase();
  const result = (ok,message) => ({ok,message});
  const directions = mapper.DIRECTIONS;
  const nameOf = room => clean(room.name) || 'Unnamed room';
  const label = room => nameOf(room) + ', room ' + clean(room.id,80);
  const idOf = value => value == null || String(value).trim() === '' ? '' : mapper.roomIdFrom(value);
  const number = (value, min, max, fallback) => value === undefined ? fallback :
    /^\d+$/u.test(value) && Number(value) >= min && Number(value) <= max ? Number(value) : null;

  // A query-time view of the same map displayed by the visual mapper. Do not
  // trust historical graph metadata for rooms not visited by this character.
  // Current Room.Info is authoritative for its own exit list; BIGMAP links
  // are authoritative only within the matching last-reported local snapshot.
  function createView({graph,currentId,roomInfo,snapshot,visited}) {
    const current = idOf(currentId);
    const rawCurrent = roomInfo && idOf(roomInfo) === current ? roomInfo : null;
    const live = snapshot?.centerId === current ? snapshot : null;
    const liveRooms = new Map((live?.rooms || []).map(room => [room.id,room]));
    const links = new Map();
    function add(from,to,direction,link,reverse=false) {
      if (!liveRooms.has(from) || !liveRooms.has(to) || !directions.includes(direction)) return;
      if (!links.has(from)) links.set(from,new Map());
      const list = links.get(from);
      const existing = list.get(direction);
      // Conflicting evidence fails closed for route planning.
      const edge = {direction,to,status:link.locked ? (reverse?'opposite direction reported locked':'locked') : link.closed ? (reverse?'opposite direction reported closed':'closed') : reverse?'reverse door state unknown':'last reported open',source:'BIGMAP',oneWay:link.bidirectional === false};
      if (existing && existing.to !== to) list.set(direction,{direction,to:'',status:'conflicting map links',source:'BIGMAP'});
      else if (!existing || existing.status === 'last reported open') list.set(direction,edge);
    }
    for (const link of live?.links || []) {
      add(link.from,link.to,link.direction,link);
      // BIGMAP emits one direction's door flags for a bidirectional link.
      if (link.bidirectional === true) add(link.to,link.from,mapper.OPPOSITE_DIRECTION[link.direction],link,true);
    }
    const seen = id => Boolean(visited?.(id));
    const room = id => {
      if (!id) return null;
      if (id === current && rawCurrent) return mapper.normalizeRoomInfo(rawCurrent);
      if (liveRooms.has(id)) return liveRooms.get(id);
      return seen(id) ? graph.room(id) : null;
    };
    function exits(id) {
      const origin = room(id);
      if (!origin) return [];
      let list;
      if (id === current && rawCurrent && (rawCurrent.exit_details || rawCurrent.exits)) {
        const raw = rawCurrent.exit_details || rawCurrent.exits;
        list = new Map();
        for (const [dir,value] of Object.entries(raw)) {
          const direction = mapper.normalizeDirection(dir);
          if (!direction) continue;
          const detail = value && typeof value === 'object' ? value : {to:value};
          const to = idOf(detail.destination ?? detail.to ?? detail.room ?? detail.vnum ?? detail.num);
          const status = detail.locked ? 'locked' : detail.closed ? 'closed' :
            detail.closed === false && detail.locked === false ? 'last reported open' : 'door state unknown';
          const link = links.get(id)?.get(direction);
          list.set(direction,{direction,to,status,source:'Room.Info',oneWay:link?.to === to && link.oneWay});
        }
      } else if (liveRooms.has(id)) {
        list = links.get(id) || new Map();
        // Do not fill omitted local links with old graph edges.
      } else {
        list = new Map(Object.entries(origin.exits || {}).map(([direction,to]) => {
          const detail = origin.exitDetails?.[direction];
          return [direction,{direction,to,status:detail?.locked ? 'historically locked' : detail?.closed ? 'historically closed' : 'historical, door state unknown',source:'learned map'}];
        }));
      }
      return directions.filter(d=>list.has(d)).map(d=>list.get(d));
    }
    return {current,room,exits,seen,live:id=>liveRooms.has(id),limited:!live || live.truncated === true};
  }

  const usable = (view,edge) => Boolean(edge.to && view.room(edge.to) && !/locked|closed|conflicting/u.test(edge.status));
  const frontier = (view,edge) => !edge.to || !view.seen(edge.to) && edge.to !== view.current;
  function edgeText(view,edge) {
    const destination = view.room(edge.to);
    return edge.direction + ': ' + (destination ? label(destination) + (view.seen(edge.to) || edge.to === view.current ? ', visited' : ', unvisited, locally revealed') :
      'unexplored destination, details unavailable') + '; ' + edge.status + (edge.oneWay ? ', one-way' : '') + '.';
  }
  function describe(view,id) {
    const room = view.room(id);
    if (!room) return 'Room unavailable in this character\'s known map.';
    const exits = view.exits(id);
    return label(room) + '. ' + (id === view.current ? 'Actual last-reported location.' : 'Map inspection only; character has not moved.') +
      (room.zone != null ? ' Zone ' + clean(room.zone,30) + '.' : '') +
      (room.terrain ? ' Terrain: ' + clean(room.terrain,60) + '.' : '') +
      ' ' + (view.seen(id) || id === view.current ? 'Visited.' : 'Unvisited, locally revealed.') +
      ' ' + (exits.length ? exits.map(e=>edgeText(view,e)).join(' ') : 'No exits in the available map data.') +
      (view.limited ? ' Local map may be incomplete.' : '');
  }
  function walk(view,start,depth,visitedOnly=false,target='') {
    const queue = [{id:start,depth:0}], parents = new Map([[start,null]]);
    let limited=false;
    for (let i=0;i<queue.length;i++) {
      const node=queue[i];
      if (node.id===target) break;
      if (node.depth>=depth) continue;
      for (const edge of view.exits(node.id)) {
        if (!usable(view,edge) || parents.has(edge.to) || visitedOnly && !view.seen(edge.to) && edge.to!==view.current) continue;
        if (queue.length>=MAX_ROOMS) { limited=true; continue; }
        parents.set(edge.to,{from:node.id,edge});
        queue.push({id:edge.to,depth:node.depth+1});
      }
    }
    return {queue,parents,limited};
  }
  function steps(parents,target) {
    const path=[];
    for(let pointer=parents.get(target);pointer;pointer=parents.get(pointer.from)) path.push(pointer.edge);
    return path.reverse();
  }
  function page(items,p,caption,limited=false) {
    const count=Math.max(1,Math.ceil(items.length/PAGE));
    if(p>count) return result(false,'Page unavailable. '+count+' page(s) found.');
    return result(true,caption+' Page '+p+' of '+count+'. '+(limited?'Search limit reached; results are partial. ':'')+
      (items.slice((p-1)*PAGE,p*PAGE).join('\n')||'None in the searched map.'));
  }
  class Explorer {
    constructor(){this.cursor='';this.back=[];this.marks=new Map();}
    reset(){this.cursor='';this.back=[];this.marks.clear();}
    select(id,current){
      const old=this.cursor||current;
      if(old!==id){this.back.push(old);if(this.back.length>MAX_BACK)this.back.shift();}
      this.cursor=id===current?'':id;
    }
  }
  function help(p) {
    return 'Accessible map exploration. '+p+'explore here: actual location and exits. '+p+'explore look: inspection room. '+
      p+'explore step {direction}: browse only; '+p+'explore back: previous inspection. '+p+'explore inspect {room ID or landmark}. '+
      p+'explore nearby [radius 1-8] [page], '+p+'explore frontier [radius 1-8] [page]. '+
      p+'explore mark {name}, marks [page], unmark {name} confirm. '+p+'explore route {room ID or landmark}: preview from actual location. '+
      'Landmarks are for this session only. Exploration never moves your character; use normal game directions to travel.';
  }
  function command(view,explorer,args=[],p='#') {
    const op=String(args[0]||'here').toLowerCase();
    const usage=()=>result(false,'Invalid exploration command. Use '+p+'explore help.');
    if(op==='help'&&args.length<=1)return result(true,help(p));
    if(!view?.current||!view.room(view.current))return result(false,'Waiting for fresh room information in this connected session. Use '+p+'explore help.');
    const cursor=explorer.cursor||view.current;
    const resolve = target => {
      const named=explorer.marks.get(key(target));
      const id=named?.id || (typeof target==='string'&&/^#?[a-z0-9_.:-]{1,80}$/iu.test(target) ? idOf(target.replace(/^#/u,'')) : '');
      return view.room(id)?id:'';
    };
    if(op==='here'&&args.length<=1){explorer.cursor='';explorer.back=[];return result(true,describe(view,view.current));}
    if(['look','exits'].includes(op)&&args.length===1)return result(true,describe(view,cursor));
    if(op==='step'&&args.length===2){
      const direction=mapper.normalizeDirection(args[1]);
      const edge=view.exits(cursor).find(e=>e.direction===direction);
      if(!edge)return result(false,'No reported exit in that direction. Use '+p+'explore look.');
      if(!usable(view,edge))return result(false,edgeText(view,edge)+' Cannot inspect through this exit.');
      explorer.select(edge.to,view.current);return result(true,describe(view,edge.to));
    }
    if(op==='back'&&args.length===1){
      const old=explorer.back.pop();
      if(!old||!view.room(old)){explorer.cursor='';explorer.back=[];return result(true,describe(view,view.current));}
      explorer.cursor=old===view.current?'':old;return result(true,describe(view,old));
    }
    if(op==='inspect'&&args.length===2){
      const id=resolve(args[1]);if(!id)return result(false,'Room or landmark not in the available map. Use nearby or marks to find IDs.');
      explorer.select(id,view.current);return result(true,describe(view,id));
    }
    if(['nearby','frontier'].includes(op)&&args.length<=3){
      const radius=number(args[1],1,8,3), pg=number(args[2],1,1024,1);
      if(radius===null||pg===null)return usage();
      if(!view.room(cursor))return result(false,'Inspection room unavailable. Use '+p+'explore here.');
      const found=walk(view,cursor,radius,op==='frontier');
      const items=op==='nearby'?found.queue.map(n=>label(view.room(n.id))+', '+n.depth+' step(s)'+(view.seen(n.id)||n.id===view.current?', visited.':', unvisited, locally revealed.')):
        found.queue.flatMap(n=>view.exits(n.id).filter(e=>frontier(view,e)).map(e=>label(view.room(n.id))+' ('+n.depth+' step(s) from inspection): '+edgeText(view,e)));
      return page(items,pg,op==='nearby'?'Nearby rooms within '+radius+' mapped steps. Distances may include historical links.':'Unexplored reported exits near inspection room (through visited rooms). Closed/locked exits are listed, not traversed.',found.limited);
    }
    if(op==='mark'&&args.length===2){
      const name=clean(args[1],81), k=key(name);
      if(!name||name.length>80||/^#?\d+$/u.test(name)||!view.room(cursor))return usage();
      if(explorer.marks.has(k))return result(false,'That landmark already exists. Remove it with confirmation first.');
      if(explorer.marks.size>=MAX_MARKS)return result(false,'Landmark limit reached. Remove a landmark first.');
      explorer.marks.set(k,{name,id:cursor});return result(true,'Landmark '+name+' saved for this session at '+label(view.room(cursor))+'.');
    }
    if(op==='marks'&&args.length<=2){
      const pg=number(args[1],1,4,1);if(pg===null)return usage();
      return page([...explorer.marks.values()].map(m=>m.name+': '+(view.room(m.id)?label(view.room(m.id)):'room '+m.id+' unavailable in current map')+'.'),pg,'Session landmarks.');
    }
    if(op==='unmark'&&args.length===3&&args[2].toLowerCase()==='confirm'){
      return explorer.marks.delete(key(args[1]))?result(true,'Landmark removed.'):result(false,'Landmark not found.');
    }
    if(op==='route'&&args.length===2){
      const id=resolve(args[1]);if(!id)return result(false,'Destination not in the available map. Use nearby or marks to find IDs.');
      if(id===view.current)return result(true,'Already at '+label(view.room(id))+'. No movement sent.');
      const found=walk(view,view.current,MAX_ROUTE,false,id);
      if(!found.parents.has(id))return result(false,'No route found within '+MAX_ROUTE+' mapped steps and '+MAX_ROOMS+' searched rooms. '+(found.limited?'Search limit reached. ':'')+'Map may be incomplete or exits blocked.');
      const path=steps(found.parents,id);
      const uncertain=path.some(e=>e.status!=='last reported open');
      return result(true,'Route preview from actual location to '+label(view.room(id))+': '+path.length+' step(s). '+path.map(e=>e.direction).join(', ')+'. '+(uncertain?'Includes historical or unknown door state; recheck each step. ':'Based on last-reported open exits; conditions may change. ')+'No movement sent. Use normal game directions.');
    }
    return usage();
  }
  return {Explorer,createView,command,MAX_ROOMS,MAX_ROUTE,MAX_MARKS,PAGE};
});
