import { ResultScreen } from "@/features/assessment/components/result-screen";

// Page routes must never start with /api (ADR-007): that prefix belongs to the API.
export default async function ResultPage({ params }: { params: Promise<{ resultId: string }> }) {
  const { resultId } = await params;
  return <ResultScreen resultId={resultId} />;
}
