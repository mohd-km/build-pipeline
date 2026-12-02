import {test} from 'node:test';
import assert from 'node:assert/strict';
import {transition,generate,route} from '../server/engine.js';
test('stages enforce ordering and approval',()=>{const p={stage:'Idea',history:[]};assert.throws(()=>transition(p,'Building'));transition(p,'Spec');assert.throws(()=>transition(p,'Approved'));p.plan='plan';transition(p,'Approved');assert.throws(()=>transition(p,'Building'));p.approved=true;transition(p,'Building');assert.throws(()=>transition(p,'Verified'));p.verificationReviewed=true;transition(p,'Verified');assert.equal(p.history.length,4);});
test('demo provides distinct simulated outputs without credentials',async()=>{const p={name:'Example',idea:'Make a useful app'};assert.match(await generate('spec',p,{demo:true}),/Acceptance/);assert.match(await generate('implementation',p,{demo:true,step:'UI'}),/simulation/);});
test('complexity routing distinguishes architecture',()=>{assert.equal(route('simple screen'),'fast');assert.equal(route('security architecture'),'think');});
