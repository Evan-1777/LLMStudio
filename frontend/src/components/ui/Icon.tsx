import {
  AlarmClock,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bot,
  BoxSelect,
  Brain,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  Clock,
  Cloud,
  CloudDownload,
  CloudUpload,
  Code2,
  Copy,
  Cpu,
  Download,
  Ellipsis,
  Eye,
  EyeOff,
  File,
  FileCode,
  FilePlus,
  FileText,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  GitBranch,
  Globe,
  GripVertical,
  HardDrive,
  History,
  Image,
  Info,
  Key,
  Lightbulb,
  Link,
  Maximize2,
  MessageCircleDashed,
  MessageSquare,
  Minimize2,
  Minus,
  Monitor,
  MonitorPlay,
  Moon,
  Network,
  PanelLeft,
  Paperclip,
  Pencil,
  Pin,
  PinOff,
  Play,
  Plug,
  Plus,
  RefreshCw,
  Rows2,
  Save,
  Scan,
  Search,
  Settings,
  SlidersHorizontal,
  Square,
  SquareCheck,
  StickyNote,
  Sun,
  Terminal,
  Trash2,
  TriangleAlert,
  Type,
  Undo2,
  Unlink,
  Upload,
  User,
  UserPlus,
  Workflow,
  WrapText,
  Wrench,
  X,
  ZoomIn,
  ZoomOut,
  type LucideIcon,
} from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';

export type IconName =
  | 'plus'
  | 'minus'
  | 'compress'
  | 'sidebar'
  | 'history'
  | 'sliders'
  | 'settings'
  | 'search'
  | 'trash'
  | 'edit'
  | 'copy'
  | 'check'
  | 'refresh'
  | 'chevronDown'
  | 'chevronUp'
  | 'chevronRight'
  | 'chevronLeft'
  | 'chevronsUpDown'
  | 'eye'
  | 'eyeOff'
  | 'code'
  | 'preview'
  | 'expand'
  | 'close'
  | 'arrowDown'
  | 'arrowUp'
  | 'arrowLeft'
  | 'sun'
  | 'moon'
  | 'monitor'
  | 'warning'
  | 'cpu'
  | 'wrench'
  | 'image'
  | 'link'
  | 'key'
  | 'globe'
  | 'paperclip'
  | 'branch'
  | 'mindMap'
  | 'boxSelect'
  | 'fitView'
  | 'autoLayout'
  | 'unlink'
  | 'zoomIn'
  | 'zoomOut'
  | 'lightbulb'
  | 'brain'
  | 'bot'
  | 'plugin'
  | 'folder'
  | 'stop'
  | 'ellipsis'
  | 'info'
  | 'user'
  | 'layoutStream'
  | 'messageSquare'
  | 'terminal'
  | 'pin'
  | 'pinOff'
  | 'grip'
  | 'folderPlus'
  | 'checkSquare'
  | 'download'
  | 'upload'
  | 'undo'
  | 'token'
  | 'temporaryChat'
  | 'cloud'
  | 'hardDrive'
  | 'cloudUpload'
  | 'cloudDownload'
  | 'folderOpen'
  | 'clock'
  | 'alarmClock'
  | 'play'
  | 'file'
  | 'fileText'
  | 'fileCode'
  | 'filePlus'
  | 'folderInput'
  | 'collapseAll'
  | 'save'
  | 'stickyNote'
  | 'userSummary'
  | 'botExpand'
  | 'sideLink'
  | 'nodeSideLink'
  | 'userPlus'
  | 'botPlus'
  | 'wrapText';

const LUCIDE_ICONS: Partial<Record<IconName, LucideIcon>> = {
  plus: Plus,
  minus: Minus,
  compress: Minimize2,
  sidebar: PanelLeft,
  history: History,
  sliders: SlidersHorizontal,
  settings: Settings,
  search: Search,
  trash: Trash2,
  edit: Pencil,
  copy: Copy,
  check: Check,
  refresh: RefreshCw,
  chevronDown: ChevronDown,
  chevronUp: ChevronUp,
  chevronRight: ChevronRight,
  chevronLeft: ChevronLeft,
  chevronsUpDown: ChevronsUpDown,
  eye: Eye,
  eyeOff: EyeOff,
  code: Code2,
  preview: MonitorPlay,
  expand: Maximize2,
  close: X,
  arrowDown: ArrowDown,
  arrowUp: ArrowUp,
  arrowLeft: ArrowLeft,
  sun: Sun,
  moon: Moon,
  monitor: Monitor,
  warning: TriangleAlert,
  cpu: Cpu,
  wrench: Wrench,
  image: Image,
  link: Link,
  key: Key,
  globe: Globe,
  paperclip: Paperclip,
  branch: GitBranch,
  mindMap: Network,
  boxSelect: BoxSelect,
  fitView: Scan,
  autoLayout: Workflow,
  unlink: Unlink,
  zoomIn: ZoomIn,
  zoomOut: ZoomOut,
  lightbulb: Lightbulb,
  brain: Brain,
  bot: Bot,
  plugin: Plug,
  folder: Folder,
  stop: Square,
  ellipsis: Ellipsis,
  info: Info,
  user: User,
  layoutStream: Rows2,
  messageSquare: MessageSquare,
  terminal: Terminal,
  pin: Pin,
  pinOff: PinOff,
  grip: GripVertical,
  folderPlus: FolderPlus,
  checkSquare: SquareCheck,
  download: Download,
  upload: Upload,
  undo: Undo2,
  token: Type,
  temporaryChat: MessageCircleDashed,
  cloud: Cloud,
  hardDrive: HardDrive,
  cloudUpload: CloudUpload,
  cloudDownload: CloudDownload,
  folderOpen: FolderOpen,
  clock: Clock,
  alarmClock: AlarmClock,
  play: Play,
  file: File,
  fileText: FileText,
  fileCode: FileCode,
  filePlus: FilePlus,
  folderInput: FolderInput,
  collapseAll: ChevronsDownUp,
  save: Save,
  stickyNote: StickyNote,
  userPlus: UserPlus,
  wrapText: WrapText,
};

