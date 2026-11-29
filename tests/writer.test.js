const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
const sandbox={Intl,Date,console,structuredClone};vm.createContext(sandbox);
for(const name of ['core','evidence','rough-seas','outlook','research','writer'])vm.runInContext(fs.readFileSync(`src/code-nodes/${name}.js`,'utf8'),sandbox);
const c=structuredClone(require('../config/config.example.json'));const ctx=sandbox.locationContext(sandbox.normalizeRun({scheduled_for:'2026-09-30T23:00:00Z',use_fixtures:true},c,'2026-09-30T23:00:00Z'),c.locations[0]);ctx.collectors=sandbox.syntheticCollectors(ctx);ctx.report=sandbox.factualReport(ctx);const packet=sandbox.writerPacket(ctx);const id=Object.keys(packet.evidence)[0];
function response(){return {overview:[{sentence:'Review the separate morning and afternoon forecasts before departure.',evidence_ids:[id]}],daily:packet.daily_plans.map(p=>({date:p.date,verdict:p.verdict,candidate_id:p.candidate_id,window:p.window,point_id:p.point_id,reason:'Review the local forecast before departure.',rough_seas_quip:null,rough_seas_scope_id:null,tide_moon_note:'Moon and tides provide local timing context.',evidence_ids:['forecast_'+p.date+'_nearshore','tides_'+p.date,'moon_'+p.date]})),recommendations:[],limitations:['Fishing evidence and eligibility remain limited.']};}
test('sanitized packet excludes recipients, credentials and full source HTML',()=>{const text=JSON.stringify(packet);assert(!text.includes('subscribers'));assert(!text.includes('password'));assert(!text.includes('raw'));});
test('supported structured overview validates',()=>assert(sandbox.validateWriter(response(),packet).valid));
test('unknown references and invented numbers fail',()=>{let r=response();r.overview[0].evidence_ids=['invented'];assert(!sandbox.validateWriter(r,packet).valid);r=response();r.overview[0].sentence='Waves will be 2 feet.';assert(!sandbox.validateWriter(r,packet).valid);});
test('target recommendations require eligible route and dated rules',()=>{const r=response();r.recommendations=[{species:'king mackerel',method:'trolling',summary:'Try trolling.',evidence_ids:[id],eligibility_note:'Targeting is allowed.'}];assert(!sandbox.validateWriter(r,packet).valid);assert.equal(sandbox.eligibleTargets(ctx).length,0);});
test('unsafe certainty and unsupported lunar feeding claims fail',()=>{for(const sentence of ['It is safe offshore.','The major feeding period guarantees fish.','Visit https://invented.example.']){const r=response();r.overview[0].sentence=sentence;assert(!sandbox.validateWriter(r,packet).valid);}});
test('writer refusal preserves deterministic fallback and tables',()=>{const copy=structuredClone(ctx);copy.writer_packet=packet;const before=JSON.stringify(copy.report.forecast_table);sandbox.applyWriter(copy,{status:'failed',error:'usage limit'});assert.equal(copy.report.writer.status,'factual_fallback');assert.equal(JSON.stringify(copy.report.forecast_table),before);});
test('confirmed wave, wind and gust boundaries are enforced',()=>{
 const summary=(seas,period,wind,gust)=>Object.fromEntries(Object.entries({seas_ft:seas,period_seconds:period,wind_knots:wind,gust_knots:gust}).map(([k,n])=>[k,{min:n,max:n,coverage:'complete'}]));const v=c.locations[0].vessel;
 assert.match(sandbox.conditionPreference(summary(1.9,4,14.9,25),v),/^within/);
 assert.match(sandbox.conditionPreference(summary(2,4,14,20),v),/wave-period/);
 assert.match(sandbox.conditionPreference(summary(3,6,15,20),v),/^within/);
 assert.match(sandbox.conditionPreference(summary(4,8,15,20),v),/wave-period/);
 assert.match(sandbox.conditionPreference(summary(4,9,15,21),v),/wind\/gust/);
 assert.match(sandbox.conditionPreference(summary(2,6,20,20),v),/sustained-wind/);
});
test('daily weather verdict and lunar catch claims cannot be invented',()=>{let r=response();r.daily[0].verdict='dont_go';assert(!sandbox.validateWriter(r,packet).valid);r=response();r.daily[0].tide_moon_note='The moon will boost the bite.';assert(!sandbox.validateWriter(r,packet).valid);r=response();r.daily.pop();assert(!sandbox.validateWriter(r,packet).valid);});
test('qualitative researched bite expectations are separate from weather deterioration',()=>{const r=response();r.daily[0].tide_moon_note='Tidal movement may increase the bite; scout moving bait.';r.daily[0].evidence_ids.push('research_tides');assert(sandbox.validateWriter(r,packet).valid);r.daily[0].tide_moon_note='Tidal movement will increase the bite.';assert(!sandbox.validateWriter(r,packet).valid);r.daily[0].tide_moon_note='The moon may increase the bite.';r.daily[0].evidence_ids=r.daily[0].evidence_ids.filter(id=>id!=='research_tides');r.daily[0].evidence_ids.push('research_temperature');assert(!sandbox.validateWriter(r,packet).valid);});
test('temperature research needs a fresh, explicitly scoped observation',()=>{const copy=structuredClone(ctx);copy.report.observations=[{station:'41113',observed_at:copy.scheduled_for,water_temperature_f:81.5,status:'stale'}];assert.equal(sandbox.writerPacket(copy).research.temperature_observations.length,0);copy.report.observations[0].status='ok';const p=sandbox.writerPacket(copy);assert.equal(p.evidence.temperature_41113.forecast,false);assert.match(p.evidence.temperature_41113.scope,/station 41113/);const r=response();r.daily[0].tide_moon_note='Warm water may improve the bite.';r.daily[0].evidence_ids.push('research_temperature');assert(!sandbox.validateWriter(r,p).valid);r.daily[0].evidence_ids.push('temperature_41113');assert(sandbox.validateWriter(r,p).valid);});
test('species biology may cite matched primary research without inventing a daily target',()=>{const r=response();r.daily[0].tide_moon_note='Scout kingfish bait and clarity around the tide turn.';r.daily[0].evidence_ids.push('research_bait');assert(sandbox.validateWriter(r,packet).valid);r.daily[0].tide_moon_note='Scout mangrove snapper around the tide turn.';assert(!sandbox.validateWriter(r,packet).valid);});
test('daily prose stays compact and does not restore a timing disclaimer',()=>{let r=response();r.daily[0].tide_moon_note=Array(25).fill('bait').join(' ');assert(!sandbox.validateWriter(r,packet).valid);r=response();r.daily[0].tide_moon_note='The moon supplies no feeding prediction.';r.daily[0].evidence_ids.push('research_lunar');assert(!sandbox.validateWriter(r,packet).valid);});
test('conditional weather reassessment is not an invented improving forecast',()=>{const r=response();r.daily[0].tide_moon_note='If forecasts improve, diminishing overnight lunar exposure suggests checking bait through the tide turn.';r.daily[0].evidence_ids.push('research_tides','research_lunar');assert(sandbox.validateWriter(r,packet).valid);r.daily[0].reason='Wind decreases into afternoon.';assert(!sandbox.validateWriter(r,packet).valid);});
test('reduced lunar exposure is not reduced feeding across separate clauses',()=>{const r=response();r.daily[0].tide_moon_note='Reduced overnight lunar exposure and narrowing tides warrant bait scouting rather than feeding certainty.';r.daily[0].evidence_ids.push('research_tides','research_lunar');assert(sandbox.validateWriter(r,packet).valid);r.daily[0].tide_moon_note='The moon reduces feeding.';assert(!sandbox.validateWriter(r,packet).valid);});
test('both buoys are checked and the freshest working temperature is selected',()=>{const report={observations:[{station:'41009',status:'ok',observed_at:'2026-10-02T18:00:00Z',water_temperature_f:null},{station:'41113',status:'ok',observed_at:'2026-10-02T18:10:00Z',water_temperature_f:82}]};assert.equal(sandbox.selectedTemperature(report).station,'41113');report.observations[0].water_temperature_f=81;report.observations[0].observed_at='2026-10-02T18:20:00Z';assert.equal(sandbox.selectedTemperature(report).station,'41009');report.observations[0].status='stale';assert.equal(sandbox.selectedTemperature(report).station,'41113');report.observations[1].water_temperature_f=null;assert.equal(sandbox.selectedTemperature(report),null);});

