export function Skeleton({ className = 'h-6 w-full' }) {
  return <div className={`animate-pulse rounded bg-line/60 ${className}`} />;
}
