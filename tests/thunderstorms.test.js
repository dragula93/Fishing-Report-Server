const test=require('node:test'),assert=require('node:assert/strict');
const {normalizeRun,locationContext,syntheticCollectors,forecastTable,gridIntervals}=require('../src/code-nodes/core');
const config=require('../config/config.example.json');

test('NOAA thunder point chance retains exact values and rejects unsupported units',()=>{
 const values=[{validTime:'2026-11-29T11:00:00Z/PT6H',value:80.01}];
 assert.equal(gridIntervals({values},'percent')[0].value,80.01);
 assert.equal(gridIntervals({values,uom:null},'percent')[0].value,80.01);
 assert.equal(gridIntervals({values,uom:'wmoUnit:m'},'percent')[0].value,null);
});

test('yellow storm chance stays nonblocking and warnings still stop fishing',()=>{
 const run=normalizeRun({trigger:'manual',scheduled_for:'2026-11-26T00:00:00Z',mode:'render_only'},config);
 const context=locationContext(run,run.config.locations[0]);
 context.collectors=syntheticCollectors(context);
 const grid=context.collectors[0];
 const fields=grid.records[0].fields;
 const source=fields.weather[0];
 fields.weather=[{...source,value:[{weather:'thunderstorms'}]}];
 const morning=()=>forecastTable(context)[0].morning;
 for(const [value,color,blocked] of [[49.9,'GREEN',false],[50,'YELLOW',false],[80,'YELLOW',false],[80.01,'RED',true]]){
  fields.thunder_percent=[{...source,value}];
  const window=morning();
  assert.equal(window.thunderstorm.color,color);
  assert.equal(window.thunderstorm.blocking,blocked);
  assert.equal(window.preference.startsWith('within configured preferences'),!blocked);
 }
 fields.thunder_percent=[];
 assert.equal(morning().thunderstorm.color,'YELLOW');
 assert.equal(morning().thunderstorm.blocking,false);
 context.collectors.find(c=>c.source_id==='nws_alerts').records=[{event:'Special Marine Warning',onset:source.start,ends:source.end}];
 assert.match(morning().preference,/official hazard/);
 assert.equal(morning().decision_factors.at(-1).color,'RED');
});

test('the location report only archives after the Gemini gate and final rendering',()=>{
 const workflow=require('../workflows/20-location-report.json');
 const next=workflow.connections['Validate and Render Factual Briefing'].main[0].map(edge=>edge.node);
 assert.deepEqual(next,['Assemble Sanitized Writer Packet']);
 const archiveInputs=Object.entries(workflow.connections).filter(([,connection])=>connection.main.flat().some(edge=>edge.node==='Archive Immutable Report'));
 assert.deepEqual(archiveInputs.map(([name])=>name),['Unwrap Evidence Archive']);
});
