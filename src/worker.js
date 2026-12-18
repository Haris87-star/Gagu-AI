export default { async fetch(request, env) {
 const url = new URL(request.url);
 if(url.pathname==="/api/health")return Response.json({status:"ok",aiBinding:!!env.AI,pilotConfigured:!!env.PILOT_TOKEN},{headers:{"Cache-Control":"no-store"}});
 if (!["/api/chat","/api/image","/api/connect"].includes(url.pathname)) {const asset=await env.ASSETS.fetch(request);const headers=new Headers(asset.headers);headers.set("X-Content-Type-Options","nosniff");headers.set("Referrer-Policy","no-referrer");headers.set("X-Frame-Options","DENY");headers.set("Content-Security-Policy","default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");return new Response(asset.body,{status:asset.status,headers});}
 if (request.method !== "POST") return Response.json({error:"Method not allowed"},{status:405});
 // Private pilot only: configure PILOT_TOKEN as a Worker secret.
 if(!env.PILOT_TOKEN)return Response.json({error:"Server setup incomplete: configure PILOT_TOKEN in Cloudflare."},{status:503});
 if (request.headers.get("Authorization") !== "Bearer "+env.PILOT_TOKEN) return Response.json({error:"Pilot access required"},{status:401});
 if(url.pathname==="/api/connect")return Response.json({connected:true},{headers:{"Cache-Control":"no-store"}});
 try {
 if(!request.headers.get("Content-Type")?.toLowerCase().startsWith("application/json"))return Response.json({error:"JSON required"},{status:415});
 const reader=request.body?.getReader();if(!reader)return Response.json({error:"Missing body"},{status:400});
 const decoder=new TextDecoder();let raw="",size=0;
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>96000){await reader.cancel();return Response.json({error:"Request too large"},{status:413});}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();
 if(raw.length>24000) return Response.json({error:"Request too large"},{status:413});
 let payload;try{payload=JSON.parse(raw);}catch{return Response.json({error:"Invalid JSON"},{status:400});}
 if(!payload||typeof payload!=="object")return Response.json({error:"Invalid request"},{status:400});
 if(url.pathname==="/api/image"){
 const prompt=payload.prompt;
 if(typeof prompt!=="string"||!prompt.trim()||prompt.length>1000)return Response.json({error:"Invalid image prompt"},{status:400});
 const image=await env.AI.run("@cf/stabilityai/stable-diffusion-xl-base-1.0",{prompt});
 return new Response(image,{headers:{"Content-Type":"image/png","Cache-Control":"no-store"}});
 }
 const {messages}=payload;
 if(!Array.isArray(messages)||!messages.length||messages.length>20||messages.some(m=>!m||!["user","assistant"].includes(m.role)||typeof m.content!=="string"||m.content.length>4000)||messages.at(-1).role!=="user") return Response.json({error:"Invalid messages"},{status:400});
 const result=await env.AI.run(env.CHAT_MODEL || "@cf/meta/llama-3.1-8b-instruct-fast",{messages:[{role:"system",content:"You are Gagu AI, a helpful multilingual assistant. Be accurate and acknowledge uncertainty."},...messages],max_tokens:768});
 if(typeof result.response!=="string") throw new Error("Invalid provider response");
 return Response.json({reply:result.response});
 } catch (error) {console.error("AI request failed",error?.name,error?.message);const detail=String(error?.message||"");const reason=/quota|limit|neurons|429/i.test(detail)?"quota_or_rate_limit":/model|not found|404/i.test(detail)?"model_unavailable":/binding|undefined/i.test(detail)?"binding_error":"provider_error";return Response.json({error:"AI provider request failed ("+reason+"): "+detail.replace(/Bearer\s+\S+/gi,"[redacted]").replace(/https?:\/\/\S+/gi,"[url]").split(env.PILOT_TOKEN||"\u0000").join("[redacted]").slice(0,350),reason,model:url.pathname==="/api/image"?"@cf/stabilityai/stable-diffusion-xl-base-1.0":(env.CHAT_MODEL||"@cf/meta/llama-3.1-8b-instruct-fast"),providerCode:detail.match(/\b\d{4,6}\b/)?.[0]||null,diagnostic:detail.replace(/Bearer\s+\S+/gi,"[redacted]").replace(/https?:\/\/\S+/gi,"[url]").split(env.PILOT_TOKEN||"\u0000").join("[redacted]").slice(0,350)},{status:502});}
}};