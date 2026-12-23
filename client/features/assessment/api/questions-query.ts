import { fetchQuestions } from "./questions";

/** One definition for the door (which loads them early) and the quiz (which shows them). */
export const questionsQuery = {
  queryKey: ["questions"],
  queryFn: fetchQuestions,
  retry: false, // the reader has a retry button; silent retries would only look like a hang
};
