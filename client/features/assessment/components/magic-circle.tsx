/**
 * The magic circle of the reveal: drawn in over the card back during the build-up, then turning
 * over the picture while the result is celebrated. Every shape has pathLength 1 for the drawing.
 */
export function MagicCircle({ className, ...props }: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      {...props}
      viewBox="0 0 100 100"
      aria-hidden="true"
      className={`fill-none stroke-primary drop-shadow-[0_0_3px_var(--color-ink)] ${className}`}
    >
      <circle cx="50" cy="50" r="47" strokeWidth="1.6" pathLength={1} />
      <circle cx="50" cy="50" r="41" strokeWidth="0.8" pathLength={1} />
      <path d="M50 9L91 50 50 91 9 50z" strokeWidth="0.8" pathLength={1} />
      <path d="M21 21H79V79H21z" strokeWidth="0.8" pathLength={1} />
      <circle cx="50" cy="50" r="29" strokeWidth="0.8" pathLength={1} />
    </svg>
  );
}
