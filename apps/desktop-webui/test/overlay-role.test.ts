import test from 'node:test';
import assert from 'node:assert/strict';
const {syncDialogPresentation,overlayRole,anchoredOverlay,overlayAnchorBounds,overlayPlacement,menuDestination,overlayForAction}=await import(new URL('../browser/overlay-role.js',import.meta.url).href);

test('independent Model and Thinking toolbar entries share the existing response overlay role', () => {
  assert.equal(overlayForAction('open-chat-settings'), 'chat-response-settings');
  assert.equal(overlayForAction('open-thinking-settings'), 'chat-response-settings');
  assert.equal(overlayForAction('send-message'), 'send-message');
});

test('compact response picker placement retains positive bounds at narrow and short viewport edges', () => {
  for (const width of [225, 180]) for (const viewport of [{ width: 360, height: 180 }, { width: 1440, height: 900 }]) {
    const anchor = { left: viewport.width - 34, right: viewport.width - 6, top: viewport.height - 40, bottom: viewport.height - 12 };
    const placed = overlayPlacement(anchor, { width, height: 360 }, viewport);
    assert.ok(placed.left >= 8);
    assert.ok(placed.left + width <= viewport.width - 8);
    assert.ok(placed.top >= 8);
    assert.ok(placed.maxHeight > 0);
    assert.ok(placed.top + Math.min(360, placed.maxHeight) <= viewport.height - 8);
  }
});
test('commands, value choices and sustained Service tools have explicit bounded roles',()=>{
 for(const name of ['service-picker','sessions','chat-response-settings','chat-input-options','connection','skill-detail','chat-submission','chat-history-status','service-details'])assert.equal(overlayRole(name),'popover');
 for(const name of ['works-tasks','package-detail'])assert.equal(overlayRole(name),'drawer');
 for(const name of ['operations','operation','export-recovery','export','log-export']) {
   assert.equal(overlayRole(name),'inspector');
   assert.equal(anchoredOverlay(name),false);
 }
 for(const name of ['manage-services','delete-work','stop-work','service-control','import','new-work','dirty-file','upload-overwrite','unrecognized']){assert.equal(overlayRole(name),'modal');
   assert.equal(anchoredOverlay(name),false);}
});
test('anchor positioning fits narrow edges and flips above bottom launchers',()=>{
 const narrow=overlayPlacement({left:460,right:495,top:80,bottom:120},{width:380,height:400},{width:500,height:700});assert.equal(narrow.left,112);assert.equal(narrow.top,126);assert.ok(narrow.top+Math.min(narrow.maxHeight,400)<=692);
 const lower=overlayPlacement({left:200,right:400,top:600,bottom:640},{width:380,height:350},{width:500,height:700});assert.equal(lower.top,244);assert.equal(lower.left,112);
 const huge=overlayPlacement({left:5,right:45,top:20,bottom:60},{width:500,height:1000},{width:360,height:300});assert.equal(huge.left,8);assert.equal(huge.maxHeight,226);
});
test('menu keyboard traversal wraps and supports Home and End without selection mutation',()=>{
 assert.equal(menuDestination('ArrowDown',3,4),0);assert.equal(menuDestination('ArrowUp',0,4),3);assert.equal(menuDestination('Home',2,4),0);assert.equal(menuDestination('End',0,4),3);assert.equal(menuDestination('Tab',1,4),-1);assert.equal(menuDestination('ArrowDown',0,0),-1);
});

test('only the owned response picker clamps off-viewport anchors after resize', () => {
  const viewport = { width: 800, height: 300 };
  const normal = { left: 300, right: 400, top: 150, bottom: 190 };
  assert.equal(overlayAnchorBounds('chat-response-settings', normal, viewport), normal);
  for (const anchor of [
    { left: 300, right: 400, top: 700, bottom: 740 },
    { left: 300, right: 400, top: -80, bottom: -40 },
    { left: 700, right: 780, top: 500, bottom: 540 },
  ]) {
    for (const width of [800, 360]) {
      const current = { width, height: 300 };
      const bounds = overlayAnchorBounds('chat-response-settings', anchor, current);
      assert.ok(bounds);
      const placed = overlayPlacement(bounds, { width: 380, height: 500 }, current);
      assert.ok(placed.left >= 8);
      assert.ok(placed.top >= 8);
      assert.ok(placed.maxHeight > 0);
      assert.ok(placed.top + placed.maxHeight <= 292);
    }
    for (const name of ['account', 'sessions', 'service-picker', 'chat-input-options']) {
      assert.equal(overlayAnchorBounds(name, anchor, viewport), undefined);
    }
  }
});

for (const [wasOpen, wasModal, nonmodal, expected] of [
  [false, false, true, ['show']], [true, true, true, ['close', 'show']],
  [true, false, false, ['close', 'showModal']], [false, false, false, ['showModal']],
  [true, false, true, []], [true, true, false, []],
] as const) test(`dialog presentation preserves correct modality: ${wasOpen}/${wasModal} -> ${nonmodal}`, () => {
  const calls: string[] = [];
  const dialog = { open: wasOpen as boolean, matches: () => wasModal,
    close() { calls.push('close');
      this.open = false; }, show() { calls.push('show');
      this.open = true; }, showModal() { calls.push('showModal');
      this.open = true; } };
  syncDialogPresentation(dialog, nonmodal);
  assert.deepEqual(calls, expected);
});
