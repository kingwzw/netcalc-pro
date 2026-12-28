import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { useApp } from '@/context/AppContext';

interface CopyableValueProps {
  value: string;
  label?: string;
  display?: string;
  className?: string;
  showIcon?: boolean;
}

/** 单击即复制的等宽数值组件 */
export function CopyableValue({
  value,
  label,
  display,
  className = '',
  showIcon = true,
}: CopyableValueProps) {
  const { copyText } = useApp();
  const [copied, setCopied] = useState(false);

  const handleClick = () => {
    void copyText(value, label ?? value);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      title={`点击复制：${value}`}
      className={`group inline-flex max-w-full items-center gap-1.5 rounded px-1 -mx-1 py-0.5 text-left font-mono transition-colors hover:bg-cyan-500/10 hover:text-cyan-600 dark:hover:text-cyan-300 cursor-pointer ${className}`}
    >
      <span className={showIcon ? 'truncate' : 'whitespace-nowrap'}>{display ?? value}</span>
      {showIcon && (
        <span className="shrink-0 opacity-0 transition-opacity group-hover:opacity-100">
          {copied ? (
            <Check className="h-3.5 w-3.5 text-emerald-500" />
          ) : (
            <Copy className="h-3.5 w-3.5 text-slate-400" />
          )}
        </span>
      )}
    </button>
  );
}
