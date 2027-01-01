import assert from 'node:assert/strict';
import { idNow, landsAs, rowOf, serverId } from './todoDrafts.ts';

// The reported case: ticked before the server has answered. The write must wait, then carry the real id.
let answer!: (t: { id: string }) => void;
landsAs('draft-1', new Promise(r => { answer = r; }));
let sent = '';
const tick = serverId('draft-1').then(id => { sent = id; });
await new Promise(r => setTimeout(r, 5));
assert.equal(sent, '', 'sent before the real id was known');
assert.equal(idNow('draft-1'), 'draft-1');
answer({ id: 'real-1' });
await tick;
assert.equal(sent, 'real-1');

// Afterwards both ids are one row, and the old one still works for anything that kept it.
assert.equal(idNow('draft-1'), 'real-1');
assert.equal(rowOf('real-1'), rowOf('draft-1'));
assert.equal(await serverId('draft-1'), 'real-1');

// A task that could not be created: what was done to it fails too, instead of reaching the server.
landsAs('draft-2', Promise.reject(new Error('offline')));
await assert.rejects(serverId('draft-2'), /offline/);

// Any other task is left alone.
assert.equal(await serverId('abc'), 'abc');
assert.equal(rowOf('abc'), 'abc');

console.log('todoDrafts: ok');
