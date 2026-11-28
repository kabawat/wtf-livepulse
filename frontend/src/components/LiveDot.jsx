export function LiveDot({ status }) {
  const isOpen = status === 'open';
  const isConnecting = status === 'connecting';
  return (
    <span
      className="inline-flex items-center gap-2 text-xs font-medium"
      data-testid="ws-status"
      data-status={status}
    >
      <span className="relative flex h-2.5 w-2.5">
        {isOpen && (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ok opacity-75" />
        )}
        <span
          className={`relative inline-flex h-2.5 w-2.5 rounded-full ${
            isOpen ? 'bg-ok' : isConnecting ? 'bg-warn' : 'bg-crit'
          }`}
        />
      </span>
      <span className={isOpen ? 'text-ok' : isConnecting ? 'text-warn' : 'text-crit'}>
        {isOpen ? 'LIVE' : isConnecting ? 'CONNECTING' : 'DISCONNECTED'}
      </span>
    </span>
  );
}
