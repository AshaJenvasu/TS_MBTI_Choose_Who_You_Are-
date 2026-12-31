import { SharedResultScreen } from "@/features/sharing/components/shared-result-screen";

export default async function SharedResultPage({ params }: { params: Promise<{ shareToken: string }> }) {
  const { shareToken } = await params;
  return <SharedResultScreen shareToken={shareToken} />;
}
