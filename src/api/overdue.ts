import { requireAuthenticatedUser, requireTreasurer } from "../auth/authorization";
import type { AuthContext } from "../auth/types";
import { getClassById } from "../db/repositories/classes";
import { requireActiveClass } from "../services/class-state";

import { successResponse } from "../http/response";
import type { Env } from "../types/env";

import { loadDigestTemplates, renderDigest, type DigestEvent } from "../services/digest-renderer";

export async function remindOverdue(env: Env, auth: AuthContext | null, classId: number, origin: string) {
  const actor = auth?.user ?? null;
  requireAuthenticatedUser(actor);
  requireTreasurer(actor, classId);
  const schoolClass = await getClassById(env.DB, classId);
  requireActiveClass(schoolClass);
  const now = new Date();
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Budapest" }).format(now);
  const title = schoolClass.displayName + ": Lejárt befizetésed van. Kérjük, ellenőrizd a tételeket a ClassMoney szülői felületén.";
  const link = new URL(env.APP_URL || origin);
  link.hash = "parent";
  // Snapshot each guardian's items with the notification so retries use the same list.
  const created = await env.DB.prepare(`
    INSERT OR IGNORE INTO notification_events
      (notification_type_id,user_id,class_id,entity_type,entity_id,payload,created_at,delivery_claimed_at)
    SELECT (SELECT id FROM notification_types WHERE code='OVERDUE_REMINDER'), user_id, ?, ?, ?,
      json_object('title',?, 'className',?, 'currency',?, 'currencyDecimals',?, 'appUrl',?,
        'items',json_group_array(json_object('chargeId',id,'childId',child_id,'childName',name,
          'title',title,'amount',amount,'dueDate',due_date))), ?, ?
    FROM (
      SELECT uc.user_id,q.id,q.child_id,c.name,q.title,q.amount,q.due_date
      FROM charges q JOIN children c ON c.id=q.child_id AND c.active=1
      JOIN user_children uc ON uc.child_id=c.id JOIN users u ON u.id=uc.user_id AND u.active=1
      WHERE q.class_id=? AND q.status='PENDING' AND q.due_date < ?
      ORDER BY uc.user_id,c.name,q.due_date,q.id
    ) GROUP BY user_id
    RETURNING id,user_id,payload
  `).bind(classId,"overdue_"+today,classId,title,schoolClass.displayName,schoolClass.currency,
    schoolClass.currencyDecimals,link.href,now.toISOString(),now.toISOString(),classId,today)
    .all<{id:number;user_id:number;payload:string}>();
  const recipients = await env.DB.prepare(`
    SELECT u.id,u.email FROM users u LEFT JOIN notification_settings s ON s.user_id=u.id
    WHERE u.active=1 AND COALESCE(s.email_enabled,1)=1 AND u.id IN
      (SELECT user_id FROM notification_events WHERE entity_type=? AND class_id=?)
  `).bind("overdue_"+today,classId).all<{id:number;email:string}>();
  const fresh = new Set(created.results.map(event => event.user_id));
  const recipientsToMail = recipients.results.filter(user => fresh.has(user.id));
  let sent = 0;
  if (recipientsToMail.length && env.BREVO_API_KEY && env.BREVO_SENDER_EMAIL) {
    const templates = await loadDigestTemplates(env.ASSETS);
    const events = new Map(created.results.map(row => [row.user_id, {
      id:row.id, code:"OVERDUE_REMINDER", classId, entityType:"overdue", entityId:classId,
      payload:JSON.parse(row.payload),
    } satisfies DigestEvent]));
    for (let start = 0; start < recipientsToMail.length; start += 50) {
      const group = recipientsToMail.slice(start, start + 50);
      try {
        const response = await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: {"api-key": env.BREVO_API_KEY, "content-type": "application/json"},
          body: JSON.stringify({
            sender: {email: env.BREVO_SENDER_EMAIL, name: env.BREVO_SENDER_NAME || "ClassMoney"},
            subject: "ClassMoney – Lejárt befizetés",
            htmlContent: "<p>Lejárt befizetés</p>",
            textContent: title,
            messageVersions: group.map(user => {
              const mail = renderDigest({templates, role:"parent", recipientName:null,
                events:[events.get(user.id)!], ownChildIds:[], appUrl:link.href});
              return {to:[{email:user.email}], htmlContent:mail.html, textContent:mail.text};
            }),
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
