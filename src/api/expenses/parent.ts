import { requireAuthenticatedUser } from "../../auth/authorization";
import type { AuthContext } from "../../auth/types";
import { ForbiddenError } from "../../http/errors";
import { successResponse } from "../../http/response";

export async function requireParentLink(db: D1Database, userId: number, classId: number) {
  const link = await db.prepare(`
    SELECT 1 FROM children c JOIN user_children uc ON uc.child_id=c.id
    WHERE c.class_id=? AND c.active=1 AND uc.user_id=? LIMIT 1
  `).bind(classId,userId).first();
  if (!link) throw new ForbiddenError("Class access required");
}

export async function parentExpenses(db: D1Database, auth: AuthContext | null, classId: number) {
  const user = auth?.user ?? null;
  requireAuthenticatedUser(user);
  await requireParentLink(db,user.id,classId);
  const rows = await db.prepare(`
    SELECT e.id,e.title,e.category,e.expense_date AS expenseDate,e.note,e.amount,
           cl.currency,cl.currency_decimals AS currencyDecimals
    FROM expenses e JOIN classes cl ON cl.id=e.class_id
    WHERE e.class_id=? AND e.status!='CANCELLED' ORDER BY e.expense_date DESC,e.id DESC
  `).bind(classId).all();
  return successResponse({expenses: rows.results});
}
