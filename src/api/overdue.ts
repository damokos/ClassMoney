import { requireAuthenticatedUser, requireTreasurer } from "../auth/authorization";
import type { AuthContext } from "../auth/types";
import { getClassById } from "../db/repositories/classes";
import { requireActiveClass } from "../services/class-state";

import { successResponse } from "../http/response";
import type { Env } from "../types/env";

export async function remindOverdue(env: Env, auth: AuthContext | null, classId: number) {
  const actor = auth?.user ?? null;
  requireAuthenticatedUser(actor);
  requireTreasurer(actor, classId);
  const schoolClass = await getClassById(env.DB, classId);
  requireActiveClass(schoolClass);
  const now = new Date();
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Budapest" }).format(now);
  const title = schoolClass.displayName + ": Lejárt befizetésed van. Kérjük, ellenőrizd a tételeket a ClassMoney szülői felületén.";
  // The existing unique recipient index makes concurrent clicks safe per class and day.
  const created = await env.DB.prepare(`
    INSERT OR IGNORE INTO notification_events
      (notification_type_id,user_id,class_id,entity_type,entity_id,payload,created_at,delivery_claimed_at)
    SELECT DISTINCT t.id,u.id,?, ?, ?,json_object('title',?, 'className',?),?,?
    FROM charges q JOIN children c ON c.id=q.child_id AND c.active=1
    JOIN user_children uc ON uc.child_id=c.id JOIN users u ON u.id=uc.user_id AND u.active=1
    JOIN notification_types t ON t.code='OVERDUE_REMINDER'
    WHERE q.class_id=? AND q.status='PENDING' AND q.due_date < ?
    RETURNING id,user_id
  `).bind(classId, "overdue_"+today, classId,title,schoolClass.displayName,now.toISOString(),now.toISOString(),classId,today)
    .all<{id:number;user_id:number}>();
  const recipients = await env.DB.prepare(`
    SELECT u.id,u.email FROM users u LEFT JOIN notification_settings s ON s.user_id=u.id
    WHERE u.active=1 AND COALESCE(s.email_enabled,1)=1 AND u.id IN
      (SELECT user_id FROM notification_events WHERE entity_type=? AND class_id=?)
  `).bind("overdue_"+today,classId).all<{id:number;email:string}>();
  const fresh = new Set(created.results.map(event => event.user_id));
  const recipientsToMail = recipients.results.filter(user => fresh.has(user.id));
  let sent = 0;
  if (env.BREVO_API_KEY && env.BREVO_SENDER_EMAIL) {
    for (let start = 0; start < recipientsToMail.length; start += 50) {
      const group = recipientsToMail.slice(start, start + 50);
      try {
        const response = await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: {"api-key": env.BREVO_API_KEY, "content-type": "application/json"},
          body: JSON.stringify({
            sender: {email: env.BREVO_SENDER_EMAIL, name: env.BREVO_SENDER_NAME || "ClassMoney"},
            subject: "ClassMoney – Lejárt befizetés",
            textContent: title,
            messageVersions: group.map(user => ({to: [{email: user.email}]})),
          }),
          signal: AbortSignal.timeout(15000),
        });
        if (!response.ok) break;
      } catch {
        break; // Pending events can be retried by the regular digest.
      }
      const params = group.map(() => "?").join(",");
      await env.DB.prepare(`UPDATE notification_events SET status='SENT',
        sent_at=?,delivery_claimed_at=NULL WHERE class_id=? AND entity_type=?
        AND user_id IN (${params})`).bind(now.toISOString(),classId,"overdue_"+today,...group.map(u=>u.id)).run();
      sent += group.length;
    }
  }
  return successResponse({ created: fresh.size, sent });
}
