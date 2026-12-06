/** Real owner-isolated development SQL + Express orchestration. Storage transport
 * is an in-memory substitute, actual Sharp decoding is exercised. No providers. */
import { beforeAll,afterAll,describe,it,expect,vi } from "vitest";
import { createServer,type Server } from "node:http";
import { Readable } from "node:stream";
import express from "express";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { readFileSync } from "node:fs";
const fake=vi.hoisted(()=>({files:new Map<string,Buffer>()}));
vi.mock("@clerk/express",()=>({
  getAuth:(req:any)=>({userId:req.headers["x-synthetic-owner"]||null}),
  requireAuth:()=> (_req:any,_res:any,next:any)=>next(),
}));
vi.mock("../lib/objectStorage",()=>({
  ObjectStorageService:class { getPrivateObjectDir(){return "/synthetic-bucket/private";} },
  signObjectURL:vi.fn(async()=>"https://synthetic.invalid/private-upload"),
  objectStorageClient:{bucket:(bucket:string)=>({
    getFiles:async({prefix}:any)=>[[...fake.files.keys()].filter(k=>k.startsWith(`${bucket}/${prefix}`)).map(k=>({name:k.slice(bucket.length+1)}))],
    file:(object:string)=>({
      getMetadata:async()=>[{size:fake.files.get(`${bucket}/${object}`)?.length??0}],
      download:async({start=0,end=Number.MAX_SAFE_INTEGER}:any={})=>[fake.files.get(`${bucket}/${object}`)!.subarray(start,end+1)],
      save:async(bytes:Buffer)=>{fake.files.set(`${bucket}/${object}`,bytes);},
      delete:async()=>{fake.files.delete(`${bucket}/${object}`);},
      createReadStream:()=>Readable.from(fake.files.get(`${bucket}/${object}`)??Buffer.alloc(0)),
    }),
  })},
}));
vi.mock("@workspace/db",async original=>({
  ...await original<typeof import("@workspace/db")>(),
  executeEngineReadOnlyQuery:vi.fn(async()=>[{id:"11111111-1111-4111-8111-111111111111",name:"Synthetic peak",
    elevationM:1000,country:null,region:null,latitude:57,longitude:-5,classificationCodes:[]}]),
}));
import { db } from "@workspace/db";
import router from "../routes/mountain-legacy";
import { deleteLegacyPhotoFile,reserveLegacyPhoto,completeLegacyPhoto,legacyMediaReferences,listOwnedLegacyMedia } from "../services/mountainLegacyMedia";
const owner=`legacy-media-${randomUUID()}`,other=`${owner}-other`,photoId=randomUUID();
let server:Server,base:string,image:Buffer;
const staging=(id=photoId)=>`synthetic-bucket/private/mountain-legacy/${owner}/${id}.webp.upload`;
async function request(path:string,identity=owner,method="GET",body?:unknown){
  return fetch(`${base}/mountain-legacy${path}`,{method,headers:{"Content-Type":"application/json",
    ...(identity?{"x-synthetic-owner":identity}:{})},...(body?{body:JSON.stringify(body)}:{})});
}
beforeAll(async()=>{
  image=await sharp({create:{width:40,height:40,channels:3,background:"#88aabb"}}).jpeg().toBuffer();
  const app=express();app.use(express.json());app.use(router);server=createServer(app);
  await new Promise<void>(r=>server.listen(0,"127.0.0.1",r));base=`http://127.0.0.1:${(server.address() as any).port}`;
});
afterAll(async()=>{
  await db.execute(sql`DELETE FROM mountain_legacy_outings WHERE owner_user_id IN (${owner},${other})`);
  await db.execute(sql`DELETE FROM mountain_legacy_photos WHERE owner_user_id IN (${owner},${other})`);
  await new Promise<void>(r=>server.close(()=>r()));
});
describe("private photo lifecycle and ownership",()=>{
  it("fails closed without authentication, including binary reads and inventory",async()=>{
    for(const path of ["/photos",`/photos/${photoId}`]) expect((await request(path,"")).status).toBe(401);
    expect((await request("/photos/upload","","POST",{photoId,sizeBytes:1,contentType:"image/jpeg"})).status).toBe(401);
  });
  it("rejects oversized or unsupported uploads before a reservation",async()=>{
    expect((await request("/photos/upload",owner,"POST",{photoId,sizeBytes:5242881,contentType:"image/jpeg"})).status).toBe(400);
    expect((await request("/photos/upload",owner,"POST",{photoId,sizeBytes:10,contentType:"text/html"})).status).toBe(400);
  });
  it("reserves only in the owner's namespace and prevents changed identity",async()=>{
    const r=await request("/photos/upload",owner,"POST",{photoId,sizeBytes:image.length,contentType:"image/jpeg"});
    expect(r.status).toBe(200);
    await expect(reserveLegacyPhoto(owner,{photoId,sizeBytes:image.length+1,contentType:"image/jpeg"})).rejects.toMatchObject({status:409});
  });
  it("blocks unowned completion, reads and references",async()=>{
    expect((await request(`/photos/${photoId}/complete`,other,"POST")).status).toBe(404);
    expect((await request(`/photos/${photoId}`,other)).status).toBe(404);
    expect(await (await request("/photos",other)).json()).toMatchObject({photos:[],usedBytes:0});
  });
  it("validates and strips raw metadata, then serves only authenticated WebP",async()=>{
    const upload=await fetch(`${base}/mountain-legacy/photos/${photoId}/content`,{method:"PUT",
      headers:{"Content-Type":"application/octet-stream","x-synthetic-owner":owner},body:new Uint8Array(image)});
    expect(upload.status).toBe(200);
    const r=await request(`/photos/${photoId}/complete`,owner,"POST");
    expect(r.status).toBe(200);expect(await r.json()).toEqual({reference:`legacy-photo:${photoId}`});
    const get=await request(`/photos/${photoId}`);
    expect(get.headers.get("cache-control")).toBe("private, no-store");
    const bytes=Buffer.from(await get.arrayBuffer()),meta=await sharp(bytes).metadata();
    expect(meta.format).toBe("webp");expect(meta.exif).toBeUndefined();expect(meta.icc).toBeUndefined();
    expect(fake.files.has(staging())).toBe(false);
  });
  it("rejects cross-owner raw writes and oversized payloads before saving objects",async()=>{
    const cross=await fetch(`${base}/mountain-legacy/photos/${photoId}/content`,{method:"PUT",
      headers:{"Content-Type":"application/octet-stream","x-synthetic-owner":other},body:new Uint8Array(image)});
    expect(cross.status).toBe(404);
    const id=randomUUID();
    const oversized=await fetch(`${base}/mountain-legacy/photos/${id}/content`,{method:"PUT",
      headers:{"Content-Type":"application/octet-stream","x-synthetic-owner":owner},body:new Uint8Array(5242881)});
    expect(oversized.status).toBe(413);expect(fake.files.has(staging(id))).toBe(false);
  });
  it("regeneration preserves raw binary instead of JSON-stringifying a Blob",()=>{
    const source=readFileSync(new URL("../../../../lib/api-client-react/src/generated/api.ts",import.meta.url),"utf8");
    expect(source).toMatch(/body:\s*uploadLegacyPhotoBytesBody/);
    expect(source).not.toMatch(/JSON\.stringify\(\s*uploadLegacyPhotoBytesBody/);
  });
  it("has idempotent completion after a lost response",async()=>{
    expect(await completeLegacyPhoto(owner,photoId)).toEqual({reference:`legacy-photo:${photoId}`});
  });
  it("cannot overwrite a sanitized final photo by replaying its staging URL",async()=>{
    fake.files.set(staging(),Buffer.from("not an image"));
    expect(await completeLegacyPhoto(owner,photoId)).toEqual({reference:`legacy-photo:${photoId}`});
    expect((await sharp(Buffer.from(await (await request(`/photos/${photoId}`)).arrayBuffer())).metadata()).format).toBe("webp");
  });
  it("prevents cross-owner photo attachment and keeps an attached photo undeletable",async()=>{
    const body={outings:[{
      id:"media-memory",revision:1,peaks:[{id:"11111111-1111-4111-8111-111111111111",name:"Untrusted",elevationM:null,country:null,region:null,latitude:null,longitude:null,classificationCodes:[]}],
      date:{precision:"unknown"},gain:{source:"unknown"},distanceKm:null,route:"",notes:"",photos:[`legacy-photo:${photoId}`],
      createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),deleted:false,mergedInto:null,linkedGpsId:null,mergedOriginals:[],
    }]};
    expect((await request("",other,"PUT",body)).status).toBe(409);
    expect((await request("",owner,"PUT",body)).status).toBe(200);
    expect((await request(`/photos/${photoId}`,owner,"DELETE")).status).toBe(409);
    const inventory:any=await(await request("/photos")).json();
    expect(inventory.photos).toEqual([expect.objectContaining({photoId,referenced:true})]);
  });
  it("deletes both finalized and staging bytes after references are removed; retry is safe",async()=>{
    await db.execute(sql`DELETE FROM mountain_legacy_outings WHERE owner_user_id=${owner} AND outing_id='media-memory'`);
    expect((await request(`/photos/${photoId}`,owner,"DELETE")).status).toBe(200);
    expect((await request(`/photos/${photoId}`,owner,"DELETE")).status).toBe(200);
    expect((await request(`/photos/${photoId}`)).status).toBe(404);
    expect(fake.files.has(staging())).toBe(false);
  });
  it("checks archived references as well as the visible current photo strip",()=>{
    expect(legacyMediaReferences({photos:[],mergedOriginals:[{photos:[`legacy-photo:${photoId}`]}]})).toEqual([photoId]);
    expect(()=>legacyMediaReferences({photos:[],mergedOriginals:[{photos:["file:///another-owner/private.jpg"]}]})).toThrow("Back up all device photos");
  });
  it("retains a photo referenced only by an active merge archive",async()=>{
    const id=randomUUID();await reserveLegacyPhoto(owner,{photoId:id,sizeBytes:image.length,contentType:"image/jpeg"});
    fake.files.set(staging(id),image);await completeLegacyPhoto(owner,id);
    const payload={photos:[],deleted:false,mergedInto:null,mergedOriginals:[{photos:[`legacy-photo:${id}`]}]};
    await db.execute(sql`INSERT INTO mountain_legacy_outings(owner_user_id,outing_id,revision,payload)
      VALUES(${owner},'archived-memory',1,${JSON.stringify(payload)}::jsonb)`);
    await expect(deleteLegacyPhotoFile(owner,id)).rejects.toMatchObject({status:409});
    await db.execute(sql`DELETE FROM mountain_legacy_outings WHERE owner_user_id=${owner} AND outing_id='archived-memory'`);
    await deleteLegacyPhotoFile(owner,id);
  });
  it("rejects invalid image bytes without marking the reservation ready",async()=>{
    const id=randomUUID();await reserveLegacyPhoto(owner,{photoId:id,sizeBytes:12,contentType:"image/jpeg"});
    fake.files.set(staging(id),Buffer.alloc(12));
    await expect(completeLegacyPhoto(owner,id)).rejects.toMatchObject({status:415});
    const rows=await db.execute(sql`SELECT state FROM mountain_legacy_photos WHERE owner_user_id=${owner} AND photo_id=${id}`);
    expect(rows.rows[0]?.state).toBe("reserved");
    await deleteLegacyPhotoFile(owner,id);
  });
  it("enforces owner count and byte quotas transactionally",async()=>{
    const quotaOwner=`${owner}-quota`;
    try {
      await db.execute(sql`INSERT INTO mountain_legacy_photos(owner_user_id,photo_id,object_path,size_bytes,content_type)
        SELECT ${quotaOwner},i::text,'/synthetic',524288,'image/jpeg' FROM generate_series(1,200) i`);
      await expect(reserveLegacyPhoto(quotaOwner,{photoId:randomUUID(),sizeBytes:100,contentType:"image/jpeg"})).rejects.toMatchObject({status:413});
    } finally {await db.execute(sql`DELETE FROM mountain_legacy_photos WHERE owner_user_id=${quotaOwner}`);}
  });
  it("account-erasure inventory covers owned orphans but never a similar owner's directory",async()=>{
    fake.files.set(staging(),Buffer.from("orphan"));
    fake.files.set(`synthetic-bucket/private/mountain-legacy/${other}/other.webp`,Buffer.from("private"));
    expect(await listOwnedLegacyMedia(owner)).toEqual([`/${staging()}`]);
    const source=readFileSync(new URL("../services/accountDeletion.ts",import.meta.url),"utf8");
    expect(source).toContain("...await listOwnedLegacyMedia(owner)");
    for(const table of ["mountain_legacy_photos","mountain_legacy_verifications"])
      expect(source).toContain(`["${table}", ["owner_user_id"]]`);
  });
});
