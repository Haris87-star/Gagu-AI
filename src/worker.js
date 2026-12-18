export default { async fetch(request, env) {
 const url = new URL(request.url);
 if (!["/api/chat","/api/image"].includes(url.pathname)) return env.ASSETS.fetch(request);
 if (request.method !== "POST") return Response.json({error:"Method not allowed"},{status:405});
 // Private pilot only: configure PILOT_TOKEN as a Worker secret.
 if (!env.PILOT_TOKEN || request.headers.get("Authorization") !== "Bearer "+env.PILOT_TOKEN) return Response.json({error:"Pilot access required"},{status:401});
 try {
 const raw=await request.text();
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
 const result=await env.AI.run("@cf/meta/llama-3.1-8b-instruct",{messages:[{role:"system",content:"You are Gagu AI, a helpful multilingual assistant. Be accurate and acknowledge uncertainty."},...messages],max_tokens:768});
 if(typeof result.response!=="string") throw new Error("Invalid provider response");
 return Response.json({reply:result.response});
 } catch {return Response.json({error:"Unable to complete the request. Check configuration or try again."},{status:502});}
}};