import type { Env } from "./types/env";
import { getAuthContext } from "./auth/context";
import { meHandler } from "./api/me";
import { remindOverdue } from "./api/overdue";
import { listClassesHandler } from "./api/classes/list";
import { getClassHandler } from "./api/classes/get";
import { createClassHandler } from "./api/classes/create";
import { updateClassHandler } from "./api/classes/update";
import { archiveClassHandler } from "./api/classes/archive";
import { getFinancesHandler } from "./api/finances/get";
import { myFinancesHandler } from "./api/my/finances";
import { createChildHandler } from "./api/children/create";
import { listChildrenHandler } from "./api/children/list";
import { getChildHandler } from "./api/children/get";
import { updateChildHandler } from "./api/children/update";
import { listUsersHandler } from "./api/users/list";
import { createUserHandler } from "./api/users/create";
import { getUserHandler } from "./api/users/get";
import { updateUserHandler } from "./api/users/update";
import { addUserRoleHandler, removeUserRoleHandler } from "./api/users/roles";
import { updateUserChildrenHandler } from "./api/users/children";
import { getInstitutionNameHandler, setInstitutionNameHandler } from "./api/settings/institution-name";
import { getNotificationsHandler, getNotificationSettingsHandler, saveNotificationSettingsHandler, markNotificationReadHandler, markAllNotificationsReadHandler } from "./api/notifications";
import { payChargeHandler } from "./api/charges/pay";
import { createExpenseHandler } from "./api/expenses/create";
import { editExpense } from "./api/expenses/edit";
import { parentExpenses } from "./api/expenses/parent";
import { getExpenseReceiptHandler } from "./api/expenses/receipt";
import { payExpenseHandler } from "./api/expenses/pay";
import { cancelExpenseHandler } from "./api/expenses/cancel";
import { createFinancialTransactionHandler } from "./api/financial-transactions/create";
import { payFinancialTransactionHandler } from "./api/financial-transactions/pay";
import { cancelFinancialTransactionHandler } from "./api/financial-transactions/cancel";
import { AppError, ForbiddenError } from "./http/errors";
import { errorResponse } from "./http/response";
import { createChargeHandler } from "./api/charges/create";
import { cancelChargeHandler } from "./api/charges/cancel";

function enforceSameOriginMutation(request: Request, url: URL, pathname: string, method: string): void {
  if (!pathname.startsWith("/api/") || !["POST", "PUT", "PATCH", "DELETE"].includes(method)) return;
  const origin = request.headers.get("Origin");
  const fetchSite = request.headers.get("Sec-Fetch-Site");
  if (origin !== url.origin || (fetchSite !== null && fetchSite !== "same-origin")) {
    throw new ForbiddenError("Cross-origin API mutations are not allowed");
  }
}

