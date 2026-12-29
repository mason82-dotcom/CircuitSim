import {test} from 'node:test';import assert from 'node:assert/strict';import {readProjects,saveProject,deleteProject} from '../web/projects.mjs';
const store=()=>{let v=null;return {getItem:()=>v,setItem:(_,s)=>{v=s}}};
test('save reload overwrite and delete',()=>{const s=store();saveProject(s,' A ','circuit');assert.equal(readProjects(s)[0].name,'A');assert.throws(()=>saveProject(s,'A','new'));saveProject(s,'A','new',true);assert.equal(readProjects(s)[0].circuit,'new');deleteProject(s,'A');assert.deepEqual(readProjects(s),[]);});
test('invalid inputs',()=>{const s=store();assert.throws(()=>saveProject(s,'','x'));assert.throws(()=>saveProject(s,'A',''));assert.throws(()=>saveProject(s,'A','x'.repeat(2097153)));});
test('storage quota error propagates',()=>assert.throws(()=>saveProject({getItem:()=>null,setItem:()=>{throw Error('quota')}},'A','x'),/quota/));
