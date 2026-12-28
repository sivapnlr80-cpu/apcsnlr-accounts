// Keeps the app's own files on the device so it opens on a slow or lost network.
// Data requests (Apps Script, Google) are other origins or POSTs and are never cached here.
const CACHE='app-v1';
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==CACHE).map(x=>caches.delete(x)))).then(()=>clients.claim())));
async function fresh(req,cache){
  // The page is always checked with the server, so a new version shows at once.
  const res=await fetch(req,req.mode==='navigate'?{cache:'no-cache'}:{});
  if(res.ok){
    // Drop older versions of the same file.
    if(new URL(req.url).search) await cache.delete(req,{ignoreSearch:true});
    await cache.put(req,res.clone());
  }
  return res;
}
self.addEventListener('fetch',e=>{
  const req=e.request,url=new URL(req.url);
  // no-store is the new-version check: it must reach the server, not the saved copy.
  if(req.method!=='GET'||url.origin!==location.origin||req.cache==='no-store') return;
  e.respondWith((async()=>{
    const cache=await caches.open(CACHE),hit=await cache.match(req,{ignoreSearch:req.mode==='navigate'});
    // Versioned files never change, so the saved copy is right.
    if(hit&&url.searchParams.has('v')&&!url.pathname.endsWith('config.js')) return hit;
    const net=fresh(req,cache);
    if(!hit) return net;
    // The page and images: take the network if it answers quickly, else the saved copy.
    e.waitUntil(net.catch(()=>{}));
    return Promise.race([net,new Promise(ok=>setTimeout(()=>ok(hit),2500))]).catch(()=>hit);
  })());
});
