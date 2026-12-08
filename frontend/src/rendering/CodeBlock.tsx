import { useState } from 'react';
import { IconButton } from '../components/ui';
import { useApp } from '../app/AppProvider';
import { CollapsibleBlock } from './CollapsibleBlock';
import { HtmlPreview } from './HtmlPreview';
import { shouldAutoCollapseText } from './segments';

export function CodeBlock({
  language,
  code,
  isClosed,
  collapseKey,
  defaultHtmlPreview,
}: {
  language: string;
  code: string;
  isClosed: boolean;
  collapseKey: string;
  defaultHtmlPreview?: boolean;
}) {
  const { settings, toast } = useApp();
  const [copied, setCopied] = useState(false);
  const [wrapOverride, setWrapOverride] = useState<boolean | null>(null);

  if (language === 'html' || language === 'htm') {
    return (
      <HtmlPreview
        html={code}
        isClosed={isClosed}
        collapseKey={collapseKey}
        title="HTML"
        defaultHtmlPreview={defaultHtmlPreview}
      />
    );
  }

  const wordWrap = wrapOverride ?? settings.codeWordWrap;
  const defaultCollapsed = shouldAutoCollapseText(code, settings);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      toast('无法写入剪贴板', 'error');
    }
  };

  return (
    <CollapsibleBlock
      collapseKey={collapseKey}
      title={language || 'text'}
      icon="code"
      defaultCollapsed={defaultCollapsed}
      actions={
        <>
          <IconButton
            size="sm"
            icon="wrapText"
            label="自动换行"
            title={wordWrap ? '当前：自动换行（点击切换横向滚动）' : '当前：横向滚动（点击开启自动换行）'}
            aria-pressed={wordWrap}
            active={wordWrap}
            onClick={() => setWrapOverride(!wordWrap)}
          />
          <IconButton
            size="sm"
            icon={copied ? 'check' : 'copy'}
            label="复制代码"
            onClick={() => void handleCopy()}
          />
        </>
      }
    >
      <pre className={wordWrap ? 'code-pre code-pre--wrap' : 'code-pre'}>
        <code>{code}</code>
      </pre>
    </CollapsibleBlock>
  );
}
