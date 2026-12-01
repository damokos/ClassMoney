import { hasClassRole } from "../auth/authorization";
import type { AuthenticatedUser } from "../auth/types";
import type { Expense } from "../domain/expenses/types";

export function expenseView(expense: Expense, user: AuthenticatedUser) {
  const { payer, account, ...visible } = expense;
  const treasurer = hasClassRole(user, expense.classId, "TREASURER");
  return {
    ...visible,
    ...(treasurer || hasClassRole(user, expense.classId, "PARENT_REPRESENTATIVE") ? { payer } : {}),
    ...(treasurer ? { account } : {}),
  };
}
