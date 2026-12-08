const {test}=require('node:test'),assert=require('node:assert/strict');
const {storage,context,run}=require('./helpers.cjs');

test('default organizer can be deleted only after saving another scheme, including after restart and backup restore',()=>{
 const env=storage(),target='/extension/data/user-data.json';env.call('AELocalToolkit.storage.loadSettings()');
 const original=env.files.get(target);
 assert.throws(()=>env.call('AELocalToolkit.storage.deleteScheme("preset-default")'),/至少保留/);
 assert.equal(env.files.get(target),original);
 env.call('AELocalToolkit.storage.saveScheme({id:"scheme-mine",name:"Mine",rules:[]})');
 env.call('AELocalToolkit.storage.deleteScheme("preset-default")');
 assert.equal(env.call('AELocalToolkit.storage.listSchemes().length'),1);
 assert.equal(env.call('AELocalToolkit.storage.listSchemes()[0].id'),'scheme-mine');
 run(env.context,'extension/host/modules/storage.jsx');
 assert.equal(env.call('AELocalToolkit.storage.listSchemes()[0].id'),'scheme-mine');
 assert.throws(()=>env.call('AELocalToolkit.storage.deleteScheme("scheme-mine")'),/至少保留/);
 env.context.File.saveDialog=()=>new env.context.File('/backup.json');env.call('AELocalToolkit.storage.exportData()');
 const backup=JSON.parse(env.files.get('/backup.json'));assert.equal(backup.defaultSchemeDeleted,true);
 env.files.set('/old.json',JSON.stringify({format:'ae-local-toolkit',version:1,settings:{},schemes:[]}));
 env.context.File.openDialog=()=>new env.context.File('/old.json');env.call('AELocalToolkit.storage.importData()');
 assert.equal(env.call('AELocalToolkit.storage.listSchemes().length'),2);
 env.context.File.openDialog=()=>new env.context.File('/backup.json');env.call('AELocalToolkit.storage.importData()');
 assert.equal(env.call('AELocalToolkit.storage.listSchemes().length'),1);
});

test('failed default-scheme deletion and invalid import preserve the last saved scheme',()=>{
 const env=storage();env.call('AELocalToolkit.storage.saveScheme({id:"scheme-mine",name:"Mine",rules:[]})');
 env.fault.write=true;assert.throws(()=>env.call('AELocalToolkit.storage.deleteScheme("preset-default")'));
 delete env.fault.write;assert.equal(env.call('AELocalToolkit.storage.listSchemes().length'),2);
 env.files.set('/invalid.json',JSON.stringify({format:'ae-local-toolkit',version:1,settings:{},schemes:[],defaultSchemeDeleted:true}));
 env.context.File.openDialog=()=>new env.context.File('/invalid.json');assert.equal(JSON.parse(env.call('AELocalToolkit.storage.importData()')).ok,false);
 assert.equal(env.call('AELocalToolkit.storage.listSchemes().length'),2);
});

test('expression deletion records and edited replacements survive backup round trips and reject malformed records',()=>{
 const env=storage();env.call('AELocalToolkit.storage.saveSettings({hiddenBuiltinExpressions:["wiggle-basic","blink-opacity"],userExpressions:[{id:"user-edited",name:"Edited",code:"time * 2",tags:["Mine"]}]})');
 env.context.File.saveDialog=()=>new env.context.File('/backup.json');env.call('AELocalToolkit.storage.exportData()');
 env.call('AELocalToolkit.storage.saveSettings({})');
 env.context.File.openDialog=()=>new env.context.File('/backup.json');env.call('AELocalToolkit.storage.importData()');
 const restored=JSON.parse(env.call('AELocalToolkit.storage.loadSettings()')).settings;
 assert.deepEqual(restored.hiddenBuiltinExpressions,['wiggle-basic','blink-opacity']);assert.equal(restored.userExpressions[0].code,'time * 2');
 const before=env.files.get('/extension/data/user-data.json');
 for(const value of ['{}','[null]','[1]'])assert.throws(()=>env.call(`AELocalToolkit.storage.saveSettings({hiddenBuiltinExpressions:${value}})`));
 assert.equal(env.files.get('/extension/data/user-data.json'),before);
});

