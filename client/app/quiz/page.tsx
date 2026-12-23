import { QuizScreen } from "@/features/assessment/components/quiz-screen";

// Page routes must never start with /api (ADR-007): that prefix belongs to the API.
export default function QuizPage() {
  return <QuizScreen />;
}
