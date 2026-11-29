export function LiveDot({ status }) {
  const isOpen = status === 'open';
  const isConnecting = status === 'connecting';
  const tone = isOpen
    ? 'bg-ok/12 text-ok'
    : isConnecting
      ? 'bg-warn/12 text-warn'
      : 'bg-crit/12 text-crit';
  const dotTone = isOpen ? 'bg-ok' : isConnecting ? 'bg-warn' : 'bg-crit';

  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-wider ${tone}`}
      data-testid="ws-status"
      data-status={status}
    >
      <span className="relative flex h-2 w-2">
        {isOpen && (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ok opacity-75" />
        )}
        <span className={`relative inline-flex h-2 w-2 rounded-full ${dotTone}`} />
      </span>
      <span>{isOpen ? 'LIVE' : isConnecting ? 'CONNECTING' : 'DISCONNECTED'}</span>
    </span>
  );
}