async function routeRequest(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  try {
    const url = new URL(request.url);
    const pathname = url.pathname;
    const method = request.method;

    enforceSameOriginMutation(request, url, pathname, method);

    const authContext = await getAuthContext(
      request,
      env,
      ctx,
    );

    const reminder = pathname.match(/^\/api\/classes\/(\d+)\/overdue-reminders$/);
    if (method === "POST" && reminder) return await remindOverdue(env, authContext, Number(reminder[1]), url.origin);

    if (method === "GET" && pathname === "/api/me") {
      return meHandler(
        request,
        env,
        authContext,
      );
    }

    if (pathname === "/api/settings/institution-name") {
      if (method === "GET") return getInstitutionNameHandler(request, env, authContext);
      if (method === "PUT") return setInstitutionNameHandler(request, env, authContext);
    }

    if (
      method === "GET" &&
      pathname === "/api/my/finances"
    ) {
      return myFinancesHandler(
        request,
        env,
        authContext,
      );
    }

    if (
      method === "GET" &&
      pathname === "/api/classes"
    ) {
      return listClassesHandler(
        request,
        env,
        authContext,
      );
    }

    if (
      method === "POST" &&
      pathname === "/api/classes"
    ) {
      return createClassHandler(
        request,
        env,
        authContext,
      );
    }

    const classMatch = pathname.match(
      /^\/api\/classes\/(\d+)$/,
    );

    if (classMatch) {
      if (method === "GET") {
        return getClassHandler(
          request,
          env,
          authContext,
        );
      }

      if (method === "PATCH") {
        return updateClassHandler(
          request,
          env,
          authContext,
        );
      }

      if (method === "POST") {
        return archiveClassHandler(request, env, authContext);
      }
    }

    const classFinancesMatch = pathname.match(
      /^\/api\/classes\/(\d+)\/finances$/,
    );

    if (classFinancesMatch) {
      if (method === "GET") {
        return getFinancesHandler(
          request,
          env,
          authContext,
        );
      }
    }

    const classChildrenMatch = pathname.match(
      /^\/api\/classes\/(\d+)\/children$/,
    );

    if (classChildrenMatch) {
      if (method === "GET") {
        return listChildrenHandler(
          request,
          env,
          authContext,
        );
      }

      if (method === "POST") {
        return createChildHandler(
          request,
          env,
          authContext,
        );
      }
    }

    const childMatch = pathname.match(
      /^\/api\/children\/(\d+)$/,
    );

    const scopedChildMatch = pathname.match(
      /^\/api\/classes\/(\d+)\/children\/(\d+)$/,
    );

    if (scopedChildMatch) {
      if (method === "GET") return getChildHandler(request, env, authContext);
      if (method === "PATCH") return updateChildHandler(request, env, authContext);
    }

    if (childMatch) {
      if (method === "GET") {
        return getChildHandler(
          request,
          env,
          authContext,
        );
      }

      if (method === "PATCH") {
        return updateChildHandler(
          request,
          env,
          authContext,
        );
      }
    }

    if (pathname === "/api/users") {
      if (method === "GET") return listUsersHandler(request, env, authContext);
      if (method === "POST") return createUserHandler(request, env, authContext);
    }

    if (pathname === "/api/notifications/preferences") {
      if (method === "GET") return getNotificationSettingsHandler(request, env, authContext);
      if (method === "PUT") return saveNotificationSettingsHandler(request, env, authContext);
    }
    if (method === "GET" && pathname === "/api/notifications") {
      return getNotificationsHandler(request, env, authContext);
    }
    if (method === "POST" && pathname === "/api/notifications/read-all") {
      return markAllNotificationsReadHandler(request, env, authContext);
    }
    const notificationReadMatch = pathname.match(/^\/api\/notifications\/(\d+)\/read$/);
    if (notificationReadMatch && method === "POST") {
      return markNotificationReadHandler(request, env, authContext);
    }

    const userRolesMatch = pathname.match(/^\/api\/users\/(\d+)\/roles$/);
    if (userRolesMatch) {
      if (method === "POST") return addUserRoleHandler(request, env, authContext);
      if (method === "DELETE") return removeUserRoleHandler(request, env, authContext);
    }

    const userChildrenMatch = pathname.match(/^\/api\/users\/(\d+)\/children$/);
    if (userChildrenMatch && method === "PUT") {
      return updateUserChildrenHandler(request, env, authContext);
    }

    const userMatch = pathname.match(
      /^\/api\/users\/(\d+)$/,
    );

    if (userMatch) {
      if (method === "GET") {
        return getUserHandler(
          request,
          env,
          authContext,
        );
      }

      if (method === "PATCH") {
        return updateUserHandler(
          request,
          env,
          authContext,
        );
      }
    }

    const classChargesMatch = pathname.match(
      /^\/api\/classes\/(\d+)\/charges$/,
    );

    if (
      classChargesMatch &&
      method === "POST"
    ) {
      return createChargeHandler(
        request,
        env,
        authContext,
      );
    }

    const chargeCancelMatch = pathname.match(
      /^\/api\/charges\/(\d+)\/cancel$/,
    );

    if (
      chargeCancelMatch &&
      method === "POST"
    ) {
      return cancelChargeHandler(
        request,
        env,
        authContext,
      );
    }

    const chargePayMatch = pathname.match(
      /^\/api\/charges\/(\d+)\/pay$/,
    );

    if (
      chargePayMatch &&
      method === "POST"
    ) {
      return payChargeHandler(
        request,
        env,
        authContext,
      );
    }

    const edit = pathname.match(/^\/api\/classes\/(\d+)\/expenses\/(\d+)$/);
    if (method === "PATCH" && edit) return await editExpense(request,env.DB,authContext,Number(edit[1]),Number(edit[2]));

    const classExpensesMatch = pathname.match(
      /^\/api\/classes\/(\d+)\/expenses$/,
    );

    if (
      classExpensesMatch && method === "GET"
    ) return await parentExpenses(env.DB, authContext, Number(classExpensesMatch[1]));

    if (
      classExpensesMatch &&
      method === "POST"
    ) {
      return createExpenseHandler(
        request,
        env,
        authContext,
      );
    }

    const expenseReceiptMatch = pathname.match(
      /^\/api\/classes\/(\d+)\/expenses\/(\d+)\/receipt$/,
    );
    if (expenseReceiptMatch && method === "GET") {
      return getExpenseReceiptHandler(request, env, authContext);
    }

    const expensePayMatch = pathname.match(
      /^\/api\/expenses\/(\d+)\/pay$/,
    );

    if (
      expensePayMatch &&
      method === "POST"
    ) {
      return payExpenseHandler(
        request,
        env,
        authContext,
      );
    }

    const expenseCancelMatch = pathname.match(
      /^\/api\/expenses\/(\d+)\/cancel$/,
    );

    if (
      expenseCancelMatch &&
      method === "POST"
    ) {
      return cancelExpenseHandler(
        request,
        env,
        authContext,
      );
    }

    const classFinancialTransactionsMatch =
      pathname.match(
        /^\/api\/classes\/(\d+)\/financial-transactions$/,
      );

    if (
      classFinancialTransactionsMatch &&
      method === "POST"
    ) {
      return createFinancialTransactionHandler(
        request,
        env,
        authContext,
      );
    }

    const financialTransactionPayMatch =
      pathname.match(
        /^\/api\/financial-transactions\/(\d+)\/pay$/,
      );

    if (
      financialTransactionPayMatch &&
      method === "POST"
    ) {
      return payFinancialTransactionHandler(
        request,
        env,
        authContext,
      );
    }

    const financialTransactionCancelMatch =
      pathname.match(
        /^\/api\/financial-transactions\/(\d+)\/cancel$/,
      );

    if (
      financialTransactionCancelMatch &&
      method === "POST"
    ) {
      return cancelFinancialTransactionHandler(
        request,
        env,
        authContext,
      );
    }

    throw new AppError(
      404,
      "NOT_FOUND",
      "Not found",
    );
  } catch (error) {
    return errorResponse(error);
  }
}

export async function router(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  try {
    return await routeRequest(request, env, ctx);
  } catch (error) {
    return errorResponse(error);
  }
}
