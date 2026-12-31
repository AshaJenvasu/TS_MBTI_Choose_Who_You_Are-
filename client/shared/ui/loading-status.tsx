export function LoadingStatus({ message }: { message: string }) {
  return (
    <div role="status" className="flex items-center gap-3">
      <span className="loading loading-spinner loading-md" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}
