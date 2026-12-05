import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

async function loadCatalog(){
  class FakeImage {
    set src(value){
      this._src=value;
      this.naturalWidth=2048;
      this.naturalHeight=512;
      queueMicrotask(()=>this.onload && this.onload());
    }
    get src(){ return this._src; }
  }
  const context={Object,Array,Number,JSON,TypeError,RangeError,Promise,Error,Image:FakeImage};
  context.window=context;
  const layout=await readFile(new URL("../../src/campaign/reference-layout.js",import.meta.url),"utf8");
  const catalog=await readFile(new URL("../../src/campaign/reference-catalog.js",import.meta.url),"utf8");
  vm.runInNewContext(layout,context);
  vm.runInNewContext(catalog,context);
  return context.MWCampaignReferenceCatalog;
}

test("catalog registers all 12 VGMaps WebP references in campaign order",async()=>{
  const api=await loadCatalog();
  assert.equal(api.count,12);
  const entries=api.list();
  assert.equal(entries[0].id,10211);
  assert.equal(entries[11].id,10223);
  assert.equal(entries[10].id,10222);
  assert.equal(entries[0].credit,"Spanettone");
  assert.equal(entries.every(entry=>entry.url.startsWith("https://vgmaps.de/files/snes/maps/") && entry.format==="image/webp"),true);
  assert.throws(()=>api.get(0),/between 1 and 12/);
  assert.throws(()=>api.get(13),/between 1 and 12/);
});

test("remote reference loader reports natural dimensions and aspect ratio",async()=>{
  const api=await loadCatalog();
  const loaded=await api.load(1);
  assert.equal(loaded.width,2048);
  assert.equal(loaded.height,512);
  assert.equal(loaded.aspectRatio,4);
  assert.equal(loaded.reference.index,1);
});

test("remote reference loader calibrates using loaded image dimensions",async()=>{
  const api=await loadCatalog();
  const loaded=await api.loadAndCalibrate(8,{worldWidth:200,worldHeight:50,depth:4});
  assert.equal(loaded.imageWidth,2048);
  assert.equal(loaded.imageHeight,512);
  assert.equal(loaded.calibration.scaleX,200/2048);
  assert.equal(loaded.calibration.scaleY,50/512);
  assert.equal(loaded.calibration.point(0,0).z,4);
});
