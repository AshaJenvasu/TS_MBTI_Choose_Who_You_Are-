import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { globalErrorHandler, InternalServerErrorResponse } from "../../errors";
import { ListQuestionsResponse } from "../schema/list-questions.schema";
import { QUESTIONS } from "../services/question-bank";

// Picked field by field, once: the bank also holds the axis and the pole, which stay here.
const PUBLIC_QUESTIONS = QUESTIONS.map(({ id, scene, left, right }) => ({
  id,
  scene,
  left,
  right,
}));

export function createListQuestionsRoutes() {
  const listQuestionsRoute = createRoute({
    method: "get",
    path: "/questions",
    tags: ["Assessment"],
    summary: "The questions of the test",
    responses: {
      200: {
        description: "Every question once, in id order",
        content: { "application/json": { schema: ListQuestionsResponse } },
      },
      500: {
        description: "Unexpected server error",
        content: { "application/json": { schema: InternalServerErrorResponse } },
      },
    },
  });

  const routes = new OpenAPIHono();
  routes.onError(globalErrorHandler);

  return routes.openapi(listQuestionsRoute, (c) => c.json({ questions: PUBLIC_QUESTIONS }, 200));
}
