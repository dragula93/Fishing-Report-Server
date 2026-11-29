'use strict';
const fs=require('node:fs');
const path=require('node:path');
const geminiLibrary=fs.readFileSync(path.join(__dirname,'../src/code-nodes/gemini.js'),'utf8').replace(/if\(typeof module!==.*$/m,'');
const {evidenceOnlyInstructions}=require('../writer/service');
const schema=require('../schemas/writer-output.schema.json');

function addWriterAttempts(workflow){
 const gate='Writer Enabled and Marine Data Available?',finish='Live Alert Recheck Required?';
 const reserve=attempt=>'Reserve Gemini Writer Attempt '+attempt;
 workflow.link(gate,reserve(1),0);
 workflow.link(gate,finish,1);
 for(let attempt=1;attempt<=4;attempt++){
  const prepare='Prepare Gemini Writer Attempt '+attempt, acquired='Gemini Reservation '+attempt+' Acquired?';
  const call='Call Google Gemini Writer '+attempt, assess='Assess Gemini Writer Attempt '+attempt;
  const record='Record Gemini Writer Attempt '+attempt, unwrap='Unwrap Gemini Writer Attempt '+attempt;
  workflow.pg(reserve(attempt),'SELECT reserve_writer($1::jsonb) AS context;',
   '={{ [JSON.stringify({...$json,writer_attempt:'+attempt+'})] }}');
  workflow.code(prepare,geminiLibrary+`
const c=$input.first().json.context;
c.gemini_model=geminiModel(c.writer_packet.model);
return [{json:c}];`);
  workflow.iff(acquired,'={{ $json.writer_reserved }}');
  const system=evidenceOnlyInstructions+' Return one JSON object matching this schema: '+JSON.stringify(schema)+
   '. Use the deterministic verdict and reason. Ordinary nonblocking thunderstorm chance is never a reason to stop.';
  workflow.node(call,'googleGemini',{resource:'text',operation:'message',
   modelId:{__rl:true,mode:'id',value:'={{ "models/" + $json.gemini_model }}'},
   messages:{values:[{role:'user',content:'={{ "EVIDENCE PACKET:\\n" + JSON.stringify($json.writer_packet) }}'}]},
   simplify:false,jsonOutput:true,builtInTools:{},
   options:{systemMessage:system,maxOutputTokens:16000,maxToolsIterations:1,temperature:0.2}},
   {type:'@n8n/n8n-nodes-langchain.googleGemini',typeVersion:1.2,retryOnFail:false,onError:'continueRegularOutput'});
  workflow.code(assess,geminiLibrary+`
const c=$(${JSON.stringify(prepare)}).first().json;
c.writer_response=geminiNativeWriterResponse($input.first().json,c.gemini_model,${attempt});
applyWriter(c,c.writer_response,{evidenceOnly:true});
const config=c.config.llm;
const correction=c.writer_response.status==='ok'&&!c.writer_validation.valid;
if(correction)c.writer_packet.repair={errors:c.writer_validation.errors,previous_answer:c.writer_response.result,instruction:'Correct the rejected answer using only this evidence packet.'};
c.writer_retry_seconds=${attempt}<Math.min(4,config.max_calls_per_run,1+config.max_repair_attempts)&&!c.writer_validation.valid
 ? c.writer_response.retry_delay||(correction?[60,120,240][${attempt}-1]:0):0;
return [{json:c}];`);
  workflow.pg(record,'UPDATE writer_calls SET finished_at=now(),status=$3,usage=$4::jsonb,diagnostic=$5::jsonb WHERE run_id=$1 AND attempt=$2;SELECT $6::jsonb AS context;',
   '={{ [$json.db_run_id,$json.writer_attempt,$json.writer_validation.valid?"validated":"failed",JSON.stringify($json.writer_response.usage||null),JSON.stringify({validation:$json.writer_validation,provider_error:$json.writer_response.error}),JSON.stringify($json)] }}');
  workflow.code(unwrap,'return [{json:$input.first().json.context}];');
  workflow.chain(reserve(attempt),prepare,acquired);
  workflow.link(acquired,call,0);
  workflow.link(acquired,finish,1);
  workflow.chain(call,assess,record,unwrap);
  if(attempt===4){workflow.link(unwrap,finish);continue;}
  const retry='Retry Gemini After Attempt '+attempt+'?',wait='Wait After Gemini Attempt '+attempt;
  workflow.iff(retry,'={{ $json.writer_retry_seconds > 0 }}');
  workflow.node(wait,'wait',{resume:'timeInterval',amount:'={{ $json.writer_retry_seconds }}',unit:'seconds'});
  workflow.link(unwrap,retry);
  workflow.link(retry,wait,0);
  workflow.link(retry,finish,1);
  workflow.link(wait,reserve(attempt+1));
 }
}
module.exports={addWriterAttempts};
