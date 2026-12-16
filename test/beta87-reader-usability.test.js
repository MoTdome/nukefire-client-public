'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('renderer/renderer.js','utf8');
test('accessibility directory prints multiline help, retains each line, and announces once', () => {
  const output=[], history=[], speech=[];
  const ctx={state:{sessions:{commandPrefix:'~'}}, normalizeClientCommandPrefix:x=>x,
    appendSystemMessage:x=>output.push(x), appendClientReaderHistory:x=>history.push(x), announce:(x,o)=>speech.push([x,o])};
  vm.createContext(ctx);
  vm.runInContext(source.slice(source.indexOf('function readerHubText()'),source.indexOf('function reviewCommandHelpText()')),ctx);
  const result=ctx.publishReaderHubHelp();
  assert.equal(result.ok,true); assert.equal(history.length,14);
  assert.equal(output.length,1); assert.equal(output[0],history.join('\n'));
  assert.equal(speech.length,1); assert.equal(speech[0][0],output[0]); assert.equal(speech[0][1].force,true);
  assert.ok(history.includes('~a11y doctor: troubleshooting.'));
});
test('only a deliberate primary backdrop click closes the category manager',()=>{
  const listeners={}; let closes=0;
  const dialog={open:true,getBoundingClientRect:()=>({left:100,right:300,top:100,bottom:300}),addEventListener:(n,f)=>listeners[n]=f};
  const ctx={$:()=>dialog,closeReviewCategoryManager:()=>closes++}; vm.createContext(ctx);
  vm.runInContext('let reviewBackdropPress = false;\n'+source.slice(source.indexOf('function isReviewManagerBackdrop('),source.indexOf("$('#review-category-new')?.addEventListener('click'")),ctx);
  const e=(x,y,target=dialog,button=0)=>({clientX:x,clientY:y,target,currentTarget:dialog,button});
  const click=(start,end)=>{listeners.pointerdown(start);listeners.click(end);};
  click(e(150,150),e(150,150)); assert.equal(closes,0);
  click(e(150,150),e(50,50)); assert.equal(closes,0);
  click(e(50,50),e(150,150)); assert.equal(closes,0);
  click(e(50,50,dialog,2),e(50,50)); assert.equal(closes,0);
  listeners.pointerdown(e(50,50));listeners.pointercancel();listeners.click(e(50,50));assert.equal(closes,0);
  click(e(50,50),e(50,50));assert.equal(closes,1);
  listeners.click(e(50,50));assert.equal(closes,1);
});
