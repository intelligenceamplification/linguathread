import assert from 'node:assert/strict';
import test from 'node:test';
import { createDailyLessonPlan } from '../app/lesson-tools.ts';
const make=(id, vocabulary, sentence)=>({id,title:id,level:'A1',vocabulary,sentence,grammar:{focus:'',target:{pattern:'',explanation:''},anchor:{pattern:'',explanation:''},bridge:{pattern:'',explanation:''},insight:''}});
const variation=(lesson,day)=>createDailyLessonPlan([lesson],lesson,[],[],day).exercises.find(e=>e.id==='variation-phrase');
test('unrelated vocabulary is never concatenated into a phrase',()=>{
 const lesson=make('identity',[{word:'yo',english:'I',vietnamese:'mình / tôi'},{word:'tú',english:'you',vietnamese:'bạn'}],{target:'Soy de Indiana.',anchor:'I am from Indiana.',bridge:'Mình đến từ Indiana.'});
 const answers=new Set(Object.values(lesson.sentence));
 for(let day=0;day<6;day++){const e=variation(lesson,day);assert.equal(e.scope,'sentence');assert.ok(answers.has(e.prompt));assert.ok(answers.has(e.answer));}
});
test('preserves an authored phrase or selects a single aligned vocabulary entry',()=>{
 const lesson=make('transport',[{word:'autobús',english:'bus',vietnamese:'xe buýt'},{word:'estación',english:'station',vietnamese:'nhà ga'},{word:'al centro',english:'to downtown',vietnamese:'đến trung tâm'}],{target:'Este autobús va al centro.',anchor:'This bus goes to downtown.',bridge:'Xe buýt này đi đến trung tâm.'});
 for(let day=0;day<6;day++){let e=variation(lesson,day);assert.equal(e.scope,'phrase');assert.ok(['al centro','to downtown','đến trung tâm'].includes(e.prompt));assert.ok(['al centro','to downtown','đến trung tâm'].includes(e.answer));}
});
