"use client";
import { useState } from "react";
export function LearnerDataControls(){
 const [confirm,setConfirm]=useState(false),[busy,setBusy]=useState(false),[status,setStatus]=useState("");
 async function remove(){
  setBusy(true);setStatus("");
  try {
   const response=await fetch("/api/learner-data",{method:"DELETE"});
   if(!response.ok)throw Error("Server deletion could not be confirmed.");
   const data=await response.json();
   if(!data.deleted&&!data.localOnly)throw Error("Server deletion could not be confirmed.");
   for(const key of Object.keys(localStorage))if(key.startsWith("linguathread.")||key.startsWith("nuevo-flow."))localStorage.removeItem(key);
   // The curriculum/cache is public content, not a learner record.
   setConfirm(false);setStatus(data.localOnly?"Local learning records erased.":"Learning records for this installation erased.");
  }catch{setStatus("Deletion could not be confirmed. No local learning records were cleared. Reconnect or contact support.");}
  finally{setBusy(false);}
 }
 return <section aria-label="Manage learning records" className="information-data">
  {!confirm?<button className="text-action" onClick={()=>setConfirm(true)} disabled={busy}>Erase this installation’s learning records</button>:<>
   <p><strong>This is permanent.</strong> Your language settings, lesson progress, review history and unfinished responses on this installation will be erased, including associated server records if available. This cannot be recovered.</p>
   <button type="button" className="primary-action" disabled={busy} onClick={remove}>{busy?"Erasing…":"Erase learning records"}</button>
   <button type="button" className="text-action" disabled={busy} onClick={()=>setConfirm(false)}>Cancel</button>
  </>}{status&&<p role="status">{status}</p>}
 </section>
}
