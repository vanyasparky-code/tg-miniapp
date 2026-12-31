const {quote}=require("./assets/parody-greeting.js");

// Each compare-and-set transition has a unique stage for its segment index.
// Order reservation owns charging; terminal failure and refunds are atomic in the store.
function makeBatchWorker({enabled=false,store,provider,render}){
  const report=job=>{
    const status=job?.status||"unavailable";
    if(!status.startsWith("segment:"))return {status};
    return {status:status.endsWith(":dispatching")?"awaiting_confirmation":"generating",
      complete:job.videos.length,total:job.parts.length};
  };
  async function run(id,text){
    if(!enabled)return {status:"disabled"};
    let order=await store.read(id);
    if(order?.status==="queued"){
      const estimate=quote(text);
      if(estimate.error){
        await store.transition(id,"queued",{status:"failed",reason:estimate.error});
        return report(await store.read(id));
      }
      await store.transition(id,"queued",{status:"segment:0:queued",parts:estimate.parts,videos:[],tokens:estimate.tokens});
      order=await store.read(id);
    }
    const match=/^segment:(\d+):(queued|submitted)$/.exec(order?.status||"");
    if(match){
      const index=Number(match[1]),stage=match[2];
      if(stage==="queued"){
        const dispatching=`segment:${index}:dispatching`;
        if(!await store.transition(id,order.status,{status:dispatching}))return report(await store.read(id));
        try{
          const result=await provider.submit(order.parts[index],{orderId:id,segment:index});
          if(result?.id)await store.transition(id,dispatching,{status:`segment:${index}:submitted`,providerId:result.id});
        }catch(error){
          if(error.definitive===true||error.definitiveGenerationFailure===true)await store.transition(id,dispatching,{status:"failed",reason:"provider_rejected"});
        }
      }else{
        let result;
        try{result=await provider.status(order.providerId);}
        catch{return report(order);}
        if(result?.status==="failed"&&result.definitive===true){
          await store.transition(id,order.status,{status:"failed",reason:"segment_failed"});
        }else if(result?.status==="completed"&&result.video){
          const videos=[...order.videos,result.video],next=videos.length===order.parts.length?"assembly_queued":`segment:${index+1}:queued`;
          await store.transition(id,order.status,{status:next,videos,providerId:null});
        }
      }
      return report(await store.read(id));
    }
    if(order?.status==="assembly_queued"&&await store.transition(id,order.status,{status:"assembling"})){
      try{
        const output=await render(order.videos,id);
        if(!output?.path||output.marked!==true||output.verified!==true)throw Error("Assembly failed verification");
        await store.transition(id,"assembling",{status:"ready",result:output.path});
      }catch{
        await store.transition(id,"assembling",{status:"failed",reason:"assembly_failed"});
      }
    }
    return report(await store.read(id));
  }
  return {run};
}

module.exports={makeBatchWorker};
