package us.xiaogushi.liao;

import android.webkit.*;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.UUID;
import org.json.JSONObject;

/**
 * Two short-lived local documents use structured clone so File/Blob/ArrayBuffer
 * drafts never need to be sent over the network. The source remains untouched.
 */
final class DraftTransfer {
    private final String oldOrigin, target, path = "/_transfer/" + UUID.randomUUID();
    private final int account, actor;
    DraftTransfer(String from, String to, int account, int actor) {
        oldOrigin = from;
        target = to;
        this.account = account;
        this.actor = actor;
    }

    String url() { return target + path; }
    WebResourceResponse intercept(WebResourceRequest request) {
        String url = request.getUrl().toString();
        boolean child = url.equals(oldOrigin + path) && !request.isForMainFrame();
        if (!child && !(request.isForMainFrame() && url.equals(url())))
            return new WebResourceResponse("text/plain", "utf-8", 403, "Blocked", Collections.emptyMap(), null);
        String html = "<!doctype html><meta charset=utf-8><script>const source=" + JSONObject.quote(oldOrigin)
          + ",target=" + JSONObject.quote(target) + ",id=" + account + ",actor=" + actor + ";" + """
          const dbs=[['team-chat-local-drafts','pending-uploads','key'],['team-chat-voice-drafts','draft','accountId'],['team-chat-handwriting-drafts','channel-drafts','key'],['bible-copywork-drafts','drafts','id']];
          function use([name,store,keyPath],rows) {
            return new Promise((ok,fail)=>{
              const open=indexedDB.open(name,1);
              open.onupgradeneeded=()=>open.result.createObjectStore(store,{keyPath});
              open.onerror=open.onblocked=()=>fail();
              open.onsuccess=()=>{
                const db=open.result, tx=db.transaction(store,rows?'readwrite':'readonly'), table=tx.objectStore(store);
                const read=table.getAll();
                tx.oncomplete=()=>{
                  db.close();
                  ok(read.result.filter(x=>store==='pending-uploads' ? x.accountId===actor :
                    x.accountId===id && (store!=='channel-drafts'||x.actorId===actor)));
                };
                tx.onabort=()=>{db.close();fail()};
                if(rows) for(const row of rows) table.put(row);
              };
            });
          }
          async function send(){
            const keys=Object.keys(localStorage).filter(k=>['team-chat-current-channel','team-chat-token','team-chat-msgwin-'+id].includes(k)||k.startsWith('changliao-draft-'+id+'-'));
            const pairs=keys.map(k=>[k,localStorage.getItem(k)]);
            const drafts=await Promise.all(dbs.map(d=>use(d)));
            parent.postMessage({pairs,drafts},target);
          }
          async function save({pairs,drafts}){
            if(!pairs.some(([k,v])=>k==='team-chat-token'&&v))throw Error();
            await Promise.all(dbs.map((d,i)=>use(d,drafts[i])));
            for(const [k,v] of pairs) if(k!=='team-chat-token') localStorage.setItem(k,v);
            localStorage.setItem('team-chat-token',pairs.find(([k])=>k==='team-chat-token')[1]);
            window.transferDone=1;
          }
          if(self!==top)send().catch(()=>parent.postMessage(null,target));
          else {
            const frame=document.createElement('iframe');
            window.onmessage=e=>{
              if(e.origin===source&&e.source===frame.contentWindow)save(e.data).catch(()=>window.transferDone=-1);
            };
            frame.src=source+location.pathname;
            document.documentElement.appendChild(frame);
          }
          </script>
          """;
        return new WebResourceResponse("text/html", "utf-8", 200, "OK",
                Collections.singletonMap("Cache-Control","no-store"),new ByteArrayInputStream(html.getBytes(StandardCharsets.UTF_8)));
    }
}
