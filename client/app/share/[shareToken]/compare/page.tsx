import { CompareScreen } from "@/features/sharing/components/compare-screen";

type ComparePageProps = {
  params: Promise<{ shareToken: string }>;
  searchParams: Promise<{ result?: string | string[] }>;
};

export default async function ComparePage({ params, searchParams }: ComparePageProps) {
  const { shareToken } = await params;
  const { result } = await searchParams;
  // A name given twice arrives as a list: that is no result either.
  return <CompareScreen shareToken={shareToken} resultId={typeof result === "string" && result ? result : null} />;
}
