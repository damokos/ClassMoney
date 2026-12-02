import { requireAuthenticatedUser, requireTreasurer } from "../../auth/authorization";
import type { AuthContext } from "../../auth/types";
import { getClassById } from "../../db/repositories/classes";
import { getExpenseByIdForClass } from "../../db/repositories/expenses";
import { BadRequestError, ConflictError, NotFoundError } from "../../http/errors";
import { successResponse } from "../../http/response";
import { requireActiveClass } from "../../services/class-state";

export async function editExpense(request: Request, db: D1Database, auth: AuthContext | null, classId: number, id: number) {
  const user = auth?.user ?? null;
  requireAuthenticatedUser(user);
  requireTreasurer(user, classId);
  requireActiveClass(await getClassById(db, classId));
  const old = await getExpenseByIdForClass(db, classId, id);
  if (!old) throw new NotFoundError("Expense not found");
  const input = await request.json<Record<string, unknown>>().catch(() => null);
  if (!input || typeof input !== "object") throw new BadRequestError("Invalid expense");
  const expected = input.original as Record<string, unknown> | undefined;
  const fields = ["expenseDate","title","category","amount","note","payer","account","status"] as const;
  if (!expected || old.status === "CANCELLED" || fields.some(key => old[key] !== expected[key])) {
    throw new ConflictError("A tétel megváltozott. Frissítsd az oldalt.");
  }
  function field(key: string, limit: number, required = false) {
    const value = input![key];
    if (typeof value !== "string" || value.trim().length > limit || (required && !value.trim())) {
      throw new BadRequestError("Invalid " + key);
    }
    return value.trim() || null;
  }
  const date = field("expenseDate",10,true);
  const amount = input.amount;
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || typeof amount !== "number" || !Number.isSafeInteger(amount) || amount <= 0) {
    throw new BadRequestError("Invalid date or amount");
  }
  const account = field("account",64);
  if (old.status === "PAID" && (date !== old.expenseDate || amount !== old.amount || account !== old.account)) {
    throw new ConflictError("Rendezett tételnél az összeg, a dátum és a számlaszám zárolt.");
  }
  const update = await db.prepare(`
    UPDATE expenses SET expense_date=?,title=?,category=?,amount=?,note=?,payer=?,account=?
    WHERE class_id=? AND id=? AND expense_date=? AND title=? AND category=? AND amount=?
      AND note IS ? AND payer IS ? AND account IS ? AND status=?
  `).bind(date,field("title",4096,true),field("category",4096,true),amount,field("note",2000),field("payer",160),account,
    classId,id,...fields.map(key => old[key])).run();
  if (!update.meta.changes) throw new ConflictError("A tétel megváltozott. Frissítsd az oldalt.");
  return successResponse({id});
}
