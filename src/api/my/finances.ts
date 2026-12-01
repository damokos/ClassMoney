import type { Env } from "../../types/env";
import type { AuthContext } from "../../auth/context";
import { requireAuthenticatedUser } from "../../auth/authorization";
import { listChildrenForUser } from "../../db/repositories/children";
import { listChargesForUser } from "../../db/repositories/charges";
import { successResponse } from "../../http/response";

export async function myFinancesHandler(
  request: Request,
  env: Env,
  authContext: AuthContext | null,
): Promise<Response> {
  const user = authContext?.user ?? null;

  requireAuthenticatedUser(user);

  const [children, charges, expenses] = await Promise.all([
    listChildrenForUser(env.DB, user.id),
    listChargesForUser(env.DB, user.id),
    env.DB.prepare(`
      SELECT cl.display_name AS className, e.title,e.note,e.category,e.amount,
        e.expense_date AS expenseDate,cl.currency,cl.currency_decimals AS currencyDecimals
      FROM expenses e JOIN classes cl ON cl.id=e.class_id
      WHERE e.status!='CANCELLED' AND EXISTS (
        SELECT 1 FROM children c JOIN user_children uc ON uc.child_id=c.id
        WHERE c.class_id=e.class_id AND c.active=1 AND uc.user_id=?
      ) ORDER BY e.expense_date DESC,e.id DESC
    `).bind(user.id).all(),
  ]);

  return successResponse({
    expenses: expenses.results,
    children: children.map((child) => ({
      id: child.id,
      name: child.name,
      classId: child.classId,
      classDisplayName: child.classDisplayName,
      bankAccountNumber: child.bankAccountNumber,
    })),
    charges: charges.map((charge) => ({
      id: charge.id,
      childId: charge.childId,
      title: charge.title,
      amount: charge.amount,
      currency: charge.currency,
      currencyDecimals: charge.currencyDecimals,
      dueDate: charge.dueDate,
      status: charge.status,
      paidAt: charge.paidAt,
    })),
  });
}
