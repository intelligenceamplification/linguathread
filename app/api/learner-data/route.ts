import { sql } from "drizzle-orm";
import { getDb } from "../../../db";
import { learners, legacyLearnerClaims } from "../../../db/schema";
import { isSameOriginMutation, learnerForRequest, learnerSessionCookie } from "../../learner-session";

export const dynamic = "force-dynamic";
export async function DELETE(request: Request) {
 if(!isSameOriginMutation(request))return Response.json({error:"Cross-origin request rejected"},{status:403});
 const db=getDb();
 if(!db)return Response.json({localOnly:true});
 const learner=await learnerForRequest(request);
 if(!learner)return Response.json({error:"Installation session is not available"},{status:401});
 // One statement; dependent profile, attempts, completion, evidence and sessions
 // cascade from the authenticated installation. No client-supplied owner ID.
 await db.execute(sql`WITH claims AS (DELETE FROM ${legacyLearnerClaims} WHERE ${legacyLearnerClaims.learnerId} = ${learner}) DELETE FROM ${learners} WHERE ${learners.id} = ${learner}`);
 return Response.json({deleted:true},{headers:{"Set-Cookie":`${learnerSessionCookie}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0`}});
}