test('startup queue timeouts retry only confirmed non-execution, with bounded attempts and no overlapping calls',()=>{
 const timers=[],calls=[],ctx=context({window:{},document:{addEventListener(){}},setTimeout:(fn,delay)=>{const timer={fn,delay,cancelled:false};timers.push(timer);return timer;},clearTimeout:timer=>{timer.cancelled=true;},setStatus:()=>{},addDebug:()=>{},callHost:(name,args,cb)=>calls.push(cb)});
 run(ctx,'extension/client/js/app.js');let result;
 ctx.callStartupHost('AELT_bootstrap',[],value=>{result=value;});assert.equal(calls.length,1);
 calls.shift()({ok:false,error:{code:'host_timeout'}});assert.equal(result,undefined);assert.equal(calls.length,0);
 timers.find(timer=>timer.delay===1000).fn();assert.equal(calls.length,1);
 calls.shift()({ok:false,error:{code:'host_timeout'}});assert.equal(result.ok,false);
 assert.equal(timers.filter(timer=>timer.delay===1000).length,1);
 for(const code of ['host_busy','host_failed',undefined]){
  result=null;ctx.callStartupHost('AELT_bootstrap',[],value=>{result=value;});calls.shift()({ok:false,error:{code}});assert.equal(result.ok,false);
 }
});

function startupFixture(){
 const timers=[],calls=[],logs=[],statuses=[],results=[];
 const ctx=context({window:{},document:{addEventListener(){}},
  setTimeout:(fn,delay)=>{const timer={fn,delay,cancelled:false};timers.push(timer);return timer;},
  clearTimeout:timer=>{timer.cancelled=true;},setStatus:value=>statuses.push(value),
  addDebug:(type,detail,force)=>logs.push({type,detail,force}),callHost:(name,args,callback)=>calls.push({name,callback})});
 run(ctx,'extension/client/js/app.js');
 return {ctx,timers,calls,logs,statuses,results,start(name='AELT_bootstrap'){ctx.callStartupHost(name,[],value=>results.push(value));},
  retry(delay){const timer=timers.find(timer=>!timer.cancelled&&timer.delay===delay);assert.ok(timer,'pending retry '+delay);timer.cancelled=true;timer.fn();}};
}
const startupLayerError={ok:false,messages:['Error: After Effects error: layer does not have a source.']};

test('bootstrap waits and recovers from the startup host error without user reconnect or overlapping requests',()=>{
 const env=startupFixture();env.start();env.calls.shift().callback(startupLayerError);
 assert.equal(env.results.length,0);assert.equal(env.calls.length,0);
 assert.ok(env.statuses.at(-1).includes('正在等待 AE 就绪'));
 assert.equal(env.logs[0].detail.result,startupLayerError);assert.equal(env.logs[0].force,true);
 env.retry(1000);assert.equal(env.calls.length,1);
 const success={ok:true,expressions:[]};env.calls.shift().callback(success);
 assert.deepEqual(env.results,[success]);assert.ok(env.timers.every(timer=>timer.cancelled));
});

test('persistent bootstrap host errors stop after three delayed retries and retain the final diagnostic',()=>{
 const env=startupFixture();env.start();
 for(const delay of [1000,2000,4000]){env.calls.shift().callback(startupLayerError);assert.equal(env.results.length,0);assert.equal(env.calls.length,0);env.retry(delay);}
 env.calls.shift().callback(startupLayerError);
 assert.deepEqual(env.results,[startupLayerError]);assert.equal(env.logs.length,3);assert.ok(env.timers.every(timer=>timer.cancelled));
});

test('a queue timeout followed by bootstrap host errors shares the four-call startup limit',()=>{
 const env=startupFixture();env.start();env.calls.shift().callback({ok:false,error:{code:'host_timeout'}});env.retry(1000);
 for(const delay of [2000,4000]){env.calls.shift().callback(startupLayerError);assert.equal(env.results.length,0);env.retry(delay);}
 env.calls.shift().callback(startupLayerError);
 assert.deepEqual(env.results,[startupLayerError]);assert.equal(env.logs.length,3);assert.ok(env.timers.every(timer=>timer.cancelled));
});

test('startup host-error recovery is limited to bootstrap and never retries data, transport or business failures',()=>{
 const cases=[
  ...['AELT_setModuleBase','AELT_loadSettings','AELT_applyExpression','AELT_organizeProjectWithScheme'].map(name=>[name,startupLayerError]),
  ['AELT_bootstrap',{ok:false,messages:['无效 JSON，位置 1']}],
  ['AELT_bootstrap',{ok:false,messages:['无法读取：default-expressions.json']}],
  ['AELT_bootstrap',{ok:false,messages:['无法解析 AE 返回结果：'+startupLayerError.messages[0]]}],
  ['AELT_bootstrap',{...startupLayerError,error:{code:'host_failed'}}],
  ['AELT_bootstrap',{ok:false,messages:[startupLayerError.messages[0],'another error']}]
 ];
 for(const [name,result] of cases){const env=startupFixture();env.start(name);env.calls.shift().callback(result);assert.deepEqual(env.results,[result],name);assert.equal(env.logs.length,0);assert.ok(env.timers.every(timer=>timer.cancelled));}
});