// Domain-specific linear glyphs without an exact Lucide equivalent.
const CUSTOM_ICON_BODIES: Partial<Record<IconName, ReactNode>> = {
  userSummary: (
    <>
      <circle cx="9" cy="7.5" r="3" />
      <path d="M3.5 18a5.5 5.5 0 0 1 11 0" />
      <rect x="14.5" y="10" width="6.5" height="4" rx="2" />
      <path d="M16.5 6.5 18 8l1.5-1.5" />
      <path d="M16.5 17.5 18 16l1.5 1.5" />
    </>
  ),
  botExpand: (
    <>
      <rect x="3" y="8" width="13" height="10" rx="2" />
      <path d="M9.5 8V5H7" />
      <path d="M7.5 12.5v1.5" />
      <path d="M11.5 12.5v1.5" />
      <path d="M17 4h4v4" />
      <path d="m21 4-4.5 4.5" />
    </>
  ),
  sideLink: (
    <>
      <circle cx="18" cy="18" r="2.5" />
      <circle cx="6" cy="6" r="2.5" />
      <path d="M6 8.5v9.5" />
      <path d="M18 15.5v-1a4.5 4.5 0 0 0-4.5-4.5H6" />
      <path d="m10 7.5-4 2.5 4 2.5" />
    </>
  ),
  nodeSideLink: (
    <>
      <circle cx="7" cy="17" r="2.5" />
      <circle cx="7" cy="7" r="2.5" />
      <path d="M9.5 17h4.5a4 4 0 0 0 4-4V9" />
      <path d="m15 11 3-3 3 3" />
    </>
  ),
  botPlus: (
    <>
      <rect x="3" y="8" width="13" height="10" rx="2" />
      <path d="M9.5 8V5H7" />
      <path d="M7.5 12.5v1.5" />
      <path d="M11.5 12.5v1.5" />
      <path d="M18 14v6" />
      <path d="M15 17h6" />
    </>
  ),
};

export interface IconProps {
  name: IconName;
  size?: number;
  className?: string;
}

export function Icon({ name, size = 16, className }: IconProps) {
  const LucideComp = LUCIDE_ICONS[name];
  if (LucideComp) {
    const isFilledStop = name === 'stop';
    return (
      <LucideComp
        size={size}
        strokeWidth={1.75}
        fill={isFilledStop ? 'currentColor' : 'none'}
        aria-hidden="true"
        className={className}
      />
    );
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {CUSTOM_ICON_BODIES[name]}
    </svg>
  );
}

export interface IconButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
  ref?: Ref<HTMLButtonElement>;
  icon: IconName;
  label: string;
  size?: 'sm' | 'md';
  iconSize?: number;
  active?: boolean;
  tone?: 'default' | 'danger';
  loading?: boolean;
}

export function IconButton({
  ref,
  icon,
  label,
  size = 'md',
  iconSize = 16,
  active = false,
  tone = 'default',
  loading = false,
  disabled = false,
  className = '',
  type = 'button',
  ...rest
}: IconButtonProps) {
  const classes = [
    'ui-icon-btn',
    size === 'sm' ? 'ui-icon-btn--sm' : '',
    active ? 'ui-icon-btn--active' : '',
    tone === 'danger' ? 'ui-icon-btn--danger' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={rest.title ?? label}
      aria-busy={loading || undefined}
      disabled={disabled || loading}
      className={classes}
      {...rest}
    >
      {loading ? (
        <span className="ui-spinner ui-spinner--sm" aria-hidden="true" />
      ) : (
        <Icon name={icon} size={iconSize} />
      )}
    </button>
  );
}
