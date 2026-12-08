interface LoadingStateProps {
  message?: string;
  rows?: number;
}

export function LoadingState({
  message = 'กำลังจัดเรียงรายการของคุณ...',
  rows = 3,
}: LoadingStateProps) {
  return (
    <div className="animate-fade-in space-y-5">
      <div className="flex flex-col items-center justify-center rounded-lg border border-[#2C2C2E] bg-[#1C1C1E] py-10">
        <img
          src="/icon.svg"
          alt="Loading"
          className="animate-logo-pulse h-12 w-12 rounded-xl shadow-lg"
        />
        <div className="mt-4 h-1 w-36 overflow-hidden rounded-full bg-[#2A2A2D]">
          <div className="animate-loading-bar h-full w-1/2 rounded-full bg-gradient-to-r from-sky-400 via-indigo-400 to-purple-400" />
        </div>
        <p className="mt-3 text-xs font-medium text-[#98989D]">{message}</p>
      </div>

      <div className="space-y-2.5">
        {Array.from({ length: rows }).map((_, idx) => (
          <div
            key={idx}
            className="flex items-center justify-between gap-4 rounded-lg border border-[#2C2C2E] bg-[#1C1C1E] px-4 py-4"
          >
            <div className="flex flex-1 items-center gap-4">
              <div className="animate-shimmer h-14 w-20 shrink-0 rounded-md" />
              <div className="flex-1 space-y-2">
                <div className="animate-shimmer h-4 w-44 rounded-sm" />
                <div className="animate-shimmer h-3 w-28 rounded-sm" />
              </div>
            </div>
            <div className="hidden sm:flex items-center gap-3">
              <div className="animate-shimmer h-5 w-20 rounded-sm" />
              <div className="animate-shimmer h-5 w-16 rounded-sm" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
