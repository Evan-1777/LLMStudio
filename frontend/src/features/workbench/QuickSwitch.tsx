import { Command } from 'cmdk';
import { useMemo, useState } from 'react';
import { Avatar, Icon, IconButton } from '../../components/ui';
import type { Assistant, Conversation } from '../../core/types';
import './quick-switch.css';

export function QuickSwitch({
  assistants, conversations, currentId, onSelectAssistant, onSelectTopic, onNew, onClose,
}: {
  assistants: Assistant[];
  conversations: Conversation[];
  currentId?: string;
  onSelectAssistant: (id: string) => void;
  onSelectTopic: (id: string) => void;
  onNew: () => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const names = useMemo(() => new Map(assistants.map(a => [a.id, a.name])), [assistants]);
  const search = query.trim().toLowerCase();
  // Keep the list short even for large archives. The sidebar searches message bodies.
  const topics = useMemo(() => {
    const matches = conversations.filter(c => !search || c.title.toLowerCase().includes(search));
    return matches.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)).slice(0, 30);
  }, [conversations, search]);
  const people = assistants.filter(a => a.name.toLowerCase().includes(search));

  return (
    <Command.Dialog
      open
      label="快速切换"
      onOpenChange={open => { if (!open) onClose(); }}
      overlayClassName="ui-dialog-overlay"
      contentClassName="ui-dialog-content wb-switcher"
      shouldFilter={false}
      loop
    >
      <div className="wb-switcher__search">
        <Icon name="search" size={18} />
        <Command.Input
          value={query}
          onValueChange={setQuery}
          placeholder="搜索话题或助手"
          aria-label="搜索话题或助手"
        />
        <IconButton icon="close" label="关闭" onClick={onClose} />
      </div>
      <Command.List label="切换目标">
        <Command.Empty>无匹配结果</Command.Empty>
        {topics.length > 0 && (
          <Command.Group heading={search ? '话题' : '最近话题'}>
            {topics.map(topic => (
              <Command.Item key={topic.id} value={`topic-${topic.id}`} onSelect={() => {
                onClose();
                onSelectTopic(topic.id);
              }}>
                <Icon name={topic.mode === 'agent' ? 'terminal' : 'messageSquare'} size={16} />
                <span>{topic.title || '新话题'}</span>
                {assistants.length > 1 && <small>{names.get(topic.assistantId || 'default')}</small>}
                {currentId === topic.id && <Icon name="check" size={16} />}
              </Command.Item>
            ))}
          </Command.Group>
        )}
        {people.length > 0 && (
          <Command.Group heading="助手">
            {people.map(assistant => (
              <Command.Item key={assistant.id} value={`assistant-${assistant.id}`} onSelect={() => {
                onClose();
                onSelectAssistant(assistant.id);
              }}>
                <Avatar kind="assistant" size={20} src={assistant.avatarDataUrl} />
                <span>{assistant.name}</span>
              </Command.Item>
            ))}
          </Command.Group>
        )}
        {(!search || '新建话题'.includes(search)) && (
          <div className="wb-switcher__actions">
            <Command.Item value="new" onSelect={() => { onClose(); onNew(); }}>
              <Icon name="plus" size={16} />
              <span>新建话题</span>
            </Command.Item>
          </div>
        )}
      </Command.List>
      <div className="wb-switcher__foot" aria-hidden="true">
        <span><kbd>↑↓</kbd> 选择</span>
        <span><kbd>↵</kbd> 打开</span>
        <span><kbd>Esc</kbd> 关闭</span>
      </div>
    </Command.Dialog>
  );
}
