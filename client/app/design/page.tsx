import { notFound } from "next/navigation";
import { DesignScreen } from "@/shared/ui/design-screen";

// Dev only. In production this route does not exist (404).
export default function DesignPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <DesignScreen />;
}
