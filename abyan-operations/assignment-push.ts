import { request } from 'node:http';
type AssignmentEvent = { pushAssignee?: string; at: string };
export function startAssignmentPush(read: () => {id:string;internalHistory:AssignmentEvent[]}[]) {
  const sent = new Set<string>();
  async function pump() {
    try {
      for (const item of read()) for (const [i,event] of item.internalHistory.entries()) {
        const id=item.id+':'+i;
        if(!event.pushAssignee || sent.has(id)) continue;
        await new Promise<void>((resolve,reject)=>{
          const req=request({socketPath:'/run/abyan-push/operations.sock',path:'/assignment',method:'POST',headers:{'Content-Type':'application/json'}},res=>{
            res.resume();res.statusCode===204?resolve():reject(new Error('queue unavailable'));
          });
          req.setTimeout(3000,()=>req.destroy(new Error('timeout')));
          req.on('error',reject);req.end(JSON.stringify({id,incidentId:item.id,user:event.pushAssignee,at:event.at}));
        });
        sent.add(id);
      }
    } catch { console.warn('Operations push queue temporarily unavailable'); }
    finally { setTimeout(pump,10000).unref(); }
  }
  void pump();
}