test('native Gemini receives explicit location and separates forecast, catches and RSS',()=>{
 assert.equal(packet.location.name,ctx.location.name);
 assert.equal(packet.location.timezone,ctx.location.timezone);
 assert.deepEqual(JSON.parse(JSON.stringify(packet.location.forecast_points)),ctx.location.forecast_points.map(({id,zone})=>({id,zone})));
 const graph=require('../workflows/20-location-report.json');
 const calls=graph.nodes.filter(node=>node.type==='@n8n/n8n-nodes-langchain.googleGemini');
 assert.equal(calls.length,4);
 for(const node of calls){
  assert.match(node.parameters.options.systemMessage,/Port Canaveral, Florida.*offshore Atlantic/);
  assert.match(node.parameters.options.systemMessage,/News RSS is collected and rendered separately/);
  assert.match(node.parameters.options.systemMessage,/Copy each verdict exactly from daily_plans/);
  assert.match(node.parameters.options.systemMessage,/rough_seas_scope_id/);
  assert.deepEqual(node.parameters.builtInTools,{});
  assert.match(node.parameters.options.systemMessage,/Use no web search or external tools/);
 }
});

test('Tavily only supplies bounded links and sends both discovery paths through robots checks',()=>{
 const source=require('../workflows/40-source-evidence.json');
 const report=require('../workflows/20-location-report.json');
 const call=report.nodes.find(node=>node.name==='Discover Fishing Reports with Tavily');
 assert.equal(call.parameters.url,'https://api.tavily.com/search');
 assert.equal(call.parameters.genericAuthType,'httpHeaderAuth');
 assert.equal(call.retryOnFail,false);
 for(const name of ['Use HTML Discovery Without Feed','Combine RSS and HTML Discovery']){
  assert.equal(source.connections[name].main[0][0].node,'Prepare Article Access Check');
 }
 assert.equal(source.connections['Prepare Article Access Check'].main[0][0].node,'Check RSS Article Publisher Access');
 const provider={domain:'spacefish.com',article_limit:2};
 const publisher={url:'https://spacefish.com/weekly-fishing-report/',title:'Fishing report',robots_allowed:true};
 const denied={url:'https://spacefish.com/private-fishing-report/',title:'Fishing report',discovery:'tavily',robots_allowed:false};
 const found={url:'https://spacefish.com/offshore-fishing-report/',title:'Fishing report',discovery:'tavily',robots_allowed:true};
 const external={...found,url:'https://other.example/offshore-report'};
 assert.deepEqual(Array.from(sandbox.publisherSearchLinks([{...found,url:found.url.slice(0,-1)},external],provider),link=>link.url),[found.url]);
 assert.deepEqual(Array.from(sandbox.selectPublisherAndSearchArticles({links:[publisher,denied,external,found]},provider,11),link=>link.url),[publisher.url,found.url]);
});
